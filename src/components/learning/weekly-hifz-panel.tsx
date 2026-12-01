"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Lock, Send, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Badge, Button, EmptyState, Progress, SectionHeading } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * V5-6.20 — Plan hebdomadaire Hifz / Muraja'a.
 *
 * Un seul écran, deux publics :
 *  - l'équipe pédagogique prépare la semaine (proposition, ajustement, publication,
 *    marquage des séances) ;
 *  - la famille lit la semaine **publiée** — et rien d'autre : tant qu'un plan est
 *    en brouillon, la route ne renvoie même pas son existence.
 *
 * La semaine va du vendredi au jeudi ; l'école n'a pas de jour de repos fixe, donc
 * les jours qui dépassent la cadence de l'élève sont écrits « pas de séance »
 * plutôt que laissés vides.
 */

type Session = {
  id: number;
  dayIndex: number;
  dayLabel: string;
  kind: "hifz" | "murajaa" | "rest";
  surahNumber: number | null;
  fromAyah: number | null;
  toAyah: number | null;
  targetAyahs: number;
  label: string | null;
  status: "scheduled" | "done" | "missed";
  note: string | null;
};

type Plan = {
  id: number;
  status: "draft" | "published" | "closed";
  statusLabel: string;
  newAyahTarget: number;
  revisionAyahTarget: number;
  focus: string | null;
  note: string | null;
};

type DraftRow = { dayIndex: number; kind: "hifz" | "murajaa"; targetAyahs: number; enabled: boolean };

type Payload = {
  weekStart: string;
  dates: string[];
  student: { id: number; name: string; level: string };
  plan: Plan | null;
  sessions: Session[];
  progress: { total: number; done: number; missed: number; scheduled: number; ratio: number; label: string };
  pending: number;
  proposal: { sessions: Omit<Session, "id" | "dayLabel" | "note">[]; newAyahTarget: number; revisionAyahTarget: number; focus: string; summary: string } | null;
  visible: boolean;
  message?: string;
};

// L'école ouvre le vendredi : la semaine affichée va du vendredi au jeudi.
const DAY_SHORT = ["Ven", "Sam", "Dim", "Lun", "Mar", "Mer", "Jeu"];
const DAY_LONG = ["Vendredi", "Samedi", "Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi"];

function shiftWeek(weekStart: string, weeks: number): string {
  const date = new Date(`${weekStart}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

function thisWeekStart(): string {
  const date = new Date();
  date.setUTCHours(12, 0, 0, 0);
  const delta = (date.getUTCDay() - 5 + 7) % 7;
  date.setUTCDate(date.getUTCDate() - delta);
  return date.toISOString().slice(0, 10);
}

export function WeeklyHifzPanel({ studentId, canEdit }: { studentId: number; canEdit: boolean }) {
  const { t } = useI18n();
  const [weekStart, setWeekStart] = useState(thisWeekStart());
  const [payload, setPayload] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftRow[]>([]);

  const load = useCallback(async () => {
    const response = await fetch(`/api/hifz-week?studentId=${studentId}&weekStart=${weekStart}`);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error ?? "Erreur");
    return json as Payload;
  }, [studentId, weekStart]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = await load();
        if (!alive) return;
        setPayload(data);
        setError(null);
        // Un brouillon s'édite ; une semaine publiée ou clôturée ne se réécrit plus.
        if (data.plan && data.plan.status === "draft") {
          const rows: DraftRow[] = [];
          for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
            const hifz = data.sessions.find((session) => session.dayIndex === dayIndex && session.kind === "hifz");
            const murajaa = data.sessions.find((session) => session.dayIndex === dayIndex && session.kind === "murajaa");
            rows.push({ dayIndex, kind: "hifz", targetAyahs: hifz?.targetAyahs ?? 0, enabled: Boolean(hifz) });
            rows.push({ dayIndex, kind: "murajaa", targetAyahs: murajaa?.targetAyahs ?? 0, enabled: Boolean(murajaa) });
          }
          setDraft(rows);
        } else {
          setDraft([]);
        }
      } catch (caught) {
        if (alive) setError(caught instanceof Error ? caught.message : "Erreur");
      }
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/hifz-week", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, studentId, weekStart }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Action impossible.");
      setNotice(t(json.message ?? "Enregistré."));
      setPayload(await load());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  function buildSessionsFromProposal() {
    if (!payload?.proposal) return;
    setDraft(
      payload.proposal.sessions.flatMap((session) =>
        session.kind === "rest"
          ? []
          : [{ dayIndex: session.dayIndex, kind: session.kind as "hifz" | "murajaa", targetAyahs: session.targetAyahs, enabled: true }],
      ),
    );
  }

  async function saveDraft() {
    const sessions = draft
      .filter((row) => row.enabled && row.targetAyahs > 0)
      .map((row) => ({
        dayIndex: row.dayIndex,
        kind: row.kind,
        targetAyahs: row.targetAyahs,
        label:
          row.kind === "hifz"
            ? "Nouvelle mémorisation"
            : `Muraja'a · ${
                [row.dayIndex - 1, row.dayIndex - 3, row.dayIndex - 7]
                  .filter((position) => position < row.dayIndex)
                  .map((position) => (position >= 0 ? DAY_SHORT[position] : "semaine précédente"))
                  .join(" · ") || "première séance"
              }`,
      }));
    if (!sessions.length) {
      setError(t("A week with no session cannot be saved: tick at least one day."));
      return;
    }
    await post({ action: "save", sessions });
  }

  const sessionsByDay = useMemo(() => {
    const map = new Map<number, Session[]>();
    for (const session of payload?.sessions ?? []) {
      map.set(session.dayIndex, [...(map.get(session.dayIndex) ?? []), session]);
    }
    return map;
  }, [payload]);

  if (!payload) {
    return (
      <section className="card p-5">
        <p className="text-[11px] text-[#8b958d]">{t("Loading the week…")}</p>
      </section>
    );
  }

  // Famille, semaine non publiée : la route ne renvoie rien à afficher.
  if (!payload.visible) {
    return (
      <EmptyState
        icon={Lock}
        title={t("This week has not been published yet")}
        description={payload.message ?? t("The teacher prepares the week, then publishes it. You will see it here.")}
      />
    );
  }

  const editable = canEdit && (!payload.plan || payload.plan.status === "draft");

  return (
    <section className="card p-5 sm:p-6">
      <SectionHeading
        eyebrow={t("Weekly plan")}
        title={t("Hifz and Muraja'a week")}
        description={t("Friday to Thursday. No fixed day off: the days beyond the student's pace are written as \"no session\", never left blank.")}
        action={
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setWeekStart(shiftWeek(weekStart, -1))} aria-label={t("Previous week")}>
              <ChevronLeft size={14} />
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setWeekStart(thisWeekStart())}>
              <CalendarDays size={13} />
              {t("This week")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setWeekStart(shiftWeek(weekStart, 1))} aria-label={t("Next week")}>
              <ChevronRight size={14} />
            </Button>
          </div>
        }
      />

      {error && (
        <p className="mb-3 flex items-start gap-2 rounded-xl border border-[#f0d5ce] bg-[#fdf1ee] px-3.5 py-3 text-[11px] leading-5 text-[#a74c3e]">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      {notice && (
        <p className="mb-3 flex items-start gap-2 rounded-xl border border-[#d6e2d4] bg-[#f0f5ec] px-3.5 py-3 text-[11px] leading-5 text-forest-800">
          <Check size={14} className="mt-0.5 shrink-0" />
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <Badge tone="neutral">
          {payload.dates[0]} → {payload.dates[6]}
        </Badge>
        {payload.plan ? (
          <Badge tone={payload.plan.status === "published" ? "green" : payload.plan.status === "closed" ? "neutral" : "gold"}>{payload.plan.statusLabel}</Badge>
        ) : (
          <Badge tone="gold">{t("Nothing prepared yet")}</Badge>
        )}
        {payload.plan?.focus && <span className="text-[#637268]">{payload.plan.focus}</span>}
      </div>

      {payload.plan && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Progress value={payload.progress.ratio} className="h-2 max-w-xs flex-1" />
          <span className="text-[11px] font-semibold text-[#637268]">{payload.progress.label}</span>
        </div>
      )}

      {/* Proposition : ce que l'application suggère, jamais ce qu'elle impose. */}
      {payload.proposal && (
        <div className="mt-4 rounded-2xl border border-[#e6eae1] bg-[#fafbf7] p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8c6423]">{t("Suggested week")}</p>
          <p className="mt-1 text-[11px] leading-5 text-[#637268]">{payload.proposal.summary}</p>
          <p className="mt-1 text-[10px] text-[#8b958d]">{payload.proposal.focus}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={buildSessionsFromProposal}>
              {t("Use this suggestion")}
            </Button>
            <Button size="sm" loading={busy} onClick={() => void saveDraft()} disabled={!draft.length}>
              {t("Save this draft")}
            </Button>
          </div>
        </div>
      )}

      {/* Éditeur du brouillon : une ligne par jour, deux cases par jour. */}
      {editable && draft.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] text-[11px]">
            <thead>
              <tr className="border-b border-[#e4e8e0] text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">
                <th className="pb-2 pe-3 text-start">{t("Day")}</th>
                <th className="pb-2 pe-3 text-start">{t("Hifz (ayahs)")}</th>
                <th className="pb-2 pe-3 text-start">{t("Muraja'a (ayahs)")}</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 7 }, (_, dayIndex) => {
                const hifz = draft.find((row) => row.dayIndex === dayIndex && row.kind === "hifz");
                const murajaa = draft.find((row) => row.dayIndex === dayIndex && row.kind === "murajaa");
                return (
                  <tr key={dayIndex} className="border-b border-[#eef1eb] last:border-0">
                    <td className="py-1.5 pe-3 font-semibold text-forest-950">{t(DAY_LONG[dayIndex])}</td>
                    <td className="py-1.5 pe-3">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={hifz?.enabled ?? false}
                          onChange={(event) =>
                            setDraft((rows) =>
                              rows.map((row) =>
                                row.dayIndex === dayIndex && row.kind === "hifz"
                                  ? { ...row, enabled: event.target.checked, targetAyahs: row.targetAyahs || 5 }
                                  : row,
                              ),
                            )
                          }
                        />
                        <input
                          type="number"
                          min={1}
                          max={40}
                          value={hifz?.targetAyahs ?? 0}
                          disabled={!hifz?.enabled}
                          onChange={(event) =>
                            setDraft((rows) =>
                              rows.map((row) => (row.dayIndex === dayIndex && row.kind === "hifz" ? { ...row, targetAyahs: Number(event.target.value) } : row)),
                            )
                          }
                          className="input w-20 py-1"
                        />
                      </span>
                    </td>
                    <td className="py-1.5 pe-3">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={murajaa?.enabled ?? false}
                          onChange={(event) =>
                            setDraft((rows) =>
                              rows.map((row) =>
                                row.dayIndex === dayIndex && row.kind === "murajaa"
                                  ? { ...row, enabled: event.target.checked, targetAyahs: row.targetAyahs || 10 }
                                  : row,
                              ),
                            )
                          }
                        />
                        <input
                          type="number"
                          min={0}
                          max={400}
                          value={murajaa?.targetAyahs ?? 0}
                          disabled={!murajaa?.enabled}
                          onChange={(event) =>
                            setDraft((rows) =>
                              rows.map((row) => (row.dayIndex === dayIndex && row.kind === "murajaa" ? { ...row, targetAyahs: Number(event.target.value) } : row)),
                            )
                          }
                          className="input w-20 py-1"
                        />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" loading={busy} onClick={() => void saveDraft()}>
              {t("Save the draft")}
            </Button>
            {payload.plan?.status === "draft" && (
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void post({ action: "publish" })}>
                <Send size={13} />
                {t("Publish to the family")}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Lecture de la semaine (publiée, clôturée, ou brouillon pour l'équipe). */}
      {payload.sessions.length > 0 && (
        <div className="mt-4 space-y-2">
          {Array.from({ length: 7 }, (_, dayIndex) => {
            const rows = sessionsByDay.get(dayIndex) ?? [];
            const rest = rows.some((row) => row.kind === "rest");
            return (
              <div key={dayIndex} className={cn("rounded-xl border p-3", rest ? "border-[#eceee8] bg-[#fafbf7]" : "border-[#e4e8e0]")}>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#939c94]">
                  {t(DAY_LONG[dayIndex])} · {payload.dates[dayIndex]}
                </p>
                {rest ? (
                  <p className="mt-1 text-[11px] text-[#9aa29b]">{t("No session")}</p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {rows.map((session) => (
                      <div key={session.id} className="flex flex-wrap items-center gap-2 text-[11px]">
                        <Badge tone={session.kind === "hifz" ? "green" : "gold"}>{session.kind === "hifz" ? t("Hifz") : t("Muraja'a")}</Badge>
                        <span className="text-[#3d4a42]">{session.label ?? "—"}</span>
                        <span className="text-[#8b958d]">
                          {session.targetAyahs} {t("ayahs")}
                          {session.surahNumber ? ` · ${t("surah")} ${session.surahNumber}${session.fromAyah ? `: ${session.fromAyah}–${session.toAyah}` : ""}` : ""}
                        </span>
                        <span className="ms-auto flex items-center gap-1.5">
                          {session.status === "done" && <Badge tone="green">{t("Done")}</Badge>}
                          {session.status === "missed" && <Badge tone="red">{t("Missed")}</Badge>}
                          {session.status === "scheduled" && <Badge tone="neutral">{t("Planned")}</Badge>}
                          {canEdit && session.status !== "done" && (
                            <Button size="sm" variant="ghost" loading={busy} onClick={() => void post({ action: "complete-session", sessionId: session.id, status: "done" })}>
                              <Check size={12} />
                              {t("Done")}
                            </Button>
                          )}
                          {canEdit && session.status !== "missed" && (
                            <Button size="sm" variant="ghost" loading={busy} onClick={() => void post({ action: "complete-session", sessionId: session.id, status: "missed" })}>
                              <X size={12} />
                              {t("Missed")}
                            </Button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canEdit && payload.plan && payload.plan.status !== "closed" && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#edf0e9] pt-4">
          <Button size="sm" variant="secondary" loading={busy} onClick={() => void post({ action: "close" })}>
            <Clock3 size={13} />
            {t("Close the week")}
          </Button>
          <p className="text-[10px] leading-4 text-[#8b958d]">
            {t("Closing keeps the week readable forever. It is closed at the end of the week, once every session is marked done or missed.")}
          </p>
        </div>
      )}
    </section>
  );
}
