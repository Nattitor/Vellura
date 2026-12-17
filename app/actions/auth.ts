"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { headers } from "next/headers";
import { LanguageType } from "@/utils/i18n/dictionaries";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";
import { toAuthErrorCode } from "@/utils/i18n/auth-errors";
import { getCanonicalOrigin } from "@/utils/safe-redirect";
import {
  executeConfirmRegistration,
  type ConfirmRegistrationInput,
  type ConfirmRegistrationResult,
} from "@/utils/auth-confirmation";

export async function login(formData: FormData) {
  const supabase = await createClient();
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { error: toAuthErrorCode(error.message) };
  }

  // Clean bloated base64 from user_metadata if it was previously set
  if (data?.user?.user_metadata?.avatar_url?.startsWith("data:")) {
    await supabase.auth.updateUser({
      data: { avatar_url: null },
    });
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function signup(formData: FormData) {
  const supabase = await createClient();
  const email = (formData.get("email") as string)?.trim();
  const password = formData.get("password") as string;
  const preferredLanguage = normalizeOutputLanguage(formData.get("preferredLanguage"), "Spanish") as LanguageType;

  const headerList = await headers();
  const origin = getCanonicalOrigin(headerList);

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Email-confirmation flow (option 1): land on login with the verified
      // banner instead of auto-entering the dashboard. The callback drops the
      // exchanged session so nothing gets stranded in mail-app webviews.
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/login?verified=true")}`,
      data: {
        preferred_language: preferredLanguage,
        output_language: preferredLanguage,
        ui_language: preferredLanguage,
      },
    },
  });

  if (error) {
    return { error: toAuthErrorCode(error.message) };
  }

  if (data?.user?.identities?.length === 0) {
    return { error: "EMAIL_EXISTS" };
  }

  if (!data.session) {
    return { 
      success: true, 
      requiresVerification: true, 
      email 
    };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function requestPasswordReset(formData: FormData) {
  const supabase = await createClient();
  const email = (formData.get("email") as string)?.trim();

  if (!email) {
    return { error: "INVALID_EMAIL" };
  }

  const headerList = await headers();
  const origin = getCanonicalOrigin(headerList);

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/dashboard/settings?tab=security&recovery=1")}`,
  });

  if (error) {
    return { error: toAuthErrorCode(error.message) };
  }

  return { success: true };
}

export async function updateUserPassword(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "NOT_SIGNED_IN" };
  }

  const newPassword = formData.get("newPassword") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (!newPassword || newPassword.length < 6) {
    return { error: "WEAK_PASSWORD" };
  }

  if (newPassword !== confirmPassword) {
    return { error: "PASSWORD_MISMATCH" };
  }

  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    return { error: toAuthErrorCode(error.message) };
  }

  revalidatePath("/dashboard/settings");
  return { success: true };
}

export async function getUserAuthDetails() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return null;

  const identities = user.identities || [];
  const providers = identities.map((id) => id.provider);

  return {
    id: user.id,
    email: user.email || "",
    providers,
    hasGoogle: providers.includes("google") || user.app_metadata?.provider === "google",
    hasPassword: providers.includes("email"),
    createdAt: user.created_at,
  };
}

export async function signInWithGoogle() {
  const supabase = await createClient();
  const headerList = await headers();
  const origin = getCanonicalOrigin(headerList);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback`,
      queryParams: {
        access_type: "offline",
        prompt: "consent",
      },
    },
  });

  if (error) {
    return { error: toAuthErrorCode(error.message) };
  }

  if (data.url) {
    redirect(data.url);
  }
}

export async function deleteOwnAccount(): Promise<
  | { success: true; accountDeleted: true }
  | { success: false; accountDeleted: false; error: "NOT_SIGNED_IN" | "ACCOUNT_DELETION_FAILED" }
> {
  // The authenticated, transactional RPC is the only deletion authority. Never
  // substitute partial profile/document erasure for deleting the auth account.
  let supabase: Awaited<ReturnType<typeof createClient>>;
  try {
    supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return { success: false, accountDeleted: false, error: "NOT_SIGNED_IN" };
    }
    const { error } = await supabase.rpc("delete_own_account");
    if (error) {
      return { success: false, accountDeleted: false, error: "ACCOUNT_DELETION_FAILED" };
    }
  } catch {
    return { success: false, accountDeleted: false, error: "ACCOUNT_DELETION_FAILED" };
  }

  // Deletion is already committed. Cleanup failure must not invite a second
  // destructive attempt or misrepresent the account as still present.
  try {
    await supabase.auth.signOut();
  } catch {
    // Auth account deletion remains successful even if cookie cleanup fails.
  }
  revalidatePath("/", "layout");
  return { success: true, accountDeleted: true };
}

export async function confirmEmailRegistration(
  input: ConfirmRegistrationInput,
): Promise<ConfirmRegistrationResult> {
  const supabase = await createClient();

  const result = await executeConfirmRegistration(
    {
      getCurrentUser: async () => {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        return user ? { id: user.id, email: user.email ?? null } : null;
      },
      signOutLocal: async () => {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        return { error: error ? error.message : null };
      },
      verifyOtp: async ({ tokenHash, type }) => {
        const { data, error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type,
        });
        return {
          email: data?.user?.email ?? null,
          error: error ? error.message : null,
        };
      },
      exchangeCodeForSession: async (code) => {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        return {
          email: data?.user?.email ?? null,
          error: error ? error.message : null,
        };
      },
    },
    input,
  );

  if (result.status === "confirmed") {
    revalidatePath("/", "layout");
  }

  return result;
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
