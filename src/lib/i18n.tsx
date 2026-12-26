"use client";

import React, { createContext, useContext, useState } from "react";

export type Language = "en" | "hi";

interface LanguageContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  toggleLang: () => void;
  t: (en: string, hi: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Language>("en");

  const value: LanguageContextValue = {
    lang,
    setLang,
    toggleLang: () => setLang((prev) => (prev === "en" ? "hi" : "en")),
    t: (en, hi) => (lang === "hi" ? hi : en),
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used inside LanguageProvider");
  }
  return ctx;
}
