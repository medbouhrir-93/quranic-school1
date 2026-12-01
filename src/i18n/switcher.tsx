"use client";

import { LOCALES, LOCALE_NAMES, type Locale } from "./locales";
import { useI18n } from "./provider";
import { cn } from "@/lib/utils";

/** Segmented control showing the three languages. Used in the header, on the sign-in page and in settings. */
export function LanguageSwitcher({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div role="group" aria-label={t("language.label")} className={cn("inline-flex overflow-hidden rounded-xl border border-[#dfe5dc] bg-white p-0.5", className)}>
      {LOCALES.map((code: Locale) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={locale === code}
          onClick={() => setLocale(code)}
          className={cn(
            "font-semibold transition",
            compact ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs",
            locale === code ? "bg-forest-900 text-white shadow-sm" : "text-[#66776d] hover:bg-[#f4f7f1]",
            code === "ar" && "font-arabic",
          )}
        >
          {code === "en" ? "EN" : code === "fr" ? "FR" : LOCALE_NAMES.ar}
        </button>
      ))}
    </div>
  );
}
