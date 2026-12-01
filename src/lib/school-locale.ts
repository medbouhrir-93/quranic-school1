import { INTL_LOCALE, LOCALE_DIR, LOCALE_NAMES, isLocale, type Locale } from "@/i18n/locales";

/** Common language metadata; each school retains its own translation catalogue. */
export const SCHOOL_LANGUAGES = (["ar", "fr", "en"] as const).map((code) => ({
  code,
  label: LOCALE_NAMES[code],
  short: code === "ar" ? "العربية" : code.toUpperCase(),
  dir: LOCALE_DIR[code],
}));
export const isSchoolLanguage = isLocale;
export type SchoolLanguage = Locale;
export function schoolDate(lang: Locale, value?: string | null) {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(INTL_LOCALE[lang], {
    numberingSystem: "latn", day: "numeric", month: "short", year: "numeric",
  }).format(date);
}
export function interpolateTranslation(value: string, vars?: Record<string, string | number>) {
  if (!vars) return value;
  return Object.entries(vars).reduce((text, [key, item]) => text.split(`{${key}}`).join(String(item)), value);
}
