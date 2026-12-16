"use client";

import { ArrowRight } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";

export function AuthIntro() {
  const { t } = useLanguage();

  return (
    <div className="w-full max-w-lg">
      <h1 className="font-serif text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-foreground sm:text-4xl lg:text-5xl text-balance">
        {t.auth.productTitle}
      </h1>
      <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground text-pretty">
        {t.auth.productDescription}
      </p>
      <ol className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-5 text-xs sm:text-sm text-foreground">
        {[t.auth.resumeStep, t.auth.jobStep, t.auth.letterStep].map((step, index) => (
          <li key={step} className="flex items-center gap-2.5">
            {index > 0 && <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            <span className="font-medium">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
