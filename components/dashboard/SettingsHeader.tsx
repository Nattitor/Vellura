"use client";

import { useLanguage } from "@/components/providers/language-provider";

function splitHeaderTitle(title: string): { lead: string; accent: string } {
  const trimmed = title.trim();
  const lastSpace = trimmed.lastIndexOf(" ");
  if (lastSpace <= 0) return { lead: trimmed, accent: "" };
  return {
    lead: trimmed.slice(0, lastSpace),
    accent: trimmed.slice(lastSpace + 1),
  };
}

export function SettingsHeader({ completionPercentage }: { completionPercentage: number }) {
  const { t } = useLanguage();
  const completion = Math.min(100, Math.max(0, completionPercentage));
  const { lead, accent } = splitHeaderTitle(t.settings.title);

  return (
    <header className="mb-8 border-b border-border pb-6 flex flex-col md:flex-row md:items-end justify-between gap-5">
      <div className="min-w-0">
        <h1 className="font-serif text-[40px] md:text-[48px] font-normal leading-[1.08] tracking-[-0.025em] text-foreground text-balance">
          {lead}
          {accent ? (
            <>
              {" "}
              <em className="italic font-normal text-primary">{accent}</em>
            </>
          ) : null}
        </h1>
        <p className="text-sm sm:text-[15px] leading-relaxed text-muted-foreground mt-2 max-w-2xl text-pretty">
          {t.settings.subtitle}
        </p>
      </div>

      <div className="flex items-center gap-3.5 w-full sm:w-auto self-start md:self-auto pt-1 md:pt-0">
        <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
          {t.settings.profileSetup}
        </span>
        <div
          role="progressbar"
          aria-label={t.settings.profileSetup}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={completion}
          className="flex-1 sm:flex-none sm:w-28 h-1.5 bg-secondary rounded-full overflow-hidden"
        >
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${completion}%` }}
          />
        </div>
        <span className="font-serif text-xl italic font-normal text-primary tabular-nums leading-none">
          {completion}%
        </span>
      </div>
    </header>
  );
}
