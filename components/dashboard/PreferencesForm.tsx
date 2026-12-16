"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sun, Moon } from "lucide-react";
import { toast } from "sonner";
import { updateProfile } from "@/app/actions/profile";
import { useLanguage } from "@/components/providers/language-provider";
import { LanguageType } from "@/utils/i18n/dictionaries";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";

const subscribeNoop = () => () => {};

const LANG_OPTIONS: Array<{ value: LanguageType; code: string; native: string }> = [
  { value: "English", code: "EN", native: "English" },
  { value: "Spanish", code: "ES", native: "Español" },
  { value: "French", code: "FR", native: "Français" },
  { value: "Portuguese", code: "PT", native: "Português" },
];

export function PreferencesForm({
  initialUiLanguage,
  initialOutputLanguage = "English",
}: {
  initialUiLanguage?: string;
  initialOutputLanguage?: string;
}) {
  const {
    language,
    setLanguage,
    outputLanguage: contextOutputLang,
    setOutputLanguage: setContextOutputLang,
    t,
  } = useLanguage();
  const { resolvedTheme, setTheme } = useTheme();
  const appearanceName = useId();
  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const resolvedInitialUi = (initialUiLanguage as LanguageType) || language;
  const resolvedInitialOutput = normalizeOutputLanguage(
    contextOutputLang || initialOutputLanguage,
    "Spanish"
  );

  const [uiLanguage, setUiLanguage] = useState<LanguageType>(resolvedInitialUi);
  const [outputLanguage, setOutputLanguage] = useState(resolvedInitialOutput);
  const [savedUiLanguage, setSavedUiLanguage] = useState<LanguageType>(resolvedInitialUi);
  const [savedOutputLanguage, setSavedOutputLanguage] = useState(resolvedInitialOutput);
  const [outputLanguageTouched, setOutputLanguageTouched] = useState(
    contextOutputLang !== undefined &&
      normalizeOutputLanguage(contextOutputLang, "Spanish") !== (initialUiLanguage as string)
  );
  const [isPending, setIsPending] = useState(false);

  const hasUnsavedChanges =
    uiLanguage !== savedUiLanguage || outputLanguage !== savedOutputLanguage;

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);

  const handleUiLanguageChange = (val: string | null) => {
    if (!val) return;
    const nextLang = val as LanguageType;
    setUiLanguage(nextLang);
    if (!outputLanguageTouched) {
      setOutputLanguage(nextLang);
    }
  };

  const handleOutputLanguageChange = (val: string | null) => {
    if (!val) return;
    setOutputLanguageTouched(true);
    setOutputLanguage(normalizeOutputLanguage(val, uiLanguage));
  };

  const handleSave = async () => {
    setIsPending(true);
    try {
      const { error } = await updateProfile({
        ui_language: uiLanguage,
        output_language: outputLanguage,
      });
      if (error) {
        toast.error(t.settings.prefSaveError);
      } else {
        setSavedUiLanguage(uiLanguage);
        setSavedOutputLanguage(outputLanguage);
        setLanguage(uiLanguage);
        setContextOutputLang(outputLanguage);
        toast.success(t.settings.saved);
      }
    } catch {
      toast.error(t.settings.prefSaveError);
    } finally {
      setIsPending(false);
    }
  };

  const activeTheme = mounted && resolvedTheme === "dark" ? "dark" : "light";

  return (
    <div className="w-full flex flex-col space-y-6">
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="font-serif text-xl font-normal tracking-[-0.01em] text-foreground leading-tight">
            {t.settings.appPref}
          </h2>
          {hasUnsavedChanges && (
            <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
              · {t.settings.unsavedChanges}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground text-pretty">
          {t.settings.appPrefDesc}
        </p>
      </div>

      <div className="space-y-5">
        <div className="space-y-1.5 pb-5 border-b border-border">
          <Label htmlFor="pref-ui-lang" className="text-xs font-semibold text-foreground">
            {t.settings.uiLang}
          </Label>
          <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
            {t.settings.uiLangDesc}
          </p>
          <Select value={uiLanguage} onValueChange={handleUiLanguageChange}>
            <SelectTrigger id="pref-ui-lang" className="w-full h-11 bg-card text-sm cursor-pointer mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANG_OPTIONS.map((item) => (
                <SelectItem key={item.value} value={item.value} className="text-sm cursor-pointer">
                  <span className="text-xs text-muted-foreground mr-2">{item.code}</span>
                  <span>{item.native}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 pb-5 border-b border-border">
          <Label htmlFor="pref-output-lang" className="text-xs font-semibold text-foreground">
            {t.settings.outputLang}
          </Label>
          <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
            {t.settings.outputLangDesc}
          </p>
          <Select value={outputLanguage} onValueChange={handleOutputLanguageChange}>
            <SelectTrigger id="pref-output-lang" className="w-full h-11 bg-card text-sm cursor-pointer mt-1.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANG_OPTIONS.map((item) => (
                <SelectItem key={item.value} value={item.value} className="text-sm cursor-pointer">
                  <span className="text-xs text-muted-foreground mr-2">{item.code}</span>
                  <span>{item.native}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-foreground">{t.settings.theme}</div>
          <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
            {t.settings.themeDesc}
          </p>
          <fieldset
            className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-secondary border border-border"
          >
            <legend className="sr-only">{t.settings.theme}</legend>
            <label
              className={`relative min-h-11 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring ${
                activeTheme === "light"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <input type="radio" name={appearanceName} value="light" checked={activeTheme === "light"} disabled={!mounted} onChange={() => setTheme("light")} className="sr-only" />
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.nav.themeLight}</span>
            </label>
            <label
              className={`relative min-h-11 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring ${
                activeTheme === "dark"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <input type="radio" name={appearanceName} value="dark" checked={activeTheme === "dark"} disabled={!mounted} onChange={() => setTheme("dark")} className="sr-only" />
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.nav.themeDark}</span>
            </label>
          </fieldset>
        </div>
      </div>

      <Button
        type="button"
        onClick={handleSave}
        disabled={isPending || !hasUnsavedChanges}
        className="w-full text-sm font-medium min-h-11 cursor-pointer"
      >
        {isPending ? t.settings.saving : t.settings.savePref}
      </Button>
    </div>
  );
}
