"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarCheck, Check, Download, FileCheck2, Paperclip, ShieldCheck, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Badge, Button, EmptyState, SectionHeading } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * V5-6.16 — Historique individuel des présences + justification d'absence.
 *
 * Trois choses que cet écran ne fait jamais :
 *  - il n'invente pas d'absence : un jour non saisi n'apparaît pas ;
 *  - il ne transforme pas un retard en absence (le retard est un badge à part,
 *    et le bouton « justifier » n'existe pas dessus) ;
 *  - il ne déclare pas une absence justifiée tout seul : quand la famille dépose
 *    une demande, l'écran affiche « en attente » et seul l'école décide.
 */

type HistoryEvent = {
  attendanceId: number;
  date: string;
  status: string;
  kind: "present" | "late" | "absence_justified" | "absence_not_justified";
  notes: string | null;
  justification: { status: string; createdAt: string; decidedAt: string | null; hasAttachment: boolean; reason: string | null } | null;
};

type History = {
  recorded: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  rate: number | null;
  pendingJustifications: number;
  months: { period: string; present: number; late: number; absent: number; excused: number; recorded: number; rate: number | null }[];
  events: HistoryEvent[];
};

type Justification = {
  id: number;
  attendanceId: number;
  reason: string;
  status: string;
  fileName: string | null;
  fileSize: number | null;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  submittedByRole: string;
};

const STATUS_TONE: Record<HistoryEvent["kind"], "green" | "gold" | "red" | "blue"> = {
  present: "green",
  late: "gold",
  absence_justified: "blue",
  absence_not_justified: "red",
};

export function StudentAttendancePanel({
  studentId,
  role,
  compact = false,
}: {
  studentId: number;
  role: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const [history, setHistory] = useState<History | null>(null);
  const [justifications, setJustifications] = useState<Justification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const canDecide = role === "admin" || role === "teacher";

  const load = useCallback(async () => {
    if (!studentId) return;
    const [historyResponse, listResponse] = await Promise.all([
      fetch(`/api/attendance/history?studentId=${studentId}`),
      fetch(`/api/attendance/justifications?studentId=${studentId}`),
    ]);
    const historyJson = await historyResponse.json();
    if (!historyResponse.ok) throw new Error(historyJson.error ?? "Erreur");
    const listJson = await listResponse.json();
    if (!listResponse.ok) throw new Error(listJson.error ?? "Erreur");
    return { history: historyJson.history as History, justifications: listJson.rows as Justification[] };
  }, [studentId]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = await load();
        if (!alive || !data) return;
        setHistory(data.history);
        setJustifications(data.justifications);
        setError(null);
      } catch (caught) {
        if (alive) setError(caught instanceof Error ? caught.message : "Erreur");
      }
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  const pendingByAttendance = useMemo(() => {
    const map = new Map<number, Justification>();
    for (const row of justifications) if (row.status === "pending") map.set(row.attendanceId, row);
    return map;
  }, [justifications]);

  async function refresh() {
    const data = await load();
    if (data) {
      setHistory(data.history);
      setJustifications(data.justifications);
    }
  }

  async function submit(event: HistoryEvent) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let payloadFile: { name: string; type: string; base64: string } | null = null;
      if (file) {
        const buffer = await file.arrayBuffer();
        let binary = "";
        const bytes = new Uint8Array(buffer);
        for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
        payloadFile = { name: file.name, type: file.type, base64: btoa(binary) };
      }
      const response = await fetch("/api/attendance/justifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studentId, date: event.date, reason, file: payloadFile }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Enregistrement impossible.");
      setNotice(t("Demande enregistrée. Le registre ne change qu'après décision de l'école."));
      setFormOpen(null);
      setReason("");
      setFile(null);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function decide(justification: Justification, decision: "accepted" | "rejected") {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/attendance/justifications/${justification.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Décision impossible.");
      setNotice(t(json.familyMessage ?? "Décision enregistrée."));
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  const summary = history
    ? [
        { label: t("Days recorded"), value: String(history.recorded) },
        { label: t("Present"), value: String(history.present) },
        { label: t("Late"), value: String(history.late) },
        { label: t("Justified absences"), value: String(history.excused) },
        { label: t("Unjustified absences"), value: String(history.absent) },
        { label: t("Attendance rate"), value: history.rate === null ? t("Not calculable") : `${history.rate}%` },
      ]
    : [];

  const visibleEvents = compact ? (history?.events ?? []).slice(0, 6) : (history?.events ?? []).slice(0, 40);

  return (
    <section className="card p-5 sm:p-6">
      <SectionHeading
        eyebrow={t("Attendance history")}
        title={t("Individual attendance history")}
        description={t("Only recorded days are counted: a day without a register entry is never treated as an absence.")}
        action={
          <a className="btn btn-ghost inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em]" href={`/api/attendance/history?studentId=${studentId}&format=csv`}>
            <Download size={13} />
            {t("Export CSV")}
          </a>
        }
      />

      {error && <p className="mb-4 flex items-start gap-2 rounded-xl border border-[#f0d5ce] bg-[#fdf1ee] px-3.5 py-3 text-[11px] leading-5 text-[#a74c3e]"><AlertCircle size={14} className="mt-0.5 shrink-0" />{error}</p>}
      {notice && <p className="mb-4 flex items-start gap-2 rounded-xl border border-[#d6e2d4] bg-[#f0f5ec] px-3.5 py-3 text-[11px] leading-5 text-forest-800"><Check size={14} className="mt-0.5 shrink-0" />{notice}</p>}

      {!history ? (
        <p className="text-[11px] text-[#879189]">{t("Loading…")}</p>
      ) : !history.recorded ? (
        <EmptyState icon={CalendarCheck} title={t("No attendance recorded yet")} description={t("The register has no entry for this student. Nothing is counted as an absence.")} />
      ) : (
        <>
          <div className="mb-5 grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {summary.map((item) => (
              <div key={item.label} className="rounded-xl border border-[#e6eae1] bg-[#fafbf7] px-3 py-2.5">
                <p className="text-[9px] uppercase tracking-[0.12em] text-[#9aa29b]">{item.label}</p>
                <p className="mt-1 font-display text-lg text-forest-950">{item.value}</p>
              </div>
            ))}
          </div>

          {history.pendingJustifications > 0 && (
            <p className="mb-4 flex items-center gap-2 rounded-xl bg-[#f8efd9] px-3.5 py-2.5 text-[11px] font-semibold text-[#94671e]">
              <ShieldCheck size={14} />
              {history.pendingJustifications === 1
                ? t("1 justification awaiting the school's decision")
                : `${history.pendingJustifications} ${t("justifications awaiting the school's decision")}`}
            </p>
          )}

          <ul className="space-y-2">
            {visibleEvents.map((event) => {
              const pending = pendingByAttendance.get(event.attendanceId) ?? null;
              const canAsk = event.kind === "absence_not_justified" && !pending && !event.justification;
              return (
                <li key={event.attendanceId} className="rounded-xl border border-[#e6eae1] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-forest-950">{event.date}</span>
                    <Badge tone={STATUS_TONE[event.kind]}>{t(event.kind === "present" ? "Present" : event.kind === "late" ? "Late" : event.kind === "absence_justified" ? "Justified absence" : "Unjustified absence")}</Badge>
                    {pending && <Badge tone="gold">{t("Awaiting decision")}</Badge>}
                    {event.justification?.hasAttachment && (
                      <a className="inline-flex items-center gap-1 text-[10px] font-semibold text-forest-700 underline" href={`/api/attendance/justifications/${justifications.find((row) => row.attendanceId === event.attendanceId)?.id ?? 0}/file`}>
                        <Paperclip size={11} />
                        {t("Attachment")}
                      </a>
                    )}
                    <span className="ms-auto flex items-center gap-1.5">
                      {canAsk && (
                        <Button size="sm" variant="secondary" onClick={() => { setFormOpen(formOpen === event.date ? null : event.date); setReason(""); setFile(null); }}>
                          <FileCheck2 size={12} />
                          {t("Justify")}
                        </Button>
                      )}
                      {pending && canDecide && (
                        <>
                          <Button size="sm" onClick={() => void decide(pending, "accepted")} disabled={busy}>
                            <Check size={12} />
                            {t("Accept")}
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => void decide(pending, "rejected")} disabled={busy}>
                            <X size={12} />
                            {t("Reject")}
                          </Button>
                        </>
                      )}
                    </span>
                  </div>
                  {event.justification?.reason && <p className="mt-2 text-[10.5px] leading-5 text-[#637268]">{event.justification.reason}</p>}
                  {event.notes && <p className="mt-1 text-[10px] text-[#8b958d]">{event.notes}</p>}
                  {pending && !canDecide && <p className="mt-2 text-[10px] text-[#94671e]">{t("The school reviews this justification; the absence stays unchanged until then.")}</p>}
                  {formOpen === event.date && (
                    <div className="mt-3 space-y-2 rounded-xl bg-[#fafbf7] p-3">
                      <textarea className="input min-h-[72px]" placeholder={t("Reason (medical, travel, family…)")} value={reason} onChange={(changeEvent) => setReason(changeEvent.target.value)} />
                      <div className="flex flex-wrap items-center gap-2">
                        <input className="text-[11px]" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(changeEvent) => setFile(changeEvent.target.files?.[0] ?? null)} />
                        <span className="text-[10px] text-[#8b958d]">{t("Optional attachment: PDF, JPEG, PNG, WEBP · 2 MB maximum")}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button size="sm" loading={busy} onClick={() => void submit(event)} disabled={reason.trim().length < 10}>{t("Send for review")}</Button>
                        <Button size="sm" variant="ghost" onClick={() => setFormOpen(null)}>{t("Cancel")}</Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {!compact && history.months.length > 0 && (
            <div className="mt-5 scroll-thin overflow-x-auto">
              <table className="w-full min-w-[560px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[#e4e8e0] text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">
                    <th className="pb-2 pe-3 text-start">{t("Month")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Recorded")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Present")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Late")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Justified absences")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Unjustified absences")}</th>
                    <th className="pb-2 text-start">{t("Attendance rate")}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.months.map((month) => (
                    <tr key={month.period} className="border-b border-[#eef1eb] last:border-0">
                      <td className="py-2 pe-3 font-semibold">{month.period}</td>
                      <td className={cn("py-2 pe-3")}>{month.recorded}</td>
                      <td className="py-2 pe-3">{month.present}</td>
                      <td className="py-2 pe-3">{month.late}</td>
                      <td className="py-2 pe-3">{month.excused}</td>
                      <td className="py-2 pe-3">{month.absent}</td>
                      <td className="py-2">{month.rate === null ? t("Not calculable") : `${month.rate}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
