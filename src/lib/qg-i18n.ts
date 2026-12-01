// Quran Games strings live in the central dictionary (src/i18n/dict/generated/quran-games.ts).
import { tr } from "@/i18n";
import type { Locale } from "@/i18n/locales";

export type QgLang = Locale;

export function qgt(lang: QgLang, key: string, vars?: Record<string, string | number>) {
  return tr(lang, `qg.${key}`, vars);
}

export function pickLang(lang: QgLang, en: string, fr: string, ar: string) {
  return lang === "ar" ? ar : lang === "fr" ? fr : en;
}
