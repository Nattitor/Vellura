"use client";

import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { signInWithGoogle, login, signup, requestPasswordReset } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  Mail,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Lock,
  KeyRound,
  ShieldAlert,
  Eye,
  EyeOff,
} from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { translateAuthError } from "@/utils/i18n/auth-errors";
import { toast } from "sonner";

type AuthMode = "login" | "signup" | "forgot";

export function AuthForm() {
  const { language, t } = useLanguage();
  const searchParams = useSearchParams();

  const isExpired = searchParams.get("expired") === "true";
  const isVerified = searchParams.get("verified") === "true";
  const urlError = searchParams.get("error");
  const initialMode: AuthMode = searchParams.get("mode") === "signup" ? "signup" : "login";

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [errorCode, setErrorCode] = useState<string | null>(
    urlError ? "AUTH_GENERIC" : null
  );
  const error = errorCode ? translateAuthError(t.auth, errorCode) : null;

  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [resetEmailSent, setResetEmailSent] = useState(false);

  const handleModeChange = (newMode: AuthMode) => {
    setErrorCode(null);
    setShowPassword(false);
    setVerificationEmail(null);
    setResetEmailSent(false);
    setMode(newMode);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorCode(null);
    const formData = new FormData(e.currentTarget);
    formData.append("preferredLanguage", language);

    startTransition(async () => {
      if (mode === "login") {
        const result = await login(formData);
        if (result?.error) {
          setErrorCode(result.error);
        }
      } else if (mode === "signup") {
        const result = await signup(formData);
        if (result?.error) {
          setErrorCode(result.error);
        } else if (result?.requiresVerification) {
          setVerificationEmail(result.email || "");
          toast.success(t.auth.checkEmailTitle);
        }
      } else if (mode === "forgot") {
        const result = await requestPasswordReset(formData);
        if (result?.error) {
          setErrorCode(result.error);
        } else {
          setResetEmailSent(true);
          toast.success(t.auth.resetEmailSentTitle);
        }
      }
    });
  };

  const handleGoogleSignIn = () => {
    setErrorCode(null);
    startTransition(async () => {
      const result = await signInWithGoogle();
      if (result?.error) {
        setErrorCode(result.error);
        const msg = translateAuthError(t.auth, result.error);
        toast.error(`${t.auth.googleErrorPrefix}: ${msg}`);
      }
    });
  };

  return (
    <div className="w-full flex flex-col items-center">
      {isExpired && (
        <div
          role="status"
          className="w-full mb-5 p-3 rounded-lg bg-amber-500/10 border border-amber-700/25 flex items-start gap-2.5 text-foreground text-xs"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <span>{t.auth.sessionExpiredNotice}</span>
        </div>
      )}

      {isVerified && (
        <div
          role="status"
          className="w-full mb-5 p-3 rounded-lg bg-emerald-500/10 border border-emerald-700/25 flex items-start gap-2.5 text-foreground text-xs"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <span>{t.auth.emailVerifiedNotice}</span>
        </div>
      )}

      {verificationEmail ? (
        <div className="w-full py-4 flex flex-col items-center text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-accent border border-border flex items-center justify-center">
            <Mail className="w-6 h-6 text-accent-foreground" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl font-semibold text-foreground">
              {t.auth.checkEmailTitle}
            </h2>
            <p className="text-sm text-muted-foreground max-w-sm text-pretty">
              {t.auth.checkEmailDesc}{" "}
              <span className="text-foreground font-mono font-medium">{verificationEmail}</span>.
            </p>
          </div>
          <p className="text-xs text-muted-foreground max-w-xs leading-relaxed text-pretty">
            {t.auth.checkEmailInstructions}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleModeChange("login")}
            className="w-full mt-2 min-h-11 text-xs cursor-pointer"
          >
            {t.auth.backToSignIn}
          </Button>
        </div>
      ) : resetEmailSent ? (
        <div className="w-full py-4 flex flex-col items-center text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-accent border border-border flex items-center justify-center">
            <KeyRound className="w-6 h-6 text-accent-foreground" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl font-semibold text-foreground">
              {t.auth.resetEmailSentTitle}
            </h2>
            <p className="text-sm text-muted-foreground max-w-sm text-pretty">
              {t.auth.resetEmailSentDesc}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleModeChange("login")}
            className="w-full mt-2 min-h-11 text-xs cursor-pointer"
          >
            {t.auth.backToSignIn}
          </Button>
        </div>
      ) : (
        <>
          <div className="w-full mb-6 text-center">
            <h2 className="font-serif text-2xl font-semibold text-foreground mb-1.5 tracking-tight">
              {mode === "login"
                ? t.auth.welcomeBack
                : mode === "signup"
                  ? t.auth.createAccount
                  : t.auth.forgotPasswordTitle}
            </h2>
            <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
              {mode === "login"
                ? t.auth.signInSubtitle
                : mode === "signup"
                  ? t.auth.signUpSubtitle
                  : t.auth.forgotPasswordSubtitle}
            </p>
          </div>

          {mode !== "forgot" && (
            <>
              <Button
                type="button"
                variant="outline"
                className="w-full mb-5 h-11 text-sm cursor-pointer flex items-center justify-center gap-2.5"
                onClick={handleGoogleSignIn}
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.7 1 4 3.5 2.2 7.1l3.7 2.8C6.8 6.9 9.2 5 12 5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9c-.3 1.4-1 2.5-2.2 3.3l3.6 2.8c2.1-1.9 3.2-4.8 3.2-8.1z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.9 14.1c-.2-.7-.4-1.4-.4-2.1s.2-1.4.4-2.1L2.2 7.1C1.4 8.6 1 10.2 1 12s.4 3.4 1.2 4.9l3.7-2.8z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.8 0-5.2-1.9-6.1-4.5L2.2 17C4 20.5 7.7 23 12 23z"
                    />
                  </svg>
                )}
                <span>{t.auth.continueWithGoogle}</span>
              </Button>

              <div className="relative w-full mb-5">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs font-medium">
                  <span className="bg-card px-2.5 text-muted-foreground">
                    {t.auth.orWithEmail}
                  </span>
                </div>
              </div>
            </>
          )}

          <form
            key={mode}
            onSubmit={handleSubmit}
            aria-busy={isPending}
            aria-describedby={error ? "auth-error" : undefined}
            className="w-full flex flex-col space-y-4"
          >
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="email" className="text-xs font-medium text-foreground">
                {t.auth.emailLabel}
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={t.auth.emailPlaceholder}
                required
                className="text-base sm:text-sm h-11"
                disabled={isPending}
              />
            </div>

            {mode !== "forgot" && (
              <div className="flex flex-col space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="password" className="text-xs font-medium text-foreground">
                    {t.auth.passwordLabel}
                  </Label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => handleModeChange("forgot")}
                      className="min-h-11 inline-flex items-center sm:min-h-6 sm:py-1 text-xs text-muted-foreground hover:text-foreground underline-offset-4 hover:underline transition-colors cursor-pointer"
                    >
                      {t.auth.forgotPasswordLink}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    minLength={mode === "signup" ? 6 : undefined}
                    required
                    className="text-base sm:text-sm h-11 pr-11"
                    disabled={isPending}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer touch-target flex items-center justify-center"
                    aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                    aria-pressed={showPassword}
                    aria-controls="password"
                    disabled={isPending}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {mode === "signup" && (
                  <p className="text-xs text-muted-foreground">{t.auth.passwordRuleHint}</p>
                )}
              </div>
            )}

            {error && (
              <div
                id="auth-error"
                role="alert"
                className="text-xs sm:text-sm text-destructive-text bg-destructive/10 border border-destructive/25 px-3 py-2.5 rounded-lg flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-destructive-text shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              className="w-full text-sm font-medium h-11 mt-1 cursor-pointer flex items-center justify-center gap-2"
              disabled={isPending}
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : mode === "forgot" ? (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isPending
                  ? mode === "login"
                    ? t.auth.signingInBtn
                    : mode === "signup"
                      ? t.auth.signingUpBtn
                      : t.auth.sendingResetBtn
                  : mode === "login"
                    ? t.auth.signInBtn
                    : mode === "signup"
                      ? t.auth.signUpBtn
                      : t.auth.sendResetLinkBtn}
              </span>
            </Button>
          </form>

          <div className="mt-4 text-center">
            {mode === "forgot" ? (
              <button
                type="button"
                onClick={() => handleModeChange("login")}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer flex items-center justify-center gap-1.5 mx-auto px-2 min-h-11"
                disabled={isPending}
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.auth.backToSignIn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleModeChange(mode === "login" ? "signup" : "login")}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer px-2 min-h-11 inline-flex items-center justify-center"
                disabled={isPending}
              >
                {mode === "login" ? t.auth.noAccountPrompt : t.auth.haveAccountPrompt}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
