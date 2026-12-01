// Central translation system. Dictionaries live in ./dict and are merged here.
import { shellEn, shellFr, shellAr } from "./dict/shell";
import { authEn, authFr, authAr } from "./dict/auth";
import { quranEn, quranFr, quranAr } from "./dict/quran";
import { nrEn, nrFr, nrAr } from "./dict/generated/nourania";
import { qgEn, qgFr, qgAr } from "./dict/generated/quran-games";
import { domainA } from "./dict/domain-a";
import { domainB } from "./dict/domain-b";
import { domainC } from "./dict/domain-c";
import { domainD } from "./dict/domain-d";
import type { Locale } from "./locales";

const baseEn = { ...shellEn, ...authEn, ...quranEn, ...nrEn, ...qgEn };
const baseFr: Record<string, string> = { ...shellFr, ...authFr, ...quranFr, ...nrFr, ...qgFr };
const baseAr: Record<string, string> = { ...shellAr, ...authAr, ...quranAr, ...nrAr, ...qgAr };

// Domain strings use the English sentence as the key, so English is always correct even
// before a translation exists. A missing French or Arabic entry falls back to English.
export const domainStrings: Record<string, [string, string]> = { ...domainA, ...domainB, ...domainC, ...domainD };
const en: Record<string, string> = { ...baseEn };
const fr: Record<string, string> = { ...baseFr };
const ar: Record<string, string> = { ...baseAr };
for (const [key, [frText, arText]] of Object.entries(domainStrings)) {
  if (!(key in en)) en[key] = key.replace(/\bNoor\b/g, "Otrojah");
  if (!(key in fr)) fr[key] = frText;
  if (!(key in ar)) ar[key] = arText;
}

export type MessageKey = keyof typeof baseEn;
// Keys are either a known keyed message or an English sentence used as its own key.
export type TranslationKey = MessageKey | (string & Record<never, never>);

export const messages: Record<Locale, Record<string, string>> = { en, fr, ar };

/** Looks up a message for a locale, falling back to English, then to the key itself. */
import { toWesternDigits } from "@/lib/utils";

export function tr(locale: Locale, key: string, vars?: Record<string, string | number>): string {
  let text = messages[locale]?.[key] ?? messages.en[key] ?? key;
  if (vars) for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return toWesternDigits(text);
}

export { LOCALES, LOCALE_NAMES, LOCALE_DIR, INTL_LOCALE, LOCALE_COOKIE, isLocale, normalizeLocale, type Locale } from "./locales";
