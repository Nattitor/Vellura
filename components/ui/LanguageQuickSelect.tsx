"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/components/providers/language-provider";
import type { LanguageType } from "@/utils/i18n/dictionaries";

const OPTIONS: Array<{ value: LanguageType; short: string; label: string }> = [
  { value: "English", short: "EN", label: "English" },
  { value: "Spanish", short: "ES", label: "Español" },
  { value: "French", short: "FR", label: "Français" },
  { value: "Portuguese", short: "PT", label: "Português" },
];

export function LanguageQuickSelect() {
  const { language, setLanguage, t } = useLanguage();
  const currentOption = OPTIONS.find((item) => item.value === language) ?? OPTIONS[0];

  return (
    <Select value={language} onValueChange={(val) => val && setLanguage(val as LanguageType)}>
      <SelectTrigger
        aria-label={t.settings.uiLang}
        className="min-h-11 sm:min-h-9 h-9 px-2.5 text-xs border-border bg-card text-foreground cursor-pointer"
      >
        <SelectValue>
          <span className="max-[379px]:inline hidden font-mono">{currentOption.short}</span>
          <span className="max-[379px]:hidden">{currentOption.label}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {OPTIONS.map((item) => (
          <SelectItem key={item.value} value={item.value} className="text-xs cursor-pointer">
            <span className="font-mono text-muted-foreground mr-1.5">{item.short}</span>
            <span>{item.label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
