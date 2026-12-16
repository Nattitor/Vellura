import { createHash, createPrivateKey, createSign } from "node:crypto";
import { normalizeManualModelIds } from "./custom-api-config";

export type VertexAuthMode = "express" | "service_account";

export interface VertexExpressConfig {
  mode: "express";
  apiKey: string;
  modelIds: string[];
}

export interface VertexServiceAccountConfig {
  mode: "service_account";
  projectId: string;
  location: string;
  clientEmail: string;
  privateKey: string;
  modelIds: string[];
}

export type VertexAPIConfig = VertexExpressConfig | VertexServiceAccountConfig;

export interface PublicVertexConfig {
  mode: VertexAuthMode;
  projectId?: string;
  location?: string;
  clientEmail?: string;
  modelIds: string[];
}

export const VERTEX_LOCATIONS = [
  "global",
  "us-central1",
  "us-east4",
  "us-west1",
  "europe-west4",
  "europe-west1",
  "asia-northeast1",
  "asia-southeast1",
] as const;

const GCP_PROJECT_ID_RE = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const GCP_LOCATION_RE = /^(?:global|[a-z]{2,12}-[a-z]{2,12}\d{1,2})$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VERTEX_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const VERTEX_OAUTH_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const MAX_PRIVATE_KEY_LENGTH = 16_384;

export function normalizeVertexProjectId(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("Ingresa un Project ID de Google Cloud válido.");
  }
  const trimmed = value.trim().toLowerCase();
  if (!GCP_PROJECT_ID_RE.test(trimmed)) {
    throw new Error("El Project ID debe tener entre 6 y 30 caracteres (minúsculas, números y guiones).");
  }
  return trimmed;
}

export function normalizeVertexLocation(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    return "global";
  }
  const trimmed = value.trim().toLowerCase();
  if (!GCP_LOCATION_RE.test(trimmed)) {
    throw new Error("La región de Vertex AI no es válida (usa 'global' o una región como 'us-central1').");
  }
  return trimmed;
}

export function parseServiceAccountJson(raw: unknown): {
  clientEmail: string;
  privateKey: string;
  projectId?: string;
} {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 32_768) {
      throw new Error("El JSON de la cuenta de servicio es inválido o demasiado grande.");
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("El archivo de cuenta de servicio no contiene JSON válido.");
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("El JSON de cuenta de servicio debe ser un objeto válido.");
  }
  const data = parsed as Record<string, unknown>;
  if (data.type !== undefined && data.type !== "service_account") {
    throw new Error("El JSON debe corresponder a una cuenta de servicio (type: service_account).");
  }
  const clientEmail = typeof data.client_email === "string" ? data.client_email.trim() : "";
  const privateKey = typeof data.private_key === "string" ? data.private_key.replace(/\\n/g, "\n").trim() : "";
  if (!EMAIL_RE.test(clientEmail) || clientEmail.length > 256) {
    throw new Error("La cuenta de servicio debe incluir un client_email válido.");
  }
  if (
    !privateKey ||
    privateKey.length > MAX_PRIVATE_KEY_LENGTH ||
    !/-----BEGIN (?:RSA )?PRIVATE KEY-----/.test(privateKey)
  ) {
    throw new Error("La cuenta de servicio debe incluir una private_key PEM válida.");
  }
  try {
    createPrivateKey(privateKey);
  } catch {
    throw new Error("La clave privada PEM de la cuenta de servicio no es válida.");
  }

  let projectId: string | undefined;
  if (typeof data.project_id === "string" && data.project_id.trim()) {
    projectId = normalizeVertexProjectId(data.project_id);
  }
  return { clientEmail, privateKey, projectId };
}

export function validateVertexConfig(input: unknown): VertexAPIConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Configuración de Google Vertex AI inválida.");
  }
  const data = input as Record<string, unknown>;
  const mode = data.mode === "service_account" ? "service_account" : data.mode === "express" ? "express" : null;
  if (!mode) {
    throw new Error("Selecciona un modo de autenticación válido para Vertex AI.");
  }

  const modelIds = normalizeManualModelIds(data.modelIds ?? []);

  if (mode === "express") {
    if (
      typeof data.apiKey !== "string" ||
      !data.apiKey.trim() ||
      data.apiKey.length > 4096 ||
      /[\x00-\x1f\x7f]/.test(data.apiKey)
    ) {
      throw new Error("Ingresa una API key de Vertex AI Express válida.");
    }
    return { mode: "express", apiKey: data.apiKey.trim(), modelIds };
  }

  let clientEmail = typeof data.clientEmail === "string" ? data.clientEmail.trim() : "";
  let privateKey = typeof data.privateKey === "string" ? data.privateKey.replace(/\\n/g, "\n").trim() : "";
  let extractedProjectId: string | undefined;

  if (typeof data.serviceAccountJson === "string" && data.serviceAccountJson.trim()) {
    const parsed = parseServiceAccountJson(data.serviceAccountJson);
    clientEmail = parsed.clientEmail;
    privateKey = parsed.privateKey;
    extractedProjectId = parsed.projectId;
  } else {
    const parsed = parseServiceAccountJson({
      type: "service_account",
      client_email: clientEmail,
      private_key: privateKey,
    });
    clientEmail = parsed.clientEmail;
    privateKey = parsed.privateKey;
  }

  const projectId = normalizeVertexProjectId(
    typeof data.projectId === "string" && data.projectId.trim() ? data.projectId : extractedProjectId
  );
  const location = normalizeVertexLocation(data.location);

  return {
    mode: "service_account",
    projectId,
    location,
    clientEmail,
    privateKey,
    modelIds,
  };
}

export function readVertexConfig(stored: string | undefined): VertexAPIConfig | null {
  if (!stored) return null;
  try {
    return validateVertexConfig(JSON.parse(stored));
  } catch {
    return null;
  }
}

export function publicVertexConfig(config: VertexAPIConfig | null): PublicVertexConfig | null {
  if (!config) return null;
  if (config.mode === "express") {
    return { mode: "express", modelIds: config.modelIds };
  }
  return {
    mode: "service_account",
    projectId: config.projectId,
    location: config.location,
    clientEmail: config.clientEmail,
    modelIds: config.modelIds,
  };
}

export function getVertexBaseURL(config: VertexAPIConfig): string {
  if (config.mode === "express") {
    return "https://aiplatform.googleapis.com/v1/publishers/google";
  }
  const host =
    config.location === "global"
      ? "aiplatform.googleapis.com"
      : `${config.location}-aiplatform.googleapis.com`;
  return `https://${host}/v1/projects/${encodeURIComponent(config.projectId)}/locations/${encodeURIComponent(config.location)}/publishers/google`;
}

export function getVertexPublisherModelsURL(config: VertexServiceAccountConfig): string {
  const host =
    config.location === "global"
      ? "aiplatform.googleapis.com"
      : `${config.location}-aiplatform.googleapis.com`;
  return `https://${host}/v1beta1/publishers/google/models?pageSize=200`;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function createVertexJwtAssertion(
  config: Pick<VertexServiceAccountConfig, "clientEmail" | "privateKey">,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: config.clientEmail,
      scope: VERTEX_OAUTH_SCOPE,
      aud: VERTEX_OAUTH_TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(config.privateKey);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

interface CachedAccessToken {
  token: string;
  expiresAt: number;
}

const accessTokenCache = new Map<string, CachedAccessToken>();
const MAX_TOKEN_CACHE_ENTRIES = 64;

export function clearVertexTokenCache() {
  accessTokenCache.clear();
}

/**
 * Exchanges a signed Service Account JWT for a short-lived Google OAuth2 Bearer token.
 * Always targets the hardcoded Google OAuth2 token endpoint (never a user-supplied token_uri).
 */
export async function getVertexAccessToken(
  config: Pick<VertexServiceAccountConfig, "clientEmail" | "privateKey">,
  options: { fetchImpl?: typeof fetch; now?: () => number } = {}
): Promise<string> {
  const now = options.now ?? Date.now;
  const currentMs = now();
  const fingerprint = createHash("sha256")
    .update(`${config.clientEmail}\0${config.privateKey}`)
    .digest("hex");

  const cached = accessTokenCache.get(fingerprint);
  if (cached && cached.expiresAt - currentMs > 120_000) {
    return cached.token;
  }

  const assertion = createVertexJwtAssertion(config, Math.floor(currentMs / 1000));
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(VERTEX_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
    redirect: "error",
    cache: "no-store",
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Vertex AI OAuth authentication failed (${response.status}).`);
  }

  const data = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof data.access_token !== "string" || !data.access_token.trim()) {
    throw new Error("Vertex AI OAuth response did not include an access token.");
  }

  const expiresInSec =
    typeof data.expires_in === "number" && Number.isFinite(data.expires_in) && data.expires_in > 0
      ? Math.min(data.expires_in, 3600)
      : 3000;

  if (accessTokenCache.size >= MAX_TOKEN_CACHE_ENTRIES) {
    const firstKey = accessTokenCache.keys().next().value;
    if (firstKey) accessTokenCache.delete(firstKey);
  }
  accessTokenCache.set(fingerprint, {
    token: data.access_token,
    expiresAt: currentMs + expiresInSec * 1000,
  });

  return data.access_token;
}

/**
 * Fetch wrapper for @ai-sdk/google when targeting Vertex AI with Service Account OAuth2.
 * Replaces x-goog-api-key with a freshly cached Authorization: Bearer token.
 */
export function createVertexOAuthFetch(
  config: Pick<VertexServiceAccountConfig, "clientEmail" | "privateKey">,
  fetchImpl: typeof fetch = fetch
): typeof fetch {
  return async (input, init) => {
    const token = await getVertexAccessToken(config, { fetchImpl });
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );
    headers.delete("x-goog-api-key");
    headers.set("Authorization", `Bearer ${token}`);
    return fetchImpl(input, { ...init, headers });
  };
}
