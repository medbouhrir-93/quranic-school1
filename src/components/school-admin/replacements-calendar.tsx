"use client";

import { useMemo } from "react";
import { daysInMonth, firstWeekday, isWithin, pad, parseMonth, shiftMonth } from "@/lib/calendar-days";

type Lang = "en" | "fr" | "ar";

export type CalendarReplacement = {
  id: number;
  groupName: string;
  holderName: string;
  substituteName: string;
  status: string;
  effectiveActive: boolean;
  /** First day covered, "YYYY-MM-DD" (school timezone), precomputed by the loader. */
  startDay: string;
  /** Last day covered (inclusive), "YYYY-MM-DD". */
  endDay: string;
};

const MONTHS: Record<Lang, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  fr: ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"],
  ar: ["يناير", "فبراير", "مارس", "أبريل", "ماي", "يونيو", "يوليوز", "غشت", "شتنبر", "أكتوبر", "نونبر", "دجنبر"],
};

const WEEKDAYS: Record<Lang, string[]> = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  fr: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
  ar: ["اثن", "ثلث", "أرب", "خمي", "جمع", "سبت", "أحد"],
};

/**
 * V5-2 replacement calendar.
 *
 * Deliberately free of Date objects and clock reads: the month is a string
 * controlled by the parent, and each replacement carries precomputed day keys.
 * That keeps the component pure (React 19 / react-hooks 7 rules) and makes the
 * grid reproducible in tests.
 */
export function ReplacementsCalendar({
  lang,
  month,
  items,
  onMonthChange,
  onSelectDay,
}: {
  lang: Lang;
  month: string;
  items: CalendarReplacement[];
  onMonthChange: (next: string) => void;
  onSelectDay?: (day: string) => void;
}) {
  const tr = (en: string, fr: string, ar: string) => (lang === "ar" ? ar : lang === "fr" ? fr : en);
  const parsed = parseMonth(month);
  const year = parsed?.year ?? 0;
  const monthNumber = parsed?.month ?? 1;

  const cells = useMemo(() => {
    if (!parsed) return [] as (string | null)[];
    const total = daysInMonth(parsed.year, parsed.month);
    const offset = firstWeekday(parsed.year, parsed.month);
    const output: (string | null)[] = Array.from({ length: offset }, () => null);
    for (let day = 1; day <= total; day += 1) output.push(`${year}-${pad(monthNumber)}-${pad(day)}`);
    while (output.length % 7 !== 0) output.push(null);
    return output;
  }, [parsed, year, monthNumber]);

  if (!parsed) {
    return <p className="text-sm text-gray-500">{tr("Choose a month.", "Choisissez un mois.", "اختر شهراً.")}</p>;
  }

  const monthName = MONTHS[lang][monthNumber - 1];
  const weekdays = lang === "ar" ? WEEKDAYS.ar : lang === "fr" ? WEEKDAYS.fr : WEEKDAYS.en;

  return (
    <div className="rounded-xl border">
      <header className="flex items-center justify-between gap-2 border-b p-3">
        <button type="button" className="rounded border px-2 py-1 text-sm" onClick={() => onMonthChange(shiftMonth(month, -1))}>
          ‹ {tr("Previous", "Précédent", "السابق")}
        </button>
        <h3 className="text-base font-semibold">
          {monthName} {year}
        </h3>
        <button type="button" className="rounded border px-2 py-1 text-sm" onClick={() => onMonthChange(shiftMonth(month, 1))}>
          {tr("Next", "Suivant", "التالي")} ›
        </button>
      </header>

      <div className="grid grid-cols-7 border-b bg-gray-50 text-center text-[11px] font-semibold uppercase text-gray-500">
        {weekdays.map((label) => (
          <span key={label} className="p-2">
            {label}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {cells.map((cell, index) => {
          if (!cell) return <div key={`empty-${index}`} className="min-h-20 border-e border-b bg-gray-50/40" />;
          const dayItems = items.filter((item) => isWithin(cell, item.startDay, item.endDay));
          return (
            <button
              key={cell}
              type="button"
              onClick={() => onSelectDay?.(cell)}
              className="min-h-20 border-e border-b p-1 text-start align-top hover:bg-emerald-50"
            >
              <span className="block text-[11px] font-semibold text-gray-600">{Number(cell.slice(-2))}</span>
              <span className="mt-1 flex flex-col gap-1">
                {dayItems.slice(0, 3).map((item) => (
                  <span
                    key={`${cell}-${item.id}`}
                    title={`${item.groupName} · ${item.holderName} → ${item.substituteName}`}
                    className={`truncate rounded px-1 py-0.5 text-[10px] leading-4 ${
                      item.effectiveActive
                        ? "bg-emerald-700 text-white"
                        : item.status === "active"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-gray-200 text-gray-700"
                    }`}
                  >
                    {item.groupName} · {item.substituteName}
                  </span>
                ))}
                {dayItems.length > 3 && (
                  <span className="text-[10px] text-gray-500">
                    +{dayItems.length - 3} {tr("more", "autres", "أخرى")}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
