"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { VelluraLogo } from "@/components/ui/vellura-logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { LanguageQuickSelect } from "@/components/ui/LanguageQuickSelect";
import { useLanguage } from "@/components/providers/language-provider";

export function LandingPage({ isSignedIn }: { isSignedIn: boolean }) {
  const { t } = useLanguage();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Masthead */}
      <header className="border-b border-border bg-card/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 sm:gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2 sm:gap-2.5 text-foreground shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <VelluraLogo aria-hidden="true" className="h-7 w-7 text-primary shrink-0" />
            <span className="font-serif text-xl font-semibold tracking-tight leading-none">
              Vellura
            </span>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <LanguageQuickSelect />
            <ThemeToggle />
            {isSignedIn ? (
              <Link
                href="/dashboard"
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-primary px-3.5 sm:px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span>{t.landing.openWorkspace}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden sm:inline-flex min-h-9 items-center whitespace-nowrap shrink-0 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {t.landing.signIn}
                </Link>
                <Link
                  href="/login?mode=signup"
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-primary px-3.5 sm:px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span>{t.landing.startWriting}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Editorial Hero + Authentic Paper Specimen */}
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-5 lg:pt-4">
              <h1 className="font-serif text-4xl font-semibold leading-[1.08] tracking-[-0.02em] text-foreground sm:text-5xl text-balance">
                {t.landing.heroTitle}
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground text-pretty">
                {t.landing.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href={isSignedIn ? "/dashboard" : "/login?mode=signup"}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <span>{isSignedIn ? t.landing.openWorkspace : t.landing.heroPrimaryCta}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                {!isSignedIn && (
                  <Link
                    href="/login"
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary"
                  >
                    {t.landing.heroSecondaryCta}
                  </Link>
                )}
              </div>

              <p className="mt-4 text-xs font-medium text-muted-foreground tabular-nums">
                {t.landing.heroTerms}
              </p>
            </div>

            {/* Real Before / After Specimen */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="editorial-surface p-4">
                  <div className="text-xs font-semibold text-foreground">
                    {t.landing.specimenResumeLabel}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground text-pretty">
                    {t.landing.specimenResumeSnippet}
                  </p>
                </div>
                <div className="editorial-surface p-4">
                  <div className="text-xs font-semibold text-foreground">
                    {t.landing.specimenJobLabel}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground text-pretty">
                    {t.landing.specimenJobSnippet}
                  </p>
                </div>
              </div>

              <article
                aria-label={t.landing.specimenPaperLabel}
                className="stationery-sheet rounded-lg p-6 sm:p-9"
              >
                <div className="flex items-center justify-between border-b border-[var(--paper-border)] pb-3 text-xs text-[var(--paper-muted)]">
                  <span className="font-medium">{t.landing.specimenPaperLabel}</span>
                  <span className="tabular-nums">PDF · A4</span>
                </div>
                <div className="mt-5 max-w-[62ch] space-y-4 font-serif text-[15px] leading-[1.68] text-[var(--paper-foreground)]">
                  <p className="font-medium">{t.landing.specimenSalutation}</p>
                  <p>{t.landing.specimenBody1}</p>
                  <p>{t.landing.specimenBody2}</p>
                  <p className="whitespace-pre-line pt-1 font-medium">
                    {t.landing.specimenClosing}
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Editorial Craft Section (typographic prose, zero 3-card icon cliché) */}
        <section className="border-t border-border bg-card/60">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <h2 className="font-serif text-2xl font-semibold leading-snug tracking-tight text-foreground sm:text-3xl text-balance">
                  {t.landing.craftHeading}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground text-pretty">
                  {t.landing.craftLead}
                </p>
              </div>

              <dl className="lg:col-span-7 divide-y divide-border border-t border-b border-border">
                <div className="py-5">
                  <dt className="text-sm font-semibold text-foreground">
                    {t.landing.craftPoint1Title}
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground text-pretty">
                    {t.landing.craftPoint1Desc}
                  </dd>
                </div>
                <div className="py-5">
                  <dt className="text-sm font-semibold text-foreground">
                    {t.landing.craftPoint2Title}
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground text-pretty">
                    {t.landing.craftPoint2Desc}
                  </dd>
                </div>
                <div className="py-5">
                  <dt className="text-sm font-semibold text-foreground">
                    {t.landing.craftPoint3Title}
                  </dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground text-pretty">
                    {t.landing.craftPoint3Desc}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card/50">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Vellura · {t.landing.footerNote}</span>
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {isSignedIn ? (
              <Link
                href="/dashboard"
                className="inline-flex min-h-11 sm:min-h-9 items-center font-medium text-foreground underline underline-offset-4"
              >
                {t.landing.openWorkspace}
              </Link>
            ) : (
              <>
                <Link
                  href="/login?mode=signup"
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span>{t.landing.heroPrimaryCta}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 sm:min-h-9 items-center px-1 font-medium text-foreground underline underline-offset-4"
                >
                  {t.landing.signIn}
                </Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
