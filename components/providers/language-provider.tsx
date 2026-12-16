"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { dictionaries, LanguageType } from "@/utils/i18n/dictionaries";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";

type LanguageContextType = {
  language: LanguageType;
  setLanguage: (lang: LanguageType) => void;
  outputLanguage: string;
  setOutputLanguage: (lang: string) => void;
  t: typeof dictionaries["English"];
};

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({
  children,
  initialLanguage = "Spanish",
  initialOutputLanguage = "Spanish",
}: {
  children: React.ReactNode;
  initialLanguage?: LanguageType;
  initialOutputLanguage?: string;
}) {
  const [language, setLanguageState] = useState<LanguageType>(initialLanguage);
  const [outputLanguage, setOutputLanguageState] = useState<string>(() =>
    normalizeOutputLanguage(initialOutputLanguage, initialLanguage)
  );
  const [prevInitialLang, setPrevInitialLang] = useState<LanguageType>(initialLanguage);
  const [prevInitialOutputLang, setPrevInitialOutputLang] = useState<string>(initialOutputLanguage);

  if (prevInitialLang !== initialLanguage) {
    setPrevInitialLang(initialLanguage);
    setLanguageState(initialLanguage);
  }

  if (prevInitialOutputLang !== initialOutputLanguage) {
    setPrevInitialOutputLang(initialOutputLanguage);
    setOutputLanguageState(normalizeOutputLanguage(initialOutputLanguage, initialLanguage));
  }

  // Keep <html lang="..."> synced with the active UI language.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = languageTypeToBcp47(language);
  }, [language]);

  const setLanguage = (lang: LanguageType) => {
    setLanguageState(lang);
    try {
      localStorage.setItem("vellura_ui_language", lang);
      document.cookie = `vellura_ui_language=${lang}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {}
  };

  const setOutputLanguage = (lang: string) => {
    const normalized = normalizeOutputLanguage(lang, language);
    setOutputLanguageState(normalized);
    try {
      localStorage.setItem("vellura_output_language", normalized);
      document.cookie = `vellura_output_language=${normalized}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {}
  };

  const t = dictionaries[language] || dictionaries["Spanish"] || dictionaries["English"];

  return (
    <LanguageContext.Provider value={{ language, setLanguage, outputLanguage, setOutputLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
