"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { VelluraLogo } from "@/components/ui/vellura-logo";
import { LanguageQuickSelect } from "@/components/ui/LanguageQuickSelect";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useLanguage } from "@/components/providers/language-provider";

export function AuthHeader() {
  const { t } = useLanguage();

  return (
    <header className="border-b border-border bg-card/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex min-h-11 items-center gap-2 text-foreground">
            <VelluraLogo aria-hidden="true" className="h-7 w-7 text-primary" />
            <span className="font-serif text-xl font-semibold tracking-tight">Vellura</span>
          </Link>
          <Link
            href="/"
            className="hidden sm:inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.auth.backToHome}</span>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <LanguageQuickSelect />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
