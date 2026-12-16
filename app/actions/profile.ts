"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { parseStoredUserKeys, encryptUserKeys, getConfiguredProviders } from "@/utils/byok";
import { AI_PROVIDERS } from "@/utils/ai-models";
import { normalizeCustomBaseURL, readCustomAPIConfig, validateCustomAPIConfig } from "@/utils/custom-api-config";
import { readVertexConfig, validateVertexConfig, type VertexAuthMode } from "@/utils/vertex-config";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";

const ALLOWED_UI_LANGUAGES = new Set(["English", "Spanish", "French", "Portuguese"]);
const MAX_RESUME_LENGTH = 60_000;
const MAX_AVATAR_DATA_URL_LENGTH = 200_000;
const SAFE_DATA_IMAGE_PREFIX = /^data:image\/(?:jpeg|jpg|png|webp);base64,[a-z0-9+/=]+$/i;

function isValidAvatarValue(value: string | null): boolean {
  if (value === null) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:")) {
    return trimmed.length <= MAX_AVATAR_DATA_URL_LENGTH && SAFE_DATA_IMAGE_PREFIX.test(trimmed);
  }
  if (trimmed.length > 2048 || /[\x00-\x20\x7f\\]/.test(trimmed)) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function updateAvatar(avatarUrl: string | null) {
  if (!isValidAvatarValue(avatarUrl)) {
    return { error: "Invalid avatar image format or size." };
  }

  const normalizedAvatar = avatarUrl === null ? null : avatarUrl.trim();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  // 1. NEVER store large base64 in auth user_metadata because Supabase embeds user_metadata in the JWT cookie, causing HTTP 431!
  // If user_metadata currently has a base64 avatar, clean it:
  if (user.user_metadata?.avatar_url?.startsWith("data:")) {
    await supabase.auth.updateUser({
      data: { avatar_url: null },
    });
  }

  // 2. Store avatar in profiles table (safe from cookie size limits)
  try {
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: normalizedAvatar })
      .eq("id", user.id);

    if (error) {
      console.warn("Notice: avatar_url column in profiles update:", error.message);
      return { error: error.message };
    }
  } catch (err: unknown) {
    console.warn("Could not save avatar to profiles table:", err);
    return { error: err instanceof Error ? err.message : "Database update failed" };
  }

  revalidatePath("/dashboard", "layout");
  return { success: true };
}

export async function updateProfile(data: { resume_text?: string; output_language?: string; ui_language?: string }) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { error: "Invalid profile payload." };
  }

  const payload: {
    resume_text?: string;
    output_language?: string;
    ui_language?: string;
  } = {};

  if (data.resume_text !== undefined) {
    if (typeof data.resume_text !== "string" || data.resume_text.length > MAX_RESUME_LENGTH) {
      return { error: "Resume text exceeds maximum allowed length." };
    }
    payload.resume_text = data.resume_text;
  }

  if (data.ui_language !== undefined) {
    const normalizedUi = normalizeOutputLanguage(data.ui_language, "Spanish");
    if (!ALLOWED_UI_LANGUAGES.has(normalizedUi)) {
      return { error: "Unsupported interface language." };
    }
    payload.ui_language = normalizedUi;
  }

  if (data.output_language !== undefined) {
    payload.output_language = normalizeOutputLanguage(data.output_language, "Spanish");
  }

  if (Object.keys(payload).length === 0) {
    return { error: "No valid profile fields provided." };
  }

  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  const { error } = await supabase
    .from("profiles")
    .update(payload)
    .eq("id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/dashboard", "layout");
  return { success: true };
}

export async function updateResume(resumeText: string) {
  if (typeof resumeText !== "string" || resumeText.length > MAX_RESUME_LENGTH) {
    return { error: "Resume text exceeds maximum allowed length." };
  }

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  // The client checks `result.error` by truthiness: an empty message would be a
  // false success and discard the draft. Fall back whenever the message is blank.
  const saveError = (message: string | undefined) => ({
    error: message?.trim() ? message : "No se pudo confirmar el guardado del currículum.",
  });

  // An empty result without an error must not confirm the save and let the
  // client discard its draft. Verify the single affected row belongs to the user.
  try {
    const { data: updated, error } = await supabase
      .from("profiles")
      .update({ resume_text: resumeText })
      .eq("id", user.id)
      .select("id")
      .single();

    if (error) {
      return saveError(error.message);
    }
    if (!updated || updated.id !== user.id) {
      return saveError(undefined);
    }
  } catch (err: unknown) {
    return saveError(err instanceof Error ? err.message : undefined);
  }

  revalidatePath("/dashboard", "layout");
  return { success: true };
}

export async function updateBYOK(key: string) {
  // The legacy Google form must preserve every other provider, including Custom API.
  return updateProviderKey("google", key);
}

export async function updateProviderKey(provider: string, key: string) {
  if (typeof provider !== "string" || !Object.hasOwn(AI_PROVIDERS, provider) || typeof key !== "string" || key.length > 4096 || /[\x00-\x1f\x7f]/.test(key)) {
    return { error: "Proveedor o API key inválidos." };
  }
  if (provider === "custom" && key.trim()) return { error: "Configura la URL y la clave desde API personalizada." };
  if (provider === "vertex" && key.trim()) return { error: "Configura Google Vertex AI desde su panel dedicado." };
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  // Read failures must not turn an update into replacement of all other keys.
  const { data: profile, error: readError } = await supabase
    .from("profiles")
    .select("byok_key")
    .eq("id", user.id)
    .single();
  if (readError || !profile) return { error: "No se pudo cargar la configuración actual." };
  let keys: Record<string, string>;
  try { keys = parseStoredUserKeys(profile.byok_key, true); }
  catch { return { error: "No se pudieron leer las claves guardadas. No se modificó la configuración." }; }

  if (key.trim() === "") {
    delete keys[provider];
  } else {
    keys[provider] = key.trim();
  }

  let encrypted: string;
  try { encrypted = encryptUserKeys(keys); }
  catch { return { error: "No se pudieron cifrar las claves. No se modificó la configuración." }; }

  const { error } = await supabase
    .from("profiles")
    .update({ byok_key: encrypted })
    .eq("id", user.id);

  if (error) {
    return { error: error.message };
  }

  // Security: never return raw key values to the client. Only the list of
  // configured provider IDs is safe to send back over the wire.
  const configuredProviders = Object.keys(keys).filter((k) => !!keys[k]?.trim());
  revalidatePath("/dashboard", "layout");
  return { success: true, configuredProviders };
}

export async function updateCustomProvider(input: { baseURL: string; apiKey: string; modelIds: string }) {
  if (!input || typeof input !== "object" || typeof input.apiKey !== "string" || input.apiKey.length > 4096 || /[\x00-\x1f\x7f]/.test(input.apiKey) || typeof input.modelIds !== "string" || input.modelIds.length > 10_050) {
    return { error: "Configuración de API inválida." };
  }
  let baseURL: string;
  try { baseURL = normalizeCustomBaseURL(typeof input.baseURL === "string" ? input.baseURL.trim() : input.baseURL); }
  catch { return { error: "Usa una URL base HTTPS pública, sin parámetros, credenciales ni direcciones locales." }; }
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Not authenticated" };
  const { data: profile, error: readError } = await supabase.from("profiles").select("byok_key").eq("id", user.id).single();
  if (readError || !profile) return { error: "No se pudo cargar la configuración actual." };
  let keys: Record<string, string>;
  try { keys = parseStoredUserKeys(profile.byok_key, true); }
  catch { return { error: "No se pudieron leer las claves guardadas. No se modificó la configuración." }; }
  const previous = readCustomAPIConfig(keys.custom);
  // Never forward a previously saved key to a newly entered destination.
  if (!input.apiKey.trim() && previous?.baseURL !== baseURL) {
    return { error: "Al cambiar la URL debes ingresar la API key nuevamente." };
  }
  try {
    const config = validateCustomAPIConfig({ baseURL, apiKey: input.apiKey.trim() || previous?.apiKey, modelIds: input.modelIds });
    keys.custom = JSON.stringify(config);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Configuración de API inválida." };
  }
  let encrypted: string;
  try { encrypted = encryptUserKeys(keys); }
  catch { return { error: "No se pudieron cifrar las claves. No se modificó la configuración." }; }
  const { error } = await supabase.from("profiles").update({ byok_key: encrypted }).eq("id", user.id);
  if (error) return { error: "No se pudo guardar la API personalizada." };
  revalidatePath("/dashboard", "layout");
  return { success: true, configuredProviders: Object.keys(keys) };
}

export async function updateVertexProvider(input: {
  mode: VertexAuthMode;
  apiKey?: string;
  projectId?: string;
  location?: string;
  serviceAccountJson?: string;
  modelIds: string;
}) {
  if (
    !input ||
    typeof input !== "object" ||
    (input.mode !== "express" && input.mode !== "service_account") ||
    typeof input.modelIds !== "string" ||
    input.modelIds.length > 10_050 ||
    (input.apiKey !== undefined && (typeof input.apiKey !== "string" || input.apiKey.length > 4096 || /[\x00-\x1f\x7f]/.test(input.apiKey))) ||
    (input.serviceAccountJson !== undefined && (typeof input.serviceAccountJson !== "string" || input.serviceAccountJson.length > 32_768))
  ) {
    return { error: "Configuración de Google Vertex AI inválida." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Not authenticated" };

  const { data: profile, error: readError } = await supabase.from("profiles").select("byok_key").eq("id", user.id).single();
  if (readError || !profile) return { error: "No se pudo cargar la configuración actual." };

  let keys: Record<string, string>;
  try { keys = parseStoredUserKeys(profile.byok_key, true); }
  catch { return { error: "No se pudieron leer las claves guardadas. No se modificó la configuración." }; }

  const previous = readVertexConfig(keys.vertex);
  try {
    if (input.mode === "express") {
      const apiKey = input.apiKey?.trim() || (previous?.mode === "express" ? previous.apiKey : "");
      const config = validateVertexConfig({ mode: "express", apiKey, modelIds: input.modelIds });
      keys.vertex = JSON.stringify(config);
    } else {
      const rawJson = input.serviceAccountJson?.trim() || "";
      const desiredProject = input.projectId?.trim().toLowerCase() || "";
      const desiredLocation = input.location?.trim().toLowerCase() || "global";
      const canReusePrevious =
        !rawJson &&
        previous?.mode === "service_account" &&
        (!desiredProject || desiredProject === previous.projectId) &&
        desiredLocation === previous.location;

      if (!rawJson && !canReusePrevious) {
        return { error: "Al cambiar el proyecto o la región debes ingresar el JSON de cuenta de servicio nuevamente." };
      }

      const config = rawJson
        ? validateVertexConfig({
            mode: "service_account",
            serviceAccountJson: rawJson,
            projectId: input.projectId,
            location: input.location,
            modelIds: input.modelIds,
          })
        : validateVertexConfig({
            mode: "service_account",
            projectId: previous!.mode === "service_account" ? previous!.projectId : input.projectId,
            location: previous!.mode === "service_account" ? previous!.location : input.location,
            clientEmail: previous!.mode === "service_account" ? previous!.clientEmail : "",
            privateKey: previous!.mode === "service_account" ? previous!.privateKey : "",
            modelIds: input.modelIds,
          });
      keys.vertex = JSON.stringify(config);
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Configuración de Google Vertex AI inválida." };
  }

  let encrypted: string;
  try { encrypted = encryptUserKeys(keys); }
  catch { return { error: "No se pudieron cifrar las claves. No se modificó la configuración." }; }

  const { error } = await supabase.from("profiles").update({ byok_key: encrypted }).eq("id", user.id);
  if (error) return { error: "No se pudo guardar la configuración de Google Vertex AI." };

  revalidatePath("/dashboard", "layout");
  return { success: true, configuredProviders: Object.keys(keys) };
}

export async function getProfile() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: "Not authenticated" };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error) {
    return { data: null, error: error.message };
  }

  if (!data) return { data: null, error: "Profile not found" };
  const { byok_key, ...safeProfile } = data;
  // A Server Action is callable by the browser even if its current caller is a Server Component.
  return { data: { ...safeProfile, configuredProviders: getConfiguredProviders(byok_key) }, error: null };
}

export async function updateOnboardingCompleted() {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ has_completed_onboarding: true })
    .eq("id", user.id);

  if (error) {
    return { error: error.message };
  }

  return { success: true };
}
