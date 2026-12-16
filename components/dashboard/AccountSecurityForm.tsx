"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateUserPassword, deleteOwnAccount } from "@/app/actions/auth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { KeyRound, CheckCircle2, Loader2, Eye, EyeOff, Lock, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { translateAuthError } from "@/utils/i18n/auth-errors";
import { getAccountCopy } from "@/utils/i18n/account-copy";
import { toast } from "sonner";

interface AuthDetails {
  email: string;
  hasGoogle: boolean;
  hasPassword: boolean;
}

export function AccountSecurityForm({
  authDetails,
  isPasswordRecovery = false,
}: {
  authDetails?: AuthDetails | null;
  isPasswordRecovery?: boolean;
}) {
  const { t, language } = useLanguage();
  const accountCopy = getAccountCopy(language);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [hasPasswordLocal, setHasPasswordLocal] = useState(authDetails?.hasPassword ?? false);
  const [recoveryResolved, setRecoveryResolved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [confirmWord, setConfirmWord] = useState("");
  const [isDeletingAccount, startDeleteAccount] = useTransition();

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError(t.settings.securityPasswordLength);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(t.settings.securityPasswordMismatch);
      return;
    }

    const formData = new FormData();
    formData.append("newPassword", newPassword);
    formData.append("confirmPassword", confirmPassword);

    startTransition(async () => {
      const result = await updateUserPassword(formData);
      if (result.error) {
        const msg = translateAuthError(t.auth, result.error);
        setError(msg);
        toast.error(msg);
      } else {
        setHasPasswordLocal(true);
        setNewPassword("");
        setConfirmPassword("");
        if (isPasswordRecovery) {
          setRecoveryResolved(true);
          router.replace("/dashboard/settings?tab=security", { scroll: false });
        }
        toast.success(t.settings.securityPasswordSuccess);
      }
    });
  };

  const requiredWord = t.settings.deleteAccountConfirmWord;

  const handleDeleteAccount = () => {
    if (confirmWord.trim().toUpperCase() !== requiredWord.toUpperCase()) return;
    startDeleteAccount(async () => {
      try {
        const res = await deleteOwnAccount();
        if (res?.accountDeleted !== true) {
          toast.error(res?.error === "NOT_SIGNED_IN" ? accountCopy.notSignedIn : accountCopy.deletionFailed);
          return;
        }
        setShowDeleteDialog(false);
        toast.success(t.settings.deleteAccountSuccess);
        router.push("/login");
      } catch {
        toast.error(accountCopy.deletionFailed);
      }
    });
  };

  return (
    <div className="space-y-10">
      <div className="w-full flex flex-col space-y-6">
        <div className="space-y-1">
          <h2 className="font-serif text-2xl font-normal tracking-[-0.015em] text-foreground leading-tight">
            {t.settings.securityTitle}
          </h2>
          <p className="text-xs text-muted-foreground text-pretty">
            {t.settings.securitySubtitle}
          </p>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-b border-border py-5">
          <div className="space-y-1 min-w-0">
            <dt className="text-xs font-medium text-muted-foreground">
              {t.settings.securityEmailLabel}
            </dt>
            <dd className="text-sm font-mono text-foreground truncate">
              {authDetails?.email || "user@example.com"}
            </dd>
          </div>

          <div className="space-y-1.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {t.settings.securityMethodsLabel}
            </dt>
            <dd className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium">
              {authDetails?.hasGoogle && (
                <span className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Google</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-foreground">
                {hasPasswordLocal ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                )}
                <span>
                  {hasPasswordLocal
                    ? t.settings.securityPasswordActive
                    : t.settings.securityNoPassword}
                </span>
              </span>
            </dd>
          </div>
        </dl>

        {isPasswordRecovery && !recoveryResolved && (
          <div
            role="status"
            className="rounded-lg border border-primary/35 bg-accent/40 px-4 py-3.5 space-y-1"
          >
            <p className="text-sm font-semibold text-foreground">
              {accountCopy.recoveryTitle}
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
              {accountCopy.recoveryDesc}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col space-y-5">
          <div className="space-y-1">
            <h3 className="font-serif text-lg font-normal text-foreground">
              {hasPasswordLocal
                ? t.settings.securityChangePasswordTitle
                : t.settings.securitySetPasswordTitle}
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
              {t.settings.securityPasswordExplanation}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="newPassword" className="text-xs font-medium text-foreground">
                {t.settings.securityNewPasswordLabel}
              </Label>
              <div className="relative">
                <Input
                  id="newPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                  className="text-base sm:text-sm h-11 pr-11 bg-card"
                  disabled={isPending}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                  aria-pressed={showPassword}
                  aria-controls="newPassword"
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors touch-target flex items-center justify-center cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="confirmPassword" className="text-xs font-medium text-foreground">
                {t.settings.securityConfirmPasswordLabel}
              </Label>
              <Input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                required
                className="text-base sm:text-sm h-11 bg-card"
                disabled={isPending}
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="text-xs sm:text-sm text-destructive-text bg-destructive/10 border border-destructive/25 px-3 py-2.5 rounded-lg"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end pt-1">
            <Button
              type="submit"
              disabled={isPending || !newPassword || !confirmPassword}
              className="text-sm font-medium min-h-11 px-5 cursor-pointer flex items-center justify-center gap-2 w-full sm:w-auto"
            >
              {isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isPending
                  ? t.settings.saving
                  : hasPasswordLocal
                    ? t.settings.securityUpdatePasswordBtn
                    : t.settings.securitySetPasswordBtn}
              </span>
            </Button>
          </div>
        </form>
      </div>

      {/* Self-service Account & Data Deletion */}
      <div className="w-full border-t border-destructive/30 pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1">
          <h3 className="font-serif text-lg font-normal text-foreground">
            {t.settings.deleteAccountTitle}
          </h3>
          <p className="text-xs text-muted-foreground max-w-lg text-pretty">
            {t.settings.deleteAccountDesc}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setConfirmWord("");
            setShowDeleteDialog(true);
          }}
          className="min-h-11 px-4 text-xs font-semibold text-destructive-text border-destructive/40 bg-card hover:bg-destructive/10 shrink-0 cursor-pointer"
        >
          <Trash2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
          <span>{t.settings.deleteAccountBtn}</span>
        </Button>
      </div>

      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:max-w-md p-6 rounded-xl">
          <DialogHeader className="space-y-2">
            <DialogTitle className="font-serif text-xl font-semibold text-foreground">
              {t.settings.deleteAccountConfirmTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed text-pretty">
              {t.settings.deleteAccountConfirmDesc}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="delete-confirm-word" className="text-xs font-medium text-foreground">
              {requiredWord}
            </Label>
            <Input
              id="delete-confirm-word"
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              placeholder={requiredWord}
              className="h-11 text-base sm:text-sm font-mono"
              disabled={isDeletingAccount}
            />
          </div>

          <DialogFooter className="flex flex-row gap-2 pt-2 sm:justify-end bg-transparent border-0 p-0 m-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
              disabled={isDeletingAccount}
              className="flex-1 min-h-11 text-xs cursor-pointer"
            >
              {t.history.cancelDeleteBtn}
            </Button>
            <Button
              type="button"
              onClick={handleDeleteAccount}
              disabled={
                isDeletingAccount ||
                confirmWord.trim().toUpperCase() !== requiredWord.toUpperCase()
              }
              className="flex-1 min-h-11 bg-destructive hover:bg-destructive/90 text-destructive-foreground text-xs font-semibold cursor-pointer"
            >
              {isDeletingAccount ? t.history.deletingBtn : t.settings.deleteAccountBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
