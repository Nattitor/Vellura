"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogOut,
  ShieldAlert,
} from "lucide-react";
import { confirmEmailRegistration } from "@/app/actions/auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/providers/language-provider";

type ConfirmViewState = "active_session" | "confirming" | "confirmed" | "invalid";

interface ConfirmAccountCardProps {
  tokenHash?: string;
  type?: string;
  code?: string;
  initialActiveSession: boolean;
  initialActiveEmail: string | null;
}

const AUTO_REDIRECT_SECONDS = 4;

export function ConfirmAccountCard({
  tokenHash,
  type,
  code,
  initialActiveSession,
  initialActiveEmail,
}: ConfirmAccountCardProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const hasCredentials = Boolean((tokenHash && tokenHash.trim()) || (code && code.trim()));

  const [viewState, setViewState] = useState<ConfirmViewState>(() => {
    if (!hasCredentials) return "invalid";
    if (initialActiveSession) return "active_session";
    return "confirming";
  });
  const [activeEmail, setActiveEmail] = useState<string | null>(initialActiveEmail);
  const [confirmedEmail, setConfirmedEmail] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(AUTO_REDIRECT_SECONDS);
  const [isPending, startTransition] = useTransition();
  const startedRef = useRef(false);

  // Run verification automatically only when there is no active session in this browser.
  // Because this runs client-side after hydration, email security scanners prefetching
  // the URL via GET cannot accidentally consume the single-use confirmation token.
  useEffect(() => {
    if (!hasCredentials || initialActiveSession || startedRef.current) return;
    startedRef.current = true;

    let cancelled = false;
    void confirmEmailRegistration({
      tokenHash,
      type,
      code,
      signOutFirst: false,
    })
      .then((result) => {
        if (cancelled) return;
        if (result.status === "confirmed") {
          setConfirmedEmail(result.confirmedEmail);
          setViewState("confirmed");
        } else if (result.status === "active_session") {
          setActiveEmail(result.activeEmail);
          setViewState("active_session");
        } else {
          setViewState("invalid");
        }
      })
      .catch(() => {
        if (!cancelled) setViewState("invalid");
      });

    return () => {
      cancelled = true;
    };
  }, [code, hasCredentials, initialActiveSession, tokenHash, type]);

  // After showing the "Registration confirmed" window, smoothly return to sign in.
  useEffect(() => {
    if (viewState !== "confirmed") return;

    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          router.replace("/login?verified=true");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [router, viewState]);

  const handleSignOutAndConfirm = () => {
    startTransition(async () => {
      try {
        const result = await confirmEmailRegistration({
          tokenHash,
          type,
          code,
          signOutFirst: true,
        });
        if (result.status === "confirmed") {
          setConfirmedEmail(result.confirmedEmail);
          setSecondsLeft(AUTO_REDIRECT_SECONDS);
          setViewState("confirmed");
        } else if (result.status === "active_session") {
          setActiveEmail(result.activeEmail);
          setViewState("active_session");
        } else {
          setViewState("invalid");
        }
      } catch {
        setViewState("invalid");
      }
    });
  };

  if (viewState === "active_session") {
    return (
      <div
        role="alertdialog"
        aria-labelledby="confirm-active-title"
        aria-describedby="confirm-active-desc"
        className="w-full flex flex-col items-center text-center space-y-5"
      >
        <div className="w-12 h-12 rounded-xl bg-amber-500/12 border border-amber-700/25 flex items-center justify-center">
          <ShieldAlert
            className="w-6 h-6 text-amber-700 dark:text-amber-400"
            aria-hidden="true"
          />
        </div>

        <div className="space-y-2">
          <h1
            id="confirm-active-title"
            className="font-serif text-2xl font-semibold tracking-tight text-foreground text-balance"
          >
            {t.auth.confirmActiveSessionTitle}
          </h1>
          <p
            id="confirm-active-desc"
            className="text-sm text-muted-foreground leading-relaxed text-pretty"
          >
            {t.auth.confirmActiveSessionDesc}
          </p>
        </div>

        {activeEmail && (
          <div className="w-full rounded-md bg-secondary/70 px-3.5 py-2.5 text-xs text-foreground flex flex-col items-center gap-0.5">
            <span className="text-muted-foreground">{t.auth.confirmActiveSessionAccount}</span>
            <span className="font-medium break-all">{activeEmail}</span>
          </div>
        )}

        <div className="w-full flex flex-col gap-2.5 pt-1">
          <Button
            type="button"
            onClick={handleSignOutAndConfirm}
            disabled={isPending}
            className="w-full h-11 text-sm font-medium cursor-pointer flex items-center justify-center gap-2"
          >
            {isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isPending ? t.auth.confirmSigningOut : t.auth.confirmSignOutAndConfirm}
            </span>
          </Button>

          <Link
            href="/dashboard"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "w-full h-11 text-sm cursor-pointer",
            )}
          >
            {t.auth.confirmKeepCurrentSession}
          </Link>
        </div>
      </div>
    );
  }

  if (viewState === "confirming") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full py-4 flex flex-col items-center text-center space-y-4"
      >
        <div className="w-12 h-12 rounded-xl bg-accent border border-border flex items-center justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-accent-foreground" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground text-balance">
            {t.auth.confirmTitle}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
            {t.auth.confirmSubtitle}
          </p>
        </div>
      </div>
    );
  }

  if (viewState === "confirmed") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full py-2 flex flex-col items-center text-center space-y-5"
      >
        <div className="w-12 h-12 rounded-xl bg-emerald-500/12 border border-emerald-700/25 flex items-center justify-center">
          <CheckCircle2
            className="w-6 h-6 text-emerald-700 dark:text-emerald-400"
            aria-hidden="true"
          />
        </div>

        <div className="space-y-2">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground text-balance">
            {t.auth.confirmSuccessTitle}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
            {t.auth.confirmSuccessDesc}
          </p>
        </div>

        {confirmedEmail && (
          <p className="text-xs font-medium text-foreground bg-secondary/70 rounded-md px-3 py-1.5 break-all">
            {confirmedEmail}
          </p>
        )}

        <div className="w-full flex flex-col items-center gap-2.5 pt-1">
          <Link
            href="/login?verified=true"
            className={cn(
              buttonVariants({ variant: "default" }),
              "w-full h-11 text-sm font-medium cursor-pointer flex items-center justify-center gap-2",
            )}
          >
            <span>{t.auth.confirmGoToLogin}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t.auth.confirmRedirectCountdown.replace("{seconds}", String(secondsLeft))}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="w-full py-2 flex flex-col items-center text-center space-y-5"
    >
      <div className="w-12 h-12 rounded-xl bg-destructive/10 border border-destructive/25 flex items-center justify-center">
        <AlertCircle className="w-6 h-6 text-destructive-text" aria-hidden="true" />
      </div>

      <div className="space-y-2">
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground text-balance">
          {t.auth.confirmInvalidTitle}
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed text-pretty">
          {t.auth.confirmInvalidDesc}
        </p>
      </div>

      <Link
        href="/login"
        className={cn(
          buttonVariants({ variant: "default" }),
          "w-full h-11 text-sm font-medium cursor-pointer",
        )}
      >
        {t.auth.confirmGoToLogin}
      </Link>
    </div>
  );
}
