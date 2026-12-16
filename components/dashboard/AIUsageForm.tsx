"use client";

import { ArrowRight, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/providers/language-provider";
import { useOptionalQuota } from "@/components/providers/quota-provider";
import type { LanguageType } from "@/utils/i18n/dictionaries";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";
import { DEFAULT_DAILY_LIMIT } from "@/utils/limits";

const RESET_HINT: Record<LanguageType, string> = {
  Spanish: "Se reinician a las 00:00 UTC ({local} en tu zona)",
  English: "Resets at 00:00 UTC ({local} your time)",
  French: "Réinitialisation à 00h00 UTC ({local} heure locale)",
  Portuguese: "Reinicia às 00:00 UTC ({local} no seu horário)",
};

export function AIUsageForm({
  dailyLimit,
  hasBYOK,
  onManageKeys,
}: {
  dailyLimit: number;
  hasBYOK: boolean;
  onManageKeys?: () => void;
}) {
  const { t, language } = useLanguage();
  const quota = useOptionalQuota();
  const displayedDailyLimit = quota ? quota.dailyLimit : dailyLimit;

  let resetLocal = "";
  try {
    const midnightUtc = new Date();
    midnightUtc.setUTCHours(24, 0, 0, 0);
    resetLocal = new Intl.DateTimeFormat(languageTypeToBcp47(language), {
      hour: "2-digit",
      minute: "2-digit",
    }).format(midnightUtc);
  } catch {
    resetLocal = "00:00";
  }

  return (
    <div className="w-full flex flex-col space-y-6">
      <div className="space-y-1">
        <h2 className="font-serif text-xl font-normal tracking-[-0.01em] text-foreground leading-tight">
          {t.settings.dailyLimits}
        </h2>
        <p className="text-xs text-muted-foreground text-pretty">
          {t.settings.dailyLimitsDesc}
        </p>
      </div>

      <div className="border-t border-b border-border py-4 space-y-1">
        <div className="flex items-baseline gap-1.5">
          <span className="font-serif text-3xl font-normal text-foreground tabular-nums">
            {displayedDailyLimit}
          </span>
          <span className="text-xs text-muted-foreground font-medium tabular-nums">
            / {DEFAULT_DAILY_LIMIT} {t.settings.remainingGen.toLowerCase()}
          </span>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
          {(RESET_HINT[language] ?? RESET_HINT.Spanish).replace("{local}", resetLocal)}
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-normal text-foreground flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <span>{t.settings.byokTitle}</span>
          </h3>
          {hasBYOK && (
            <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {t.settings.statusActive}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
          {hasBYOK ? t.settings.keyStoredSecurely : t.settings.byokDesc}
        </p>
        {onManageKeys && (
          <Button
            type="button"
            variant="outline"
            onClick={onManageKeys}
            className="w-full min-h-11 bg-card text-xs font-medium justify-between cursor-pointer"
          >
            <span>{t.settings.manageByokLink}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
