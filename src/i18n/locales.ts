// Locale registry shared by server and client code. Safe to import anywhere.
export const LOCALES = ["en", "fr", "ar"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  fr: "Français",
  ar: "العربية",
};

export const LOCALE_DIR: Record<Locale, "ltr" | "rtl"> = {
  en: "ltr",
  fr: "ltr",
  ar: "rtl",
};

/**
 * Used for dates and numbers: language-appropriate month/weekday names,
 * with Western (Latin, 0–9) digits enforced everywhere — including Arabic.
 */
export const INTL_LOCALE: Record<Locale, string> = {
  en: "en-GB-u-nu-latn",
  fr: "fr-FR-u-nu-latn",
  ar: "ar-u-nu-latn",
};

export const LOCALE_COOKIE = "noor_lang";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : "en";
}
