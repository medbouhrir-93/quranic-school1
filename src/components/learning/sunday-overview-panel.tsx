"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, FileEdit, Send, Users } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Badge, Button, EmptyState, Progress, SectionHeading } from "@/components/ui";
import { cn } from "@/lib/utils";
import { DAY_SHORT_FR, classWeekSummary, humanDate, shiftWeekStart, weekDates, weekStartOf } from "@/lib/hifz-week";

/**
 * V5-6.23 — La vue du dimanche soir.
 *
 * Le soir du dimanche, un enseignant ne rédige pas : il **regarde**. Il veut une
 * seule chose, en dix secondes : qui, dans sa classe, a une semaine prête, qui
 * n'a rien, et ce qui traîne encore en brouillon — donc invisible pour les
 * familles.
 *
 * Cet écran ne décide rien et n'écrit rien : il lit `GET /api/hifz-week?classId=…`
 * (la même route que la fiche élève) et renvoie vers elle. Le geste de
 * préparation, lui, reste sur la fiche de l'élève.
 *
 * Repères de l'école : la semaine va du **vendredi au jeudi** et il n'y a pas de
 * jour de repos fixe. L'écran affiche donc la semaine en cours par défaut, avec
 * la possibilité de regarder la suivante — c'est celle qu'on prépare.
 */

type Row = {
  studentId: number;
  name: string;
  level: string;
  planId: number | null;
  status: "draft" | "published" | "closed" | null;
  statusLabel: string;
  progress: { total: number; done: number; missed: number; scheduled: number; ratio: number; label: string };
  pending: number;
};

type Payload = { weekStart: string; dates: string[]; rows: Row[] };

/** L'ancre de la semaine en cours : le vendredi le plus récent. */
function thisWeekStart(): string {
  return weekStartOf(new Date().toISOString().slice(0, 10));
}

export function SundayOverviewPanel({
  classes,
  onOpenStudent,
}: {
  classes: { id: number; name: string }[];
  onOpenStudent?: (studentId: number) => void;
}) {
  const { t } = useI18n();
  const [classId, setClassId] = useState<number | null>(classes[0]?.id ?? null);
  const [weekStart, setWeekStart] = useState(thisWeekStart());
  const [payload, setPayload] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Lecture seule : rien n'est écrit, aucune décision n'est prise ici. */
  const load = useCallback(async (): Promise<Payload | null> => {
    if (!classId) return null;
    const response = await fetch(`/api/hifz-week?classId=${classId}&weekStart=${weekStart}`);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error ?? "Erreur");
    return json as Payload;
  }, [classId, weekStart]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setBusy(true);
      try {
        const data = await load();
        if (!alive) return;
        setPayload(data);
        setError(null);
      } catch (caught) {
        if (!alive) return;
        setPayload(null);
        setError(caught instanceof Error ? caught.message : t("Unable to read the class week."));
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [load, t]);

  const summary = useMemo(() => classWeekSummary(payload?.rows ?? []), [payload]);

  const isCurrentWeek = weekStart === thisWeekStart();

  return (
    <section className="rounded-[22px] border border-[#e0e6dc] bg-white p-5 sm:p-6">
      <SectionHeading eyebrow={t("Sunday evening")} title={t("Where each learner stands")} />

      <p className="mt-1 max-w-2xl text-[11px] leading-5 text-[#7d887f]">
        {t("Pick a class, then read the week: who has a plan, who has nothing yet, and what is still a draft — therefore invisible to families.")}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[11px] font-semibold text-[#637268]">
          {t("Class")}
          <select
            className="input h-9 py-0 text-[11px]"
            value={classId ?? ""}
            onChange={(event) => setClassId(event.target.value ? Number(event.target.value) : null)}
          >
            {classes.length === 0 && <option value="">{t("No class created")}</option>}
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1 rounded-full border border-[#e4e8e0] bg-[#fbfcf9] px-1 py-0.5">
          <button className="grid h-7 w-7 place-items-center rounded-full text-[#637268] hover:bg-white" onClick={() => setWeekStart(shiftWeekStart(weekStart, -1))} aria-label={t("Previous week")}>
            <ChevronLeft size={14} />
          </button>
          <span className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[#3c4a41]">
            <CalendarDays size={13} className="text-[#a17c37]" />
            {t("Week from Friday")} {humanDate(weekStart)} {t("to Thursday")} {humanDate(weekDates(weekStart)[6])}
          </span>
          <button className="grid h-7 w-7 place-items-center rounded-full text-[#637268] hover:bg-white" onClick={() => setWeekStart(shiftWeekStart(weekStart, 1))} aria-label={t("Next week")}>
            <ChevronRight size={14} />
          </button>
        </div>

        {!isCurrentWeek && (
          <Button size="sm" variant="ghost" onClick={() => setWeekStart(thisWeekStart())}>
            {t("This week")}
          </Button>
        )}
        <span className="text-[10px] text-[#9aa39b]">
          {DAY_SHORT_FR[0]} → {DAY_SHORT_FR[6]}
        </span>
      </div>

      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-[#fdf1ee] px-3 py-2 text-[11px] font-semibold text-[#a74c3e]">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      {!classes.length && (
        <div className="mt-4">
          <EmptyState icon={Users} title={t("No class yet")} description={t("Create a class and enrol learners: their weekly plan will appear here.")} />
        </div>
      )}

      {classes.length > 0 && (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-4">
            <Tile icon={Users} tone="neutral" label={t("Learners")} value={String(summary.learners)} hint={t("in this class")} />
            <Tile icon={CircleAlert} tone={summary.none ? "red" : "green"} label={t("Nothing prepared")} value={String(summary.none)} hint={t("no plan for this week")} />
            <Tile icon={FileEdit} tone={summary.drafts ? "gold" : "green"} label={t("Still drafts")} value={String(summary.drafts)} hint={t("invisible to families")} />
            <Tile icon={Send} tone={summary.published ? "green" : "neutral"} label={t("Published")} value={String(summary.published)} hint={t("readable by families")} />
          </div>

          <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold text-[#7d887f]">
            <span className="rounded-full bg-[#f2f5ee] px-2.5 py-1">
              {summary.sessions} {t("sessions planned this week")}
            </span>
            <span className="rounded-full bg-[#f6eddc] px-2.5 py-1 text-[#8c6423]">
              {summary.toDo} {t("still to do")}
            </span>
            {summary.late > 0 && (
              <span className="rounded-full bg-[#fdf1ee] px-2.5 py-1 text-[#a74c3e]">
                {summary.late} {t("session(s) to catch up")}
              </span>
            )}
          </div>

          <div className="scroll-thin mt-4 max-h-[420px] overflow-auto">
            {busy && !payload ? (
              <p className="py-6 text-center text-[11px] text-[#8b958d]">{t("Reading the week…")}</p>
            ) : payload && payload.rows.length === 0 ? (
              <EmptyState icon={ClipboardList} title={t("No learner in this class")} description={t("Enrol learners in the class, then come back to prepare their week.")} />
            ) : (
              <table className="w-full min-w-[680px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[#e4e8e0] text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">
                    <th className="pb-2 pe-3 text-start">{t("Learner")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Week")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Progress")}</th>
                    <th className="pb-2 pe-3 text-start">{t("To catch up")}</th>
                    <th className="pb-2 text-end">{""}</th>
                  </tr>
                </thead>
                <tbody>
                  {payload?.rows.map((row) => (
                    <tr key={row.studentId} className="border-b border-[#f0f2ed] last:border-0">
                      <td className="py-2 pe-3">
                        <p className="font-semibold text-[#2f3a33]">{row.name}</p>
                        <p className="text-[10px] text-[#939c94]">{row.level}</p>
                      </td>
                      <td className="py-2 pe-3">
                        <Badge tone={row.status === "published" ? "green" : row.status === "draft" ? "gold" : row.status === "closed" ? "neutral" : "red"}>
                          {row.planId ? row.statusLabel : t("Nothing prepared")}
                        </Badge>
                      </td>
                      <td className="py-2 pe-3">
                        <div className="flex items-center gap-2">
                          <Progress value={row.progress.ratio} className="h-1.5 w-24" />
                          <span className="text-[10px] text-[#7d887f]">
                            {row.progress.done}/{row.progress.total}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 pe-3">
                        {row.pending > 0 ? (
                          <span className="rounded-full bg-[#fdf1ee] px-2 py-0.5 text-[10px] font-semibold text-[#a74c3e]">{row.pending}</span>
                        ) : (
                          <span className="text-[10px] text-[#c3cac4]">—</span>
                        )}
                      </td>
                      <td className="py-2 text-end">
                        <Button size="sm" variant="ghost" onClick={() => onOpenStudent?.(row.studentId)}>
                          {row.planId ? t("Open the week") : t("Prepare the week")}
                          <ChevronRight size={12} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {summary.none > 0 && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#f6eddc] px-3 py-2 text-[11px] leading-5 text-[#8c6423]">
              <CircleAlert size={14} className="mt-0.5 shrink-0" />
              {summary.none === 1
                ? t("One learner has nothing prepared: open the week to accept the proposal in one click.")
                : t("Some learners have nothing prepared: open each week to accept the proposal in one click.")}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  hint: string;
  tone: "neutral" | "green" | "gold" | "red";
}) {
  const tones = {
    neutral: "bg-[#f2f5ee] text-[#4a5a50]",
    green: "bg-[#e7f0e4] text-forest-800",
    gold: "bg-[#f6eddc] text-[#8c6423]",
    red: "bg-[#fdf1ee] text-[#a74c3e]",
  } as const;
  return (
    <div className={cn("rounded-2xl px-3 py-2.5", tones[tone])}>
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.1em] opacity-80">
        <Icon size={12} /> {label}
      </p>
      <p className="mt-1 font-display text-[22px] leading-none">{value}</p>
      <p className="mt-1 text-[9px] opacity-70">{hint}</p>
    </div>
  );
}
