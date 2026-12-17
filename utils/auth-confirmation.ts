export type ConfirmOtpType = "signup" | "email";

export type ConfirmRegistrationResult =
  | { status: "confirmed"; confirmedEmail: string | null }
  | { status: "active_session"; activeEmail: string | null }
  | { status: "invalid_or_expired"; reason?: string };

export interface ConfirmRegistrationInput {
  tokenHash?: string | null;
  type?: string | null;
  code?: string | null;
  signOutFirst?: boolean;
}

export interface ConfirmRegistrationDeps {
  getCurrentUser: () => Promise<{ id: string; email?: string | null } | null>;
  signOutLocal: () => Promise<{ error: string | null }>;
  verifyOtp: (params: {
    tokenHash: string;
    type: ConfirmOtpType;
  }) => Promise<{ email: string | null; error: string | null }>;
  exchangeCodeForSession: (
    code: string,
  ) => Promise<{ email: string | null; error: string | null }>;
}

export function parseConfirmOtpType(raw: string | null | undefined): ConfirmOtpType | null {
  const normalized = (raw ?? "").trim().toLowerCase();
  if (!normalized || normalized === "signup") return "signup";
  if (normalized === "email") return "email";
  return null;
}

/**
 * Confirms an email registration link with two strict guarantees:
 * 1. If another user session is currently active in this browser, refuse to confirm
 *    until the user explicitly closes that session first (signOutFirst: true).
 * 2. After confirming, always clear the temporary verification session so the user
 *    returns to /login and signs in intentionally with their own credentials.
 */
export async function executeConfirmRegistration(
  deps: ConfirmRegistrationDeps,
  input: ConfirmRegistrationInput,
): Promise<ConfirmRegistrationResult> {
  const tokenHash = (input.tokenHash ?? "").trim();
  const code = (input.code ?? "").trim();
  const otpType = parseConfirmOtpType(input.type);

  if (tokenHash && !otpType) {
    return { status: "invalid_or_expired", reason: "UNSUPPORTED_TYPE" };
  }

  if (!tokenHash && !code) {
    return { status: "invalid_or_expired", reason: "MISSING_TOKEN" };
  }

  const activeUser = await deps.getCurrentUser();
  if (activeUser) {
    if (!input.signOutFirst) {
      return {
        status: "active_session",
        activeEmail: activeUser.email ?? null,
      };
    }

    const { error: signOutError } = await deps.signOutLocal();
    if (signOutError) {
      return {
        status: "active_session",
        activeEmail: activeUser.email ?? null,
      };
    }
  }

  const verification = tokenHash
    ? await deps.verifyOtp({ tokenHash, type: otpType ?? "signup" })
    : await deps.exchangeCodeForSession(code);

  if (verification.error) {
    return {
      status: "invalid_or_expired",
      reason: verification.error,
    };
  }

  // Always drop the session created by verification so the user lands on the
  // login form and authenticates cleanly with their email and password.
  await deps.signOutLocal().catch(() => ({ error: null }));

  return {
    status: "confirmed",
    confirmedEmail: verification.email ?? null,
  };
}
