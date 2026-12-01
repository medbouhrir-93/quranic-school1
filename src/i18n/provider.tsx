"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { tr, messages, type TranslationKey } from "./index";
import { LOCALE_COOKIE, LOCALE_DIR, normalizeLocale, type Locale } from "./locales";
import { setFormatLocale } from "@/lib/utils";
import { authFetch } from "@/lib/client-session";

type I18nValue = {
  locale: Locale;
  dir: "ltr" | "rtl";
  isRtl: boolean;
  /** Translates a known key. Use vars for {placeholders}. */
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  /** Changes the interface language immediately and saves it for the signed-in user. */
  setLocale: (next: Locale) => void;
  /** Applies a locale without saving it (used when the signed-in user's saved preference is loaded). */
  syncLocale: (next: Locale) => void;
};

const I18nContext = createContext<I18nValue | null>(null);

function applyToDocument(locale: Locale) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.lang = locale;
  root.dir = LOCALE_DIR[locale];
  document.body.classList.toggle("lang-ar", locale === "ar");
}

function writeCookie(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

export function I18nProvider({ initialLocale, children }: { initialLocale: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    const first = normalizeLocale(initialLocale);
    setFormatLocale(first);
    return first;
  });

  useEffect(() => {
    applyToDocument(locale);
  }, [locale]);

  // Dates use the new language in the same render that switches the text.
  const syncLocale = useCallback((next: Locale) => {
    setFormatLocale(next);
    setLocaleState(next);
    writeCookie(next);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setFormatLocale(next);
    setLocaleState(next);
    writeCookie(next);
    // Saves the preference for the signed-in user. Signed-out visitors keep it in the cookie only.
    void authFetch("/api/preferences/language", { method: "POST", body: JSON.stringify({ language: next }) }).catch(() => undefined);
  }, []);

  const t = useCallback((key: TranslationKey, vars?: Record<string, string | number>) => tr(locale, key, vars), [locale]);

  const value = useMemo<I18nValue>(() => ({
    locale,
    dir: LOCALE_DIR[locale],
    isRtl: LOCALE_DIR[locale] === "rtl",
    t,
    setLocale,
    syncLocale,
  }), [locale, t, setLocale, syncLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}

export { messages };
