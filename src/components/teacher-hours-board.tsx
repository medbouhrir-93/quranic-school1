"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { addDays, formatHours, mondayOf } from "@/lib/teacher-hours";

type School = "otrojah" | "ahl-alquran";
type Lang = "en" | "fr" | "ar";

type DayCell = { date: string; approvedMinutes: number; pendingMinutes: number; corrections: number; entries: number };
type TeacherRow = {
  teacherId: number;
  teacherName: string;
  approvedMinutes: number;
  pendingMinutes: number;
  corrections: number;
  approvedHours: string;
  pendingHours: string;
  days: DayCell[];
};
type PayrollRow = { teacherId: number | null; period: string; status: string; amount: number; paidAt: string | null };
type Correction = {
  id: number;
  teacherId: number;
  teacherName: string;
  workDate: string;
  durationMinutes: number;
  correctionReason: string | null;
  correctionRequestedAt: string | null;
};
type Summary = {
  from: string;
  to: string;
  periods: string[];
  days: string[];
  teachers: TeacherRow[];
  totals: { approvedMinutes: number; pendingMinutes: number; corrections: number; approvedHours: string };
  payroll: PayrollRow[];
  corrections: Correction[];
};

const WEEKDAYS: Record<Lang, string[]> = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  fr: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
  ar: ["اثن", "ثلث", "أرب", "خمي", "جمع", "سبت", "أحد"],
};

function shortDay(date: string): string {
  return date.slice(8, 10);
}

/**
 * V5-3 — teacher-hours board.
 *
 * Three views sharing ONE server payload (`/api/teacher-attendance?view=summary`) :
 *  - "week": teachers × days grid with approved/pending hours and correction marks;
 *  - "month": printable statement (hours, payroll status, corrections);
 *  - "corrections": journal of open correction requests with resolve/dismiss.
 *
 * React purity: the window is a plain string state, initialised from what the
 * server returns (never from a clock read during render).
 */
export function TeacherHoursBoard({ school, lang, admin }: { school: School; lang: Lang; admin: boolean }) {
  const tr = (en: string, fr: string, ar: string) => (lang === "ar" ? ar : lang === "fr" ? fr : en);
  const send = useCallback(
    (url: string, init?: RequestInit) => (school === "otrojah" ? authFetch(url, init) : aqFetch(url, init)),
    [school],
  );

  const [view, setView] = useState<"week" | "month" | "corrections">("week");
  const [anchor, setAnchor] = useState("");
  const [period, setPeriod] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ school, view: "summary" });
    if (view === "month" && period) params.set("period", period);
    else if (view === "week" && anchor) params.set("anchor", anchor);
    const response = await send(`/api/teacher-attendance?${params.toString()}`);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.error ?? `HTTP ${response.status}`);
    return data as Summary;
  }, [school, send, view, anchor, period]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await load();
        if (!active) return;
        setSummary(data);
        // Anchors are aligned on what the server actually returned.
        setAnchor((current) => current || data.from);
        setPeriod((current) => current || data.from.slice(0, 7));
      } catch (e) {
        if (active) setError(String((e as Error).message));
      }
    })();
    return () => {
      active = false;
    };
  }, [load]);

  async function reload() {
    setError("");
    try {
      setSummary(await load());
    } catch (e) {
      setError(String((e as Error).message));
    }
  }

  async function resolveCorrection(correction: Correction, action: "resolve-correction" | "reject-correction") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const hours = window.prompt(
        action === "resolve-correction"
          ? tr("Corrected hours for this session:", "Heures corrigées pour cette séance :", "الساعات المصححة لهذه الحصة:")
          : "",
        String(Math.round((correction.durationMinutes / 60) * 100) / 100),
      );
      if (hours === null) return;
      const note = window.prompt(
        tr("Reason (kept in the audit log):", "Motif (conservé dans le journal d'audit) :", "السبب (يُحفظ في سجل التدقيق):"),
        "",
      );
      if (note === null) return;
      const response = await send("/api/teacher-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school,
          action,
          recordId: correction.id,
          minutes: action === "resolve-correction" ? Math.round(Number(hours) * 60) : undefined,
          note,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? `HTTP ${response.status}`);
      setNotice(
        action === "resolve-correction"
          ? tr("Correction applied.", "Correction appliquée.", "تم تطبيق التصحيح.")
          : tr("Correction dismissed.", "Demande rejetée.", "تم رفض الطلب."),
      );
      await reload();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function downloadCsv() {
    const params = new URLSearchParams({ school, view: "summary", format: "csv" });
    if (summary) {
      params.set("from", summary.from);
      params.set("to", summary.to);
    }
    const response = await send(`/api/teacher-attendance?${params.toString()}`);
    if (!response.ok) {
      setError(tr("Export failed.", "Échec de l'export.", "فشل التصدير."));
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `teacher-hours-${school}-${summary?.from ?? ""}_${summary?.to ?? ""}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const payrollFor = useMemo(() => {
    const map = new Map<string, PayrollRow>();
    for (const row of summary?.payroll ?? []) {
      if (row.teacherId !== null) map.set(`${row.teacherId}:${row.period}`, row);
    }
    return map;
  }, [summary]);

  const weekdays = lang === "ar" ? WEEKDAYS.ar : lang === "fr" ? WEEKDAYS.fr : WEEKDAYS.en;
  const monthLabel = summary ? summary.periods.join(" · ") : "";
  const title = view === "week"
    ? tr("Weekly hours board", "Feuille hebdomadaire", "الجدول الأسبوعي")
    : view === "month"
      ? tr("Monthly statement", "Relevé mensuel", "الكشف الشهري")
      : tr("Payroll corrections", "Corrections de paie", "تصحيحات الرواتب");

  return (
    <section className="space-y-4 rounded-xl border bg-white p-5 text-gray-900" dir={lang === "ar" ? "rtl" : "ltr"}>
      <header className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h2 className="text-xl font-semibold">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded border text-sm">
            <button type="button" className={view === "week" ? "bg-emerald-800 px-3 py-1 text-white" : "px-3 py-1"} onClick={() => setView("week")}>
              {tr("Week", "Semaine", "أسبوع")}
            </button>
            <button type="button" className={view === "month" ? "bg-emerald-800 px-3 py-1 text-white" : "px-3 py-1"} onClick={() => setView("month")}>
              {tr("Month", "Mois", "شهر")}
            </button>
            <button type="button" className={view === "corrections" ? "bg-emerald-800 px-3 py-1 text-white" : "px-3 py-1"} onClick={() => setView("corrections")}>
              {tr("Corrections", "Corrections", "تصحيحات")}
              {summary && summary.corrections.length > 0 ? ` (${summary.corrections.length})` : ""}
            </button>
          </div>
          <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => void downloadCsv()}>
            {tr("Export CSV", "Exporter CSV", "تصدير CSV")}
          </button>
          {view === "month" && (
            <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => window.print()}>
              {tr("Print / PDF", "Imprimer / PDF", "طباعة / PDF")}
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
        {view === "week" && summary && (
          <>
            <button type="button" className="rounded border px-2 py-1" onClick={() => setAnchor(addDays(mondayOf(summary.from), -7))}>
              ‹ {tr("Previous week", "Semaine précédente", "الأسبوع السابق")}
            </button>
            <span className="font-medium">
              {summary.from} → {summary.to}
            </span>
            <button type="button" className="rounded border px-2 py-1" onClick={() => setAnchor(addDays(mondayOf(summary.from), 7))}>
              {tr("Next week", "Semaine suivante", "الأسبوع التالي")} ›
            </button>
          </>
        )}
        {view === "month" && (
          <label>
            {tr("Period", "Période", "الفترة")}{" "}
            <input
              type="month"
              className="rounded border p-1"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setAnchor("");
              }}
            />
          </label>
        )}
        {view === "corrections" && (
          <span className="text-gray-500">
            {tr(
              "Open correction requests for the displayed period.",
              "Demandes de correction ouvertes sur la période affichée.",
              "طلبات التصحيح المفتوحة في الفترة المعروضة.",
            )}
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-red-700">
          {error}
        </p>
      )}
      {notice && <p className="rounded bg-emerald-50 p-2 text-emerald-900">{notice}</p>}

      {view === "month" && (
        <div className="hidden print:block">
          <p className="text-sm">
            {school === "otrojah" ? "Otrojah" : "Ahl Al-Quran"} · {monthLabel} · {tr("generated by the school system", "édité par le système de gestion", "صادر عن نظام الإدارة")}
          </p>
        </div>
      )}

      {view === "week" && summary && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="p-2 text-start">{tr("Teacher", "Enseignant", "المعلم")}</th>
                {summary.days.map((day, index) => (
                  <th key={day} className="p-2 text-center">
                    <span className="block text-[11px] uppercase text-gray-500">{weekdays[index]}</span>
                    {shortDay(day)}
                  </th>
                ))}
                <th className="p-2 text-center">{tr("Week", "Semaine", "الأسبوع")}</th>
              </tr>
            </thead>
            <tbody>
              {summary.teachers.map((row) => (
                <tr key={row.teacherId} className="border-t">
                  <td className="p-2">{row.teacherName}</td>
                  {row.days.map((cell) => (
                    <td key={`${row.teacherId}-${cell.date}`} className="p-2 text-center">
                      {cell.approvedMinutes > 0 ? (
                        <span className="font-medium">{formatHours(cell.approvedMinutes)}</span>
                      ) : (
                        <span className="text-gray-300">·</span>
                      )}
                      {cell.pendingMinutes > 0 && (
                        <span className="block text-[10px] text-amber-700">
                          {formatHours(cell.pendingMinutes)} {tr("pending", "attente", "معلق")}
                        </span>
                      )}
                      {cell.corrections > 0 && <span className="block text-[10px] text-red-700">! {cell.corrections}</span>}
                    </td>
                  ))}
                  <td className="p-2 text-center">
                    <strong>{row.approvedHours}</strong>
                    {row.pendingMinutes > 0 && (
                      <span className="block text-[10px] text-amber-700">
                        +{row.pendingHours} {tr("pending", "attente", "معلق")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {!summary.teachers.length && (
                <tr>
                  <td colSpan={summary.days.length + 2} className="p-4 text-center text-gray-500">
                    {tr("No teacher hours this week.", "Aucune heure déclarée cette semaine.", "لا ساعات معلنة هذا الأسبوع.")}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t bg-gray-50 font-semibold">
                <td className="p-2">{tr("Total", "Total", "المجموع")}</td>
                <td className="p-2 text-center" colSpan={summary.days.length}>
                  {summary.totals.approvedHours} h
                  {summary.totals.pendingMinutes > 0 && (
                    <span className="ms-2 text-xs font-normal text-amber-700">
                      +{formatHours(summary.totals.pendingMinutes)} h {tr("pending", "en attente", "معلق")}
                    </span>
                  )}
                </td>
                <td className="p-2 text-center">{summary.totals.approvedHours} h</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {view === "month" && summary && (
        <div className="space-y-3">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {[
                  tr("Teacher", "Enseignant", "المعلم"),
                  tr("Approved hours", "Heures approuvées", "الساعات المعتمدة"),
                  tr("Pending", "En attente", "معلقة"),
                  tr("Corrections", "Corrections", "تصحيحات"),
                  tr("Payroll", "Paie", "الراتب"),
                ].map((label) => (
                  <th key={label} className="p-2 text-start">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.teachers.map((row) => (
                <tr key={row.teacherId} className="border-t">
                  <td className="p-2">{row.teacherName}</td>
                  <td className="p-2">{row.approvedHours} h</td>
                  <td className="p-2">{row.pendingHours} h</td>
                  <td className="p-2">{row.corrections}</td>
                  <td className="p-2">
                    {summary.periods.map((periodKey) => {
                      const payroll = payrollFor.get(`${row.teacherId}:${periodKey}`);
                      if (!payroll) return <span key={periodKey} className="text-gray-400">—</span>;
                      return (
                        <span
                          key={periodKey}
                          className={payroll.status === "paid" ? "ms-1 rounded bg-emerald-100 px-1 text-emerald-900" : "ms-1 rounded bg-amber-100 px-1 text-amber-900"}
                        >
                          {payroll.status === "paid"
                            ? tr("paid", "payé", "مدفوع")
                            : tr("due", "à payer", "مستحق")}
                        </span>
                      );
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-gray-50 font-semibold">
                <td className="p-2">{tr("Total", "Total", "المجموع")}</td>
                <td className="p-2">{summary.totals.approvedHours} h</td>
                <td className="p-2">{formatHours(summary.totals.pendingMinutes)} h</td>
                <td className="p-2">{summary.totals.corrections}</td>
                <td className="p-2" />
              </tr>
            </tfoot>
          </table>
          <p className="text-xs text-gray-500">
            {tr(
              "A month whose payroll is marked as paid freezes its hours: corrections then require an explicit regularisation.",
              "Un mois dont la paie est marquée payée fige ses heures : les corrections exigent alors une régularisation explicite.",
              "الشهر الذي تُدفع رواتبه تُجمّد ساعاته: التصحيح بعد ذلك يتطلب تسوية صريحة.",
            )}
          </p>
        </div>
      )}

      {view === "corrections" && summary && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {[
                  tr("Teacher", "Enseignant", "المعلم"),
                  tr("Date", "Date", "التاريخ"),
                  tr("Declared", "Déclaré", "المعلن"),
                  tr("Reason", "Motif", "السبب"),
                  tr("Actions", "Actions", "الإجراءات"),
                ].map((label) => (
                  <th key={label} className="p-2 text-start">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.corrections.map((correction) => (
                <tr key={correction.id} className="border-t align-top">
                  <td className="p-2">{correction.teacherName}</td>
                  <td className="p-2">{correction.workDate}</td>
                  <td className="p-2">{formatHours(correction.durationMinutes)} h</td>
                  <td className="p-2 text-xs">{correction.correctionReason ?? "—"}</td>
                  <td className="space-x-2 p-2">
                    {admin ? (
                      <>
                        <button disabled={busy} className="rounded border px-2 py-1" onClick={() => void resolveCorrection(correction, "resolve-correction")}>
                          {tr("Apply correction", "Appliquer", "تطبيق")}
                        </button>
                        <button disabled={busy} className="rounded border px-2 py-1" onClick={() => void resolveCorrection(correction, "reject-correction")}>
                          {tr("Dismiss", "Rejeter", "رفض")}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-gray-500">
                        {tr("Waiting for management.", "En attente de la direction.", "في انتظار الإدارة.")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {!summary.corrections.length && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-gray-500">
                    {tr("No open correction request.", "Aucune demande de correction ouverte.", "لا طلبات تصحيح مفتوحة.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {!summary && <p className="text-sm text-gray-500">{tr("Loading…", "Chargement…", "جار التحميل…")}</p>}
    </section>
  );
}
