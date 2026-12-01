"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarRange, Download, GraduationCap, TriangleAlert } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Avatar, Badge, EmptyState, Progress, SectionHeading } from "@/components/ui";

/**
 * V5-6.29 — Le rapport mensuel consolidé, à l'écran.
 *
 * La direction tenait trois onglets pour répondre à une seule question : « ce
 * mois-ci, quelles classes vont bien, et quels élèves faut-il voir ? ». Cet écran
 * pose la question une fois et affiche la réponse, avec l'export CSV à côté.
 *
 * Il n'invente aucun chiffre : la route assemble les mêmes données que le
 * registre de présence et les évaluations, et les règles sont celles des autres
 * écrans (retard = présence, absence justifiée = absence, jour non saisi = rien).
 */

type AttentionCode = "low_attendance" | "unjustified_absences" | "no_evaluation" | "low_scores";

type StudentLine = {
  studentId: number;
  studentName: string;
  classId: number | null;
  className: string;
  attendance: { present: number; late: number; absent: number; excused: number; recorded: number; rate: number | null };
  evaluations: { count: number; graded: number; averageScore: number | null; averageTajweed: number | null; averageFluency: number | null; lastDate: string | null };
  revisionsCompleted: number;
  attention: AttentionCode[];
};

type ClassLine = {
  classId: number | null;
  className: string;
  students: number;
  attendanceRate: number | null;
  unjustifiedAbsences: number;
  evaluated: number;
  coverage: number | null;
  averageScore: number | null;
  attention: number;
};

type Payload = {
  period: string;
  from: string;
  to: string;
  classes: ClassLine[];
  students: StudentLine[];
  totals: {
    students: number;
    attendanceRate: number | null;
    unjustifiedAbsences: number;
    evaluationCoverage: number | null;
    averageScore: number | null;
    attention: number;
  };
};

const ATTENTION: Record<AttentionCode, { fr: string; en: string; ar: string }> = {
  low_attendance: { fr: "Présence faible", en: "Low attendance", ar: "حضور ضعيف" },
  unjustified_absences: { fr: "Absences répétées", en: "Repeated absences", ar: "غياب متكرر" },
  no_evaluation: { fr: "Sans évaluation", en: "Not evaluated", ar: "بدون تقييم" },
  low_scores: { fr: "Moyenne basse", en: "Low average", ar: "معدل منخفض" },
};

function currentPeriod(): string {
  return new Date().toISOString().slice(0, 7);
}

function periodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  const names = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  return `${names[(month ?? 1) - 1] ?? ""} ${year}`;
}

export function MonthlyReportPanel({ classes, locale }: { classes: { id: number; name: string }[]; locale: string }) {
  const { t } = useI18n();
  const [period, setPeriod] = useState(currentPeriod());
  const [classId, setClassId] = useState<number | "all">("all");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<Payload> => {
    const query = new URLSearchParams({ period });
    if (classId !== "all") query.set("classId", String(classId));
    const response = await fetch(`/api/reports/monthly?${query.toString()}`);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error ?? "Erreur");
    return json as Payload;
  }, [period, classId]);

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
        setError(caught instanceof Error ? caught.message : t("Unable to build the monthly report."));
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [load, t]);

  // Les élèves à voir d'abord, puis les plus absents : c'est l'ordre d'une réunion.
  const toWatch = useMemo(() => {
    const rows = payload?.students ?? [];
    return [...rows]
      .filter((row) => row.attention.length > 0)
      .sort(
        (a, b) =>
          b.attention.length - a.attention.length ||
          b.attendance.absent - a.attendance.absent ||
          a.studentName.localeCompare(b.studentName, "fr"),
      );
  }, [payload]);

  const healthy = (payload?.students ?? []).filter((row) => row.attention.length === 0);
  const attentionLabel = (code: AttentionCode) => {
    const entry = ATTENTION[code];
    return locale === "ar" ? entry.ar : locale === "fr" ? entry.fr : entry.en;
  };

  return (
    <section className="card p-5 sm:p-6">
      <SectionHeading
        eyebrow={t("Monthly report")}
        title={t("What the month says, in one page")}
        description={t("Attendance, evaluations and revisions side by side — the same figures as their own screens, assembled rather than recomputed.")}
        action={
          <a
            className="btn btn-ghost inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em]"
            href={`/api/reports/monthly?period=${period}${classId === "all" ? "" : `&classId=${classId}`}&format=csv`}
          >
            <Download size={13} /> {t("Export month (CSV)")}
          </a>
        }
      />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[11px] font-semibold text-[#637268]">
          <CalendarRange size={13} className="text-[#a17c37]" />
          {t("Month")}
          <input
            className="input h-9 py-0 text-[11px]"
            type="month"
            value={period}
            onChange={(event) => setPeriod(event.target.value || currentPeriod())}
          />
        </label>
        <select
          className="input h-9 py-0 text-[11px]"
          value={classId}
          onChange={(event) => setClassId(event.target.value === "all" ? "all" : Number(event.target.value))}
        >
          <option value="all">{t("All my classes")}</option>
          {classes.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
        {busy && <span className="text-[10px] text-[#8b958d]">{t("Building the report…")}</span>}
      </div>

      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-[#fdf1ee] px-3 py-2 text-[11px] font-semibold text-[#a74c3e]">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      {payload && (
        <>
          <p className="mt-3 text-[10px] text-[#8b958d]">
            {periodLabel(payload.period)} · {t("from")} {payload.from} {t("to")} {payload.to} · {payload.totals.students}{" "}
            {t("learners")}
          </p>

          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <Tile label={t("Attendance rate")} value={payload.totals.attendanceRate === null ? "—" : `${payload.totals.attendanceRate} %`} tone="green" />
            <Tile label={t("Evaluated")} value={payload.totals.evaluationCoverage === null ? "—" : `${payload.totals.evaluationCoverage} %`} tone="neutral" />
            <Tile
              label={t("Average score")}
              value={payload.totals.averageScore === null ? "—" : `${payload.totals.averageScore} %`}
              tone="gold"
            />
            <Tile
              label={t("Learners to review")}
              value={String(payload.totals.attention)}
              tone={payload.totals.attention ? "red" : "neutral"}
            />
          </div>

          {payload.classes.length > 1 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[#e4e8e0] text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">
                    <th className="pb-2 pe-3 text-start">{t("Class")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Learners")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Attendance rate")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Evaluated")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Average score")}</th>
                    <th className="pb-2 text-start">{t("Learners to review")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.classes.map((entry) => (
                    <tr key={`${entry.classId ?? "none"}-${entry.className}`} className="border-b border-[#f0f2ed] last:border-0">
                      <td className="py-2 pe-3 font-semibold text-[#2f3a33]">{entry.className}</td>
                      <td className="py-2 pe-3">{entry.students}</td>
                      <td className="py-2 pe-3">
                        <div className="flex items-center gap-2">
                          <Progress value={entry.attendanceRate ?? 0} className="h-1.5 w-20" />
                          <span className="text-[10px] text-[#7d887f]">
                            {entry.attendanceRate === null ? "—" : `${entry.attendanceRate} %`}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 pe-3">
                        {entry.evaluated}/{entry.students}
                      </td>
                      <td className="py-2 pe-3">{entry.averageScore === null ? "—" : `${entry.averageScore} %`}</td>
                      <td className="py-2">
                        {entry.attention > 0 ? <Badge tone="gold">{entry.attention}</Badge> : <span className="text-[10px] text-[#c3cac4]">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {toWatch.length > 0 && (
            <div className="mt-5 rounded-2xl bg-[#f8efd9] p-4">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.1em] text-[#94671e]">
                <TriangleAlert size={14} /> {t("To review this month")} ({toWatch.length})
              </p>
              <ul className="mt-3 space-y-2">
                {toWatch.slice(0, 12).map((row) => (
                  <li key={row.studentId} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/60 px-3 py-2">
                    <Avatar name={row.studentName} size="sm" />
                    <span className="text-[11px] font-semibold text-[#4a3a1c]">{row.studentName}</span>
                    <span className="text-[10px] text-[#8c7a55]">{row.className}</span>
                    <span className="ms-auto flex flex-wrap items-center gap-1">
                      {row.attention.map((code) => (
                        <Badge key={code} tone="gold">
                          {attentionLabel(code)}
                        </Badge>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
              {toWatch.length > 12 && (
                <p className="mt-2 text-[10px] text-[#8c7a55]">
                  {toWatch.length - 12} {t("more in the CSV")}
                </p>
              )}
            </div>
          )}

          <div className="scroll-thin mt-5 max-h-[460px] overflow-auto">
            {payload.students.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title={t("No learner in these classes")}
                description={t("Enrol learners and record a register: the month will appear here.")}
              />
            ) : (
              <table className="w-full min-w-[720px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[#e4e8e0] text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">
                    <th className="pb-2 pe-3 text-start">{t("Learner")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Attendance rate")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Absences")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Evaluations")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Average score")}</th>
                    <th className="pb-2 text-start">{t("Revisions done")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.students.map((row) => (
                    <tr key={row.studentId} className="border-b border-[#f0f2ed] last:border-0">
                      <td className="py-2 pe-3">
                        <p className="font-semibold text-[#2f3a33]">{row.studentName}</p>
                        <p className="text-[9px] text-[#939c94]">{row.className}</p>
                      </td>
                      <td className="py-2 pe-3">
                        <div className="flex items-center gap-2">
                          <Progress value={row.attendance.rate ?? 0} className="h-1.5 w-16" />
                          <span className="text-[10px] text-[#7d887f]">
                            {row.attendance.rate === null ? "—" : `${row.attendance.rate} %`}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 pe-3">
                        {row.attendance.absent > 0 ? <Badge tone="red">{row.attendance.absent}</Badge> : <span className="text-[10px] text-[#c3cac4]">—</span>}
                        {row.attendance.excused > 0 && (
                          <span className="ms-1 text-[9px] text-[#939c94]">({row.attendance.excused} {t("excused")})</span>
                        )}
                      </td>
                      <td className="py-2 pe-3">
                        {row.evaluations.graded}/{row.evaluations.count}
                      </td>
                      <td className="py-2 pe-3">
                        {row.evaluations.averageScore === null ? (
                          <span className="text-[10px] text-[#c3cac4]">—</span>
                        ) : (
                          row.evaluations.averageScore
                        )}
                      </td>
                      <td className="py-2">{row.revisionsCompleted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <p className="mt-3 text-[10px] leading-4 text-[#8b958d]">
            {healthy.length} {t("learner(s) with nothing flagged")} · {t("a day with no register entry counts in neither column; an evaluation without a mark is shown as “not evaluated”, not as zero.")}
          </p>
        </>
      )}
    </section>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone: "neutral" | "green" | "gold" | "red" }) {
  const tones = {
    neutral: "bg-[#f2f5ee] text-[#4a5a50]",
    green: "bg-[#e7f0e4] text-forest-800",
    gold: "bg-[#f6eddc] text-[#8c6423]",
    red: "bg-[#fdf1ee] text-[#a74c3e]",
  } as const;
  return (
    <div className={`rounded-2xl px-3 py-2.5 ${tones[tone]}`}>
      <p className="text-[10px] font-bold uppercase tracking-[.1em] opacity-80">{label}</p>
      <p className="mt-1 font-display text-[22px] leading-none">{value}</p>
    </div>
  );
}
