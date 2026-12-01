"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Ear, Headphones, RefreshCcw, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * V5-6 — Panneau « évaluation de la récitation ».
 *
 * Additif : il ne remplace aucune analyse existante, il en ajoute une lecture
 * pédagogique en deux blocs volontairement séparés :
 *   - « À écouter » : ce que l'élève doit entendre (madd, ghunnah, qalqalah) —
 *     des ATTENTES calculées sur le texte, jamais des fautes.
 *   - « À revoir »   : ce qui a été comparé au texte, avec sa preuve.
 *
 * Aucune décision n'est présentée comme définitive : chaque constat porte son
 * niveau de preuve, et l'enseignant confirme ou écarte ligne par ligne.
 */

type Lang = "fr" | "en" | "ar";

type ApiFinding = {
  id: number;
  kind: string;
  rule: string | null;
  ruleVariant: string | null;
  ayahNumber: number;
  wordIndex: number;
  expected: string;
  received: string | null;
  evidence: "transcript" | "phonetic" | "acoustic" | "expected_only";
  confidence: number;
  verdict: "confirmed" | "review";
  startMs: number | null;
  endMs: number | null;
  decision: "pending" | "confirmed" | "dismissed";
  note: string | null;
};

type ApiTarget = {
  rule: string;
  variant: string;
  ayahNumber: number;
  wordPositionInAyah: number;
  expectedPhoneme: string;
  mora: number;
};

type ApiPayload = {
  metrics: Record<string, number>;
  findings: { kind: string; ayahNumber: number; expected: string; received: string | null; evidence: string; confidence: number; verdict: string; detail: { en: string; fr: string; ar: string } }[];
  tajweedTargets: ApiTarget[];
  practice: { kind: string; focus: string; instruction: { en: string; fr: string; ar: string }; repetitions: number; ayahNumber: number | null }[];
  limits: { en: string[]; fr: string[]; ar: string[] };
  segment: "child" | "adult";
};

const T = {
  fr: {
    title: "Évaluation de la récitation",
    subtitle: "Comparaison mot à mot avec le texte, et repères de tajwid à écouter.",
    analyse: "Analyser",
    recompute: "Recalculer",
    empty: "Aucune évaluation pour cet enregistrement.",
    off: "L'évaluation avancée est désactivée par le réglage de l'école.",
    listen: "À écouter",
    listenHint: "Attentes calculées sur le texte : à faire écouter, ce ne sont pas des fautes.",
    review: "À revoir",
    reviewHint: "Constats issus de la comparaison. À confirmer par l'enseignant.",
    clean: "Rien à signaler sur cette portion.",
    noTargets: "Aucun repère de tajwid sur cette portion.",
    metrics: "Repères",
    wer: "mots à revoir",
    coverage: "couverture",
    confidence: "confiance",
    confirmed: "confirmés",
    toReview: "à relire",
    confirmedBadge: "confirmé",
    reviewBadge: "à relire",
    evidence: "preuve",
    evTranscript: "transcription",
    evPhonetic: "phonétique",
    evAcoustic: "acoustique",
    evExpected: "texte seul",
    dismiss: "Écarter",
    confirm: "Confirmer",
    dismissed: "Écarté",
    validated: "Confirmé",
    practice: "Exercices proposés",
    reps: "fois",
    limits: "Ce qui n'a pas été mesuré",
    teacherOnly: "Seul un enseignant peut valider ou écarter un constat.",
    ayah: "v.",
    word: "mot",
    of: "sur",
    loading: "Analyse en cours…",
    error: "L'évaluation n'a pas pu être calculée. L'enregistrement reste disponible.",
  },
  en: {
    title: "Recitation assessment",
    subtitle: "Word-by-word comparison with the text, plus tajweed landmarks to listen to.",
    analyse: "Analyse",
    recompute: "Recompute",
    empty: "No assessment for this recording yet.",
    off: "Advanced assessment is disabled by the school setting.",
    listen: "To listen",
    listenHint: "Expectations derived from the text: play them, they are not mistakes.",
    review: "To review",
    reviewHint: "Findings from the comparison. The teacher confirms them.",
    clean: "Nothing to flag on this passage.",
    noTargets: "No tajweed landmark on this passage.",
    metrics: "Signals",
    wer: "words to review",
    coverage: "coverage",
    confidence: "confidence",
    confirmed: "confirmed",
    toReview: "to review",
    confirmedBadge: "confirmed",
    reviewBadge: "needs review",
    evidence: "evidence",
    evTranscript: "transcript",
    evPhonetic: "phonetic",
    evAcoustic: "acoustic",
    evExpected: "text only",
    dismiss: "Dismiss",
    confirm: "Confirm",
    dismissed: "Dismissed",
    validated: "Confirmed",
    practice: "Suggested practice",
    reps: "x",
    limits: "What was not measured",
    teacherOnly: "Only a teacher can confirm or dismiss a finding.",
    ayah: "v.",
    word: "word",
    of: "of",
    loading: "Analysing…",
    error: "The assessment could not be computed. The recording remains available.",
  },
  ar: {
    title: "تقييم التلاوة",
    subtitle: "مقارنة كلمة بكلمة مع النص، ومعالم تجويد للاستماع.",
    analyse: "تحليل",
    recompute: "إعادة الحساب",
    empty: "لا يوجد تقييم لهذا التسجيل بعد.",
    off: "التقييم المتقدم معطّل من إعدادات المدرسة.",
    listen: "للاستماع",
    listenHint: "توقعات محسوبة من النص: تُسمع ولا تُعدّ أخطاء.",
    review: "للمراجعة",
    reviewHint: "ملاحظات ناتجة عن المقارنة، يعتمدها المعلم.",
    clean: "لا شيء يُذكر في هذا المقطع.",
    noTargets: "لا توجد معالم تجويد في هذا المقطع.",
    metrics: "مؤشرات",
    wer: "كلمات للمراجعة",
    coverage: "التغطية",
    confidence: "الثقة",
    confirmed: "مؤكدة",
    toReview: "للمراجعة",
    confirmedBadge: "مؤكد",
    reviewBadge: "يحتاج مراجعة",
    evidence: "الدليل",
    evTranscript: "نص",
    evPhonetic: "صوتي",
    evAcoustic: "سمعي",
    evExpected: "النص فقط",
    dismiss: "استبعاد",
    confirm: "تأكيد",
    dismissed: "مستبعد",
    validated: "مؤكد",
    practice: "تمارين مقترحة",
    reps: "مرة",
    limits: "ما لم يُقَس",
    teacherOnly: "المعلم فقط يعتمد أو يستبعد الملاحظة.",
    ayah: "آية",
    word: "كلمة",
    of: "من",
    loading: "جارٍ التحليل…",
    error: "تعذّر حساب التقييم. التسجيل يبقى متاحًا.",
  },
} as const;

const KIND_LABELS: Record<string, { fr: string; en: string; ar: string }> = {
  missing_word: { fr: "mot manquant", en: "missing word", ar: "كلمة ناقصة" },
  repeated_word: { fr: "mot répété", en: "repeated word", ar: "كلمة مكررة" },
  substituted_word: { fr: "mot substitué", en: "substituted word", ar: "كلمة مستبدلة" },
  extra_word: { fr: "mot ajouté", en: "extra word", ar: "كلمة زائدة" },
  verse_order: { fr: "ordre des versets", en: "verse order", ar: "ترتيب الآيات" },
  letter_substitution: { fr: "lettre substituée", en: "letter substitution", ar: "حرف مستبدل" },
  tashkeel: { fr: "voyelle (tashkeel)", en: "tashkeel", ar: "تشكيل" },
  madd: { fr: "madd", en: "madd", ar: "مد" },
  ghunnah: { fr: "ghunnah", en: "ghunnah", ar: "غنة" },
  qalqalah: { fr: "qalqalah", en: "qalqalah", ar: "قلقلة" },
};

const RULE_LABELS: Record<string, { fr: string; en: string; ar: string }> = {
  madd: { fr: "madd", en: "madd", ar: "مد" },
  ghunnah: { fr: "ghunnah", en: "ghunnah", ar: "غنة" },
  qalqalah: { fr: "qalqalah", en: "qalqalah", ar: "قلقلة" },
};

function label(dict: Record<string, { fr: string; en: string; ar: string }>, key: string | null, lang: Lang) {
  if (!key) return "";
  const entry = dict[key];
  return entry ? entry[lang] : key.replace(/_/g, " ");
}

function percent(value: number | undefined) {
  if (typeof value !== "number" || Number.isNaN(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

export function AssessmentPanel({
  school,
  takeId,
  lang = "fr",
  canReview,
}: {
  school: "otrojah" | "ahl";
  takeId: number | null;
  lang?: Lang;
  canReview?: boolean;
}) {
  const dict = T[lang] ?? T.fr;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);
  const [payload, setPayload] = useState<ApiPayload | null>(null);
  const [findings, setFindings] = useState<ApiFinding[]>([]);
  const [openLimits, setOpenLimits] = useState(false);

  const load = useCallback(async () => {
    if (!takeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/studio/assessment?school=${school}&takeId=${takeId}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "load failed");
      if (json.enabled === false) {
        setDisabled(true);
        setPayload(null);
        setFindings([]);
        return;
      }
      setDisabled(false);
      setPayload(json.assessment?.payload ?? null);
      setFindings(json.findings ?? []);
    } catch {
      setError(dict.error);
    } finally {
      setLoading(false);
    }
  }, [takeId, school, dict.error]);

  useEffect(() => {
    // Deferred on purpose: reading is an external fetch, not a render-time
    // derivation, so the first state update must not happen inside the effect body.
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const recompute = useCallback(async () => {
    if (!takeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/studio/assessment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ school, takeId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "compute failed");
      if (json.enabled === false) {
        setDisabled(true);
        return;
      }
      setPayload(json.assessment ?? null);
      setFindings(json.findings ?? []);
    } catch {
      setError(dict.error);
    } finally {
      setLoading(false);
    }
  }, [takeId, school, dict.error]);

  const decide = useCallback(
    async (findingId: number, decision: "confirmed" | "dismissed") => {
      setFindings((current) => current.map((item) => (item.id === findingId ? { ...item, decision } : item)));
      const res = await fetch("/api/studio/assessment", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ school, findingId, decision }),
      });
      if (!res.ok) void load();
    },
    [school, load],
  );

  const metrics = payload?.metrics ?? {};
  const targets = useMemo(() => payload?.tajweedTargets ?? [], [payload]);
  const practice = useMemo(() => payload?.practice ?? [], [payload]);
  const limits = payload?.limits?.[lang] ?? [];

  if (!takeId) return null;
  if (disabled) {
    return (
      <div className="rounded-2xl border border-dashed border-[#dfe5dd] bg-[#fbfcfa] p-4 text-[11px] text-[#647369]">
        {dict.off}
      </div>
    );
  }

  return (
    <section dir={lang === "ar" ? "rtl" : "ltr"} className="rounded-2xl border border-[#dfe5dd] bg-white p-4 shadow-sm">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#11352a]">
            <ClipboardCheck size={14} /> {dict.title}
          </h4>
          <p className="mt-1 text-[11px] text-[#647369]">{dict.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => void recompute()}
          disabled={loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d8e0d6] bg-white px-3 text-[11px] font-semibold text-[#11352a] hover:bg-[#f2f6f1] disabled:opacity-50"
        >
          <RefreshCcw size={12} className={cn(loading && "animate-spin")} />
          {payload ? dict.recompute : dict.analyse}
        </button>
      </header>

      {error ? (
        <p className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-3 text-[11px] text-[#991b1b]">{error}</p>
      ) : null}
      {loading && !payload ? <p className="p-3 text-[11px] text-[#647369]">{dict.loading}</p> : null}

      {payload ? (
        <>
          <div className="mb-4 flex flex-wrap gap-2 text-[11px]">
            {[
              [dict.wer, percent(metrics.wordErrorRate)],
              [dict.coverage, percent(metrics.coverage)],
              [dict.confidence, percent(metrics.confidenceAvg)],
              [dict.confirmed, String(metrics.confirmed ?? 0)],
              [dict.toReview, String(metrics.needsReview ?? 0)],
            ].map(([keyLabel, value]) => (
              <span key={keyLabel} className="rounded-lg bg-[#f4f7f3] px-2.5 py-1 font-semibold text-[#3b5245]">
                {keyLabel}: <span className="text-[#11352a]">{value}</span>
              </span>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* À écouter — attentes du texte */}
            <div>
              <h5 className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#11352a]">
                <Headphones size={12} /> {dict.listen}
              </h5>
              <p className="mb-2 text-[10px] leading-4 text-[#7a8b80]">{dict.listenHint}</p>
              {targets.length === 0 ? (
                <p className="rounded-xl bg-[#f8faf7] p-3 text-[11px] text-[#647369]">{dict.noTargets}</p>
              ) : (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {targets.map((target, index) => (
                    <li
                      key={`${target.rule}-${target.variant}-${target.ayahNumber}-${target.wordPositionInAyah}-${index}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#e6ece3] bg-[#fbfdfa] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="flex items-center gap-1.5 text-[#3b5245]">
                        <Ear size={11} className="text-[#1d5e3c]" />
                        <strong className="text-[#11352a]">{label(RULE_LABELS, target.rule, lang)}</strong>
                        <span className="text-[#7a8b80]">· {target.variant}</span>
                      </span>
                      <span className="shrink-0 text-[#647369]">
                        {dict.ayah} {target.ayahNumber} · {target.mora} {target.mora === 1 ? "" : ""}
                        <span dir="rtl" lang="ar" className="nr-ar ml-1">{target.expectedPhoneme}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* À revoir — constats avec preuve */}
            <div>
              <h5 className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#11352a]">
                <AlertTriangle size={12} /> {dict.review}
              </h5>
              <p className="mb-2 text-[10px] leading-4 text-[#7a8b80]">{dict.reviewHint}</p>
              {findings.length === 0 ? (
                <p className="flex items-center gap-2 rounded-xl border border-[#cce7d3] bg-[#f4fbf6] p-3 text-[11px] text-[#14532d]">
                  <CheckCircle2 size={13} /> {dict.clean}
                </p>
              ) : (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {findings.map((finding) => (
                    <li
                      key={finding.id}
                      className={cn(
                        "rounded-lg border px-2.5 py-2 text-[11px]",
                        finding.decision === "dismissed"
                          ? "border-[#e6ece3] bg-[#fafbfa] text-[#8a978f] line-through"
                          : finding.verdict === "confirmed"
                            ? "border-[#fde68a] bg-[#fffbeb] text-[#92400e]"
                            : "border-[#e6ece3] bg-[#fbfdfa] text-[#3b5245]",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold">
                            {label(KIND_LABELS, finding.rule ?? finding.kind, lang)}
                            <span className="ml-1.5 font-normal text-[#7a8b80]">
                              {dict.ayah} {finding.ayahNumber} · {dict.word} {finding.wordIndex + 1}
                            </span>
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5" dir="rtl" lang="ar">
                            <span className="nr-ar text-[15px] text-[#11352a]">{finding.expected}</span>
                            {finding.received ? (
                              <>
                                <span className="text-[#a0aca4]">↔</span>
                                <span className="nr-ar text-[15px] text-[#991b1b]">{finding.received}</span>
                              </>
                            ) : null}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#7a8b80]">
                            <span className="rounded bg-[#eef2ec] px-1.5 py-0.5 font-semibold uppercase">
                              {dict.evidence}: {finding.evidence === "transcript" ? dict.evTranscript : finding.evidence === "phonetic" ? dict.evPhonetic : finding.evidence === "acoustic" ? dict.evAcoustic : dict.evExpected}
                            </span>
                            <span>{percent(finding.confidence / 100)}</span>
                            <span className={cn("font-semibold", finding.verdict === "confirmed" ? "text-[#92400e]" : "text-[#7a643d]")}>
                              {finding.verdict === "confirmed" ? dict.confirmedBadge : dict.reviewBadge}
                            </span>
                          </p>
                        </div>
                        {canReview && finding.decision === "pending" ? (
                          <div className="flex shrink-0 gap-1">
                            <button
                              type="button"
                              title={dict.confirm}
                              onClick={() => void decide(finding.id, "confirmed")}
                              className="grid h-6 w-6 place-items-center rounded-md border border-[#cce7d3] text-[#14532d] hover:bg-[#eef8f1]"
                            >
                              <CheckCircle2 size={12} />
                            </button>
                            <button
                              type="button"
                              title={dict.dismiss}
                              onClick={() => void decide(finding.id, "dismissed")}
                              className="grid h-6 w-6 place-items-center rounded-md border border-[#e6d3d3] text-[#991b1b] hover:bg-[#fdf2f2]"
                            >
                              <XCircle size={12} />
                            </button>
                          </div>
                        ) : finding.decision !== "pending" ? (
                          <span className="shrink-0 rounded bg-[#eef2ec] px-1.5 py-0.5 text-[10px] font-semibold text-[#3b5245]">
                            {finding.decision === "confirmed" ? dict.validated : dict.dismissed}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!canReview && findings.length > 0 ? (
                <p className="mt-1.5 text-[10px] text-[#7a8b80]">{dict.teacherOnly}</p>
              ) : null}
            </div>
          </div>

          {practice.length ? (
            <div className="mt-4">
              <h5 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#11352a]">{dict.practice}</h5>
              <ul className="space-y-1.5">
                {practice.slice(0, 4).map((exercise, index) => (
                  <li key={`${exercise.kind}-${index}`} className="rounded-lg bg-[#f8faf7] px-2.5 py-1.5 text-[11px] text-[#3b5245]">
                    {exercise.instruction[lang]}
                    {exercise.repetitions > 1 ? (
                      <span className="ml-1 text-[#7a8b80]">
                        ({exercise.repetitions} {dict.reps})
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {limits.length ? (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setOpenLimits((value) => !value)}
                className="text-[10px] font-semibold uppercase tracking-wider text-[#7a8b80] hover:text-[#11352a]"
              >
                {openLimits ? "▾" : "▸"} {dict.limits}
              </button>
              {openLimits ? (
                <ul className="mt-1.5 space-y-1 rounded-lg bg-[#fbfcfa] p-2.5 text-[10px] leading-4 text-[#7a8b80]">
                  {limits.map((line, index) => (
                    <li key={index}>• {line}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export default AssessmentPanel;
