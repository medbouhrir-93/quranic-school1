"use client";

import { useEffect, useMemo, useRef, useState } from "react";

// Clock readings occur only in effects and interaction callbacks.
const readClock = () => Date.now();
import { Check, FlaskConical, Flame, HelpCircle, RotateCcw, Sparkles, Timer, Volume2 } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import { gameSfx, playQuranAudio } from "@/lib/game-sound";
import {
  evaluateTajweedLab, MADD_ITEMS, QALQALAH_ITEMS, type LabTrigger,
} from "@/lib/qg-curriculum";
import { shuffleArr, type PlayableQuestion } from "@/lib/qg-hifz";
import { useQg } from "./art";

export type EngineFinishPayload = {
  questionsTotal: number;
  correctCount: number;
  avgResponseMs: number;
  details: { topicSlug: string; ok: boolean; responseMs?: number }[];
};

export type CoreGameProps = {
  questions: PlayableQuestion[];
  difficulty: number;
  teamMode?: boolean;
  onFinish: (payload: EngineFinishPayload) => void;
};

function AudioBar({ globalAyah, arabic, audioData }: { globalAyah?: number | null; arabic?: string; audioData?: string | null }) {
  const { t } = useQg();
  if (!globalAyah && !arabic && !audioData) return null;
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-2">
      {audioData && (
        <button
          type="button"
          onClick={() => void new Audio(audioData).play()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#D99B26] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[#b47f1d]"
        >
          <Volume2 size={14} /> Teacher Audio
        </button>
      )}
      {(globalAyah || arabic) && (
        <>
          <button
            type="button"
            onClick={() => void playQuranAudio(globalAyah, arabic, false)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0F4C3A] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#155e49]"
          >
            <Volume2 size={14} /> {t("listen")}
          </button>
          <button
            type="button"
            onClick={() => void playQuranAudio(globalAyah, arabic, true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e2d9] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F4C3A] hover:bg-[#f2f7f4]"
          >
            🐢 {t("slowAudio")}
          </button>
        </>
      )}
    </div>
  );
}

function QuestionImage({ imageUrl }: { imageUrl?: string | null }) {
  if (!imageUrl) return null;
  return (
    <div className="mx-auto mt-3 max-w-xs overflow-hidden rounded-2xl border border-[#e3e8df] bg-white p-1.5 shadow-sm">
      {/* V5-6.15 : le plugin Next n'est pas chargé par la configuration ESLint du
          dépôt, donc aucun commentaire `@next/next/...` ne doit rester ici — il
          produisait la seule erreur ESLint du dépôt sans qu'aucune règle ne soit
          violée. Le correctif propre serait `next/image`, hors périmètre V5. */}
      <img src={imageUrl} alt="Question visual" className="mx-auto max-h-40 rounded-xl object-contain" />
    </div>
  );
}

// ───────────────────────── GAME 1: SPIN THE WHEEL ─────────────────────────

const WHEEL_SLICE_COLORS = ["#0F4C3A", "#0D9488", "#D99B26", "#2563EB", "#7C3AED", "#EA580C", "#0F766E", "#B45309"];

export function SpinWheelGame({ questions, onFinish }: CoreGameProps) {
  const { t, topicName } = useQg();
  const availableTopics = useMemo(() => [...new Set(questions.map((q) => q.topicSlug))], [questions]);
  const [activeTopics, setActiveTopics] = useState<string[]>(availableTopics);
  const slices = activeTopics.length ? activeTopics : availableTopics;

  const [spinning, setSpinning] = useState(false);
  const [angle, setAngle] = useState(0);
  const [currentQ, setCurrentQ] = useState<PlayableQuestion | null>(null);
  const [multiplier, setMultiplier] = useState(1);
  const [picked, setPicked] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const totalRounds = Math.min(8, Math.max(5, questions.length));
  const [score, setScore] = useState(0);
  const qStartRef = useRef(0);
  const detailsRef = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);

  function toggleTopic(slug: string) {
    if (spinning || currentQ) return;
    setActiveTopics((prev) => (prev.includes(slug) ? (prev.length > 1 ? prev.filter((s) => s !== slug) : prev) : [...prev, slug]));
  }

  function spin() {
    if (spinning) return;
    setSpinning(true);
    setPicked(null);
    gameSfx.tick();
    const sliceIdx = Math.floor(Math.random() * slices.length);
    const sliceDeg = 360 / slices.length;
    const nextAngle = angle - (angle % 360) + 360 * 4 + (360 - sliceIdx * sliceDeg - sliceDeg / 2);
    setAngle(nextAngle);
    const mult = sliceIdx % 3 === 0 ? 2 : 1;
    const chosenSlug = slices[sliceIdx];
    const matching = questions.filter((q) => q.topicSlug === chosenSlug);
    const q = (matching.length ? matching : questions)[Math.floor(Math.random() * (matching.length || questions.length))];
    window.setTimeout(() => {
      setSpinning(false);
      setMultiplier(mult);
      setCurrentQ(q);
      qStartRef.current = readClock();
      if (q?.globalAyah) void playQuranAudio(q.globalAyah, q.quranicText);
    }, 2200);
  }

  function choose(idx: number) {
    if (!currentQ || picked !== null) return;
    setPicked(idx);
    const ok = idx === currentQ.correctIndex;
    const ms = readClock() - qStartRef.current;
    detailsRef.current.push({ topicSlug: currentQ.topicSlug, ok, responseMs: ms });
    if (ok) {
      gameSfx.correct();
      setScore((s) => s + 100 * multiplier);
    } else {
      gameSfx.wrong();
    }
  }

  function nextTurn() {
    const nextRound = round + 1;
    if (nextRound >= totalRounds) {
      const det = detailsRef.current;
      const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 3000;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
      return;
    }
    setRound(nextRound);
    setCurrentQ(null);
    setPicked(null);
  }

  const conic = slices.map((_, i) => `${WHEEL_SLICE_COLORS[i % WHEEL_SLICE_COLORS.length]} ${(i * 100) / slices.length}% ${((i + 1) * 100) / slices.length}%`).join(", ");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-[#e2e7df]">
        <span className="text-xs font-semibold text-[#0F4C3A]">🎡 {round + 1} / {totalRounds}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7c877f]">{t("wheelTopics")}:</span>
          {availableTopics.slice(0, 6).map((slug) => (
            <button
              key={slug}
              type="button"
              onClick={() => toggleTopic(slug)}
              className={cn(
                "rounded-full px-2.5 py-1 text-[10px] font-semibold transition",
                slices.includes(slug) ? "bg-[#0F4C3A] text-white" : "bg-[#eef2ee] text-[#7c877f]",
              )}
            >
              {topicName(slug)}
            </button>
          ))}
        </div>
        <span className="rounded-full bg-[#fef3c7] px-3 py-1 text-xs font-bold text-[#92400e]">{score} pts</span>
      </div>

      {!currentQ ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[#e3e8df] bg-white px-5 py-8 shadow-sm">
          <div className="relative">
            <div className="absolute start-1/2 top-[-16px] z-20 -translate-x-1/2">
              <svg width="28" height="28" viewBox="0 0 28 28"><path d="M14 26L4 6h20L14 26Z" fill="#D99B26" stroke="#fff" strokeWidth="2.5" /></svg>
            </div>
            <div
              className="relative grid h-64 w-64 place-items-center rounded-full border-[8px] border-[#FBFAF6] shadow-xl ring-4 ring-[#0F4C3A]/15 sm:h-72 sm:w-72"
              style={{
                background: `conic-gradient(${conic})`,
                transform: `rotate(${angle}deg)`,
                transition: "transform 2.2s cubic-bezier(0.16, 1, 0.3, 1)",
              }}
            >
              {slices.map((slug, i) => {
                const deg = (i + 0.5) * (360 / slices.length);
                return (
                  <span
                    key={slug}
                    className="absolute max-w-[78px] truncate text-center text-[10px] font-bold text-white drop-shadow"
                    style={{ transform: `rotate(${deg}deg) translateY(-88px)` }}
                  >
                    {topicName(slug).split(" ")[0]}
                  </span>
                );
              })}
              <span className="grid h-14 w-14 place-items-center rounded-full border-4 border-white bg-[#0F4C3A] text-lg font-bold text-[#E2B54A] shadow">★</span>
            </div>
          </div>
          <button
            type="button"
            disabled={spinning}
            onClick={spin}
            className="mt-7 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#0F4C3A] to-[#0D9488] px-7 py-3.5 text-sm font-bold text-white shadow-lg transition hover:scale-[1.02] disabled:opacity-60"
          >
            <Sparkles size={17} /> {spinning ? "..." : t("spinWheel")}
          </button>
        </div>
      ) : (
        <div className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-[#e6f4ef] px-3 py-1 text-xs font-bold text-[#0F4C3A]">{topicName(currentQ.topicSlug)}</span>
            {multiplier > 1 && <span className="rounded-full bg-[#fef3c7] px-3 py-1 text-xs font-bold text-[#92400e]">★ ×{multiplier} Bonus</span>}
          </div>
          <h3 className="mt-4 text-center text-base font-bold text-[#0F4C3A] sm:text-lg">{currentQ.prompt}</h3>
          <QuestionImage imageUrl={currentQ.imageUrl} />
          {(currentQ.quranicText || currentQ.audioData) && (
            <div className="mt-4 rounded-2xl border border-[#e8dfc8] bg-[#fcf9f0] p-4 text-center">
              {currentQ.quranicText && <p dir="rtl" lang="ar" className="nr-ar text-3xl leading-[2] text-[#0F4C3A]">{currentQ.quranicText}</p>}
              {currentQ.surahRef && <p className="mt-1 text-[11px] font-semibold text-[#9a7b43]">{currentQ.surahRef}</p>}
              <AudioBar globalAyah={currentQ.globalAyah} arabic={currentQ.quranicText} audioData={currentQ.audioData} />
            </div>
          )}
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {currentQ.options.map((opt, idx) => {
              const isCorrect = idx === currentQ.correctIndex;
              const isSelected = idx === picked;
              return (
                <button
                  key={idx}
                  disabled={picked !== null}
                  onClick={() => choose(idx)}
                  className={cn(
                    "rounded-2xl border-2 px-4 py-3.5 text-start text-sm font-semibold transition",
                    picked === null && "border-[#e2e7df] bg-white hover:border-[#0D9488] hover:bg-[#f2fbf9]",
                    picked !== null && isCorrect && "border-[#16a34a] bg-[#ecfdf3] text-[#14532d]",
                    picked !== null && isSelected && !isCorrect && "nr-shake border-[#dc2626] bg-[#fef2f2] text-[#991b1b]",
                    picked !== null && !isSelected && !isCorrect && "border-[#e2e7df] opacity-45",
                  )}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="nr-pop mt-5 rounded-2xl border border-[#d6e7df] bg-[#f4faf7] p-4">
              <p className="text-xs font-bold text-[#0F4C3A]">{picked === currentQ.correctIndex ? `✓ ${t("correct")}` : `✕ ${t("incorrect")}`}</p>
              <p className="mt-1 text-xs leading-5 text-[#4d6259]">{currentQ.explanation}</p>
              <div className="mt-4 flex justify-end">
                <button onClick={nextTurn} className="rounded-xl bg-[#0F4C3A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#155e49]">{t("next")} →</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ───────────────────────── GAME 2: QUICK-FIRE QUIZ ─────────────────────────

export function QuickFireGame({ questions, difficulty, teamMode: initialTeam, onFinish }: CoreGameProps) {
  const { t, topicName } = useQg();
  const limit = difficulty === 3 ? 12 : difficulty === 2 ? 16 : 22;
  const deck = useMemo(() => shuffleArr(questions).slice(0, 10), [questions]);
  const [teamMode, setTeamMode] = useState(Boolean(initialTeam));
  const [teamScores, setTeamScores] = useState<[number, number]>([0, 0]);
  const [idx, setIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(limit);
  const [picked, setPicked] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const qStart = useRef(0);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const q = deck[idx];

  useEffect(() => { qStart.current = readClock(); }, [idx, limit]);

  useEffect(() => {
    if (!q || picked !== null || timeLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setTimeLeft((s) => Math.max(0, s - 1));
      if (timeLeft === 1) {
        setPicked(-1);
        setStreak(0);
        gameSfx.wrong();
        details.current.push({ topicSlug: q.topicSlug, ok: false, responseMs: limit * 1000 });
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [timeLeft, picked, q, limit]);

  if (!q) return null;
  const currentTeam = idx % 2;

  function choose(optionIdx: number) {
    if (picked !== null) return;
    setPicked(optionIdx);
    const ms = readClock() - qStart.current;
    const ok = optionIdx === q.correctIndex;
    details.current.push({ topicSlug: q.topicSlug, ok, responseMs: ms });
    if (ok) {
      gameSfx.correct();
      setStreak((s) => s + 1);
      if (teamMode) setTeamScores(([a, b]) => (currentTeam === 0 ? [a + 100, b] : [a, b + 100]));
    } else {
      gameSfx.wrong();
      setStreak(0);
    }
  }

  function next() {
    if (idx + 1 >= deck.length) {
      const det = details.current;
      const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 3000;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
      return;
    }
    setPicked(null);
    setTimeLeft(limit);
    setIdx(idx + 1);
  }

  const pct = Math.round((timeLeft / limit) * 100);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#e2e7df]">
        <div className="flex items-center gap-3">
          <div className="relative grid h-12 w-12 place-items-center rounded-full bg-[#fef3c7] font-display text-lg font-bold text-[#92400e]">
            <Timer size={14} className="absolute -top-1 text-[#EA580C]" />
            {timeLeft}s
          </div>
          <div>
            <p className="text-xs font-bold text-[#0F4C3A]">{idx + 1} / {deck.length} · {topicName(q.topicSlug)}</p>
            <div className="mt-1 h-2 w-36 overflow-hidden rounded-full bg-[#eef2ee]">
              <div className={cn("h-full transition-all duration-1000", pct < 30 ? "bg-[#dc2626]" : "bg-[#0D9488]")} style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTeamMode(!teamMode)}
            className={cn("rounded-full px-3 py-1 text-[11px] font-semibold", teamMode ? "bg-[#EA580C] text-white" : "bg-[#eef2ee] text-[#52665c]")}
          >
            {teamMode ? "2-Team Mode" : "Solo Mode"}
          </button>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#fff7ed] px-3 py-1 text-xs font-bold text-[#c2410c]"><Flame size={13} /> {streak}</span>
        </div>
      </div>

      {teamMode && (
        <div className="grid grid-cols-2 gap-3">
          {["Emerald Team", "Turquoise Team"].map((name, ti) => (
            <div key={name} className={cn("rounded-2xl p-3 text-center transition", ti === currentTeam ? "bg-[#0F4C3A] text-white ring-2 ring-[#E2B54A]" : "bg-white text-[#52665c] ring-1 ring-[#e2e7df]")}>
              <p className="text-[11px] font-semibold">{name}</p>
              <p className="font-display text-2xl">{teamScores[ti]}</p>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
        <h3 className="text-center text-base font-bold text-[#0F4C3A] sm:text-lg">{q.prompt}</h3>
        <QuestionImage imageUrl={q.imageUrl} />
        {(q.quranicText || q.audioData) && (
          <div className="mt-4 rounded-2xl border border-[#e8dfc8] bg-[#fcf9f0] p-4 text-center">
            {q.quranicText && <p dir="rtl" lang="ar" className="nr-ar text-3xl leading-[2] text-[#0F4C3A]">{q.quranicText}</p>}
            {q.surahRef && <p className="text-[11px] font-semibold text-[#9a7b43]">{q.surahRef}</p>}
            <AudioBar globalAyah={q.globalAyah} arabic={q.quranicText} audioData={q.audioData} />
          </div>
        )}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {q.options.map((opt, i) => (
            <button
              key={i}
              disabled={picked !== null}
              onClick={() => choose(i)}
              className={cn(
                "rounded-2xl border-2 px-4 py-3.5 text-start text-sm font-semibold transition",
                picked === null && "border-[#e2e7df] bg-white hover:border-[#EA580C] hover:bg-[#fff7ed]",
                picked !== null && i === q.correctIndex && "border-[#16a34a] bg-[#ecfdf3] text-[#14532d]",
                picked === i && i !== q.correctIndex && "nr-shake border-[#dc2626] bg-[#fef2f2] text-[#991b1b]",
                picked !== null && i !== q.correctIndex && picked !== i && "opacity-45",
              )}
            >
              {opt}
            </button>
          ))}
        </div>
        {picked !== null && (
          <div className="nr-pop mt-5 rounded-2xl bg-[#f4faf7] p-4">
            <p className="text-xs font-bold text-[#0F4C3A]">{picked === q.correctIndex ? `✓ ${t("correct")}` : `✕ ${t("incorrect")}`}</p>
            <p className="mt-1 text-xs leading-5 text-[#4d6259]">{q.explanation}</p>
            <div className="mt-3 flex justify-end">
              <button onClick={next} className="rounded-xl bg-[#0F4C3A] px-5 py-2 text-xs font-bold text-white">{t("next")} →</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── GAME 3: TAJWEED MILLIONAIRE ─────────────────────────

const LADDER = [100, 200, 400, 800, 1500, 2500, 4000, 6000, 8000, 10000];

export function MillionaireGame({ questions, onFinish }: CoreGameProps) {
  const { t, topicName } = useQg();
  const deck = useMemo(() => [...questions].sort((a, b) => a.difficulty - b.difficulty).slice(0, 10), [questions]);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [showClue, setShowClue] = useState(false);
  const [lifelines, setLifelines] = useState({ fifty: true, clue: true, audio: true });
  const qStart = useRef(0);
  useEffect(() => { qStart.current = readClock(); }, []);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const q = deck[step];
  if (!q) return null;

  function use5050() {
    if (!lifelines.fifty || picked !== null) return;
    const wrong = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
    setEliminated(shuffleArr(wrong).slice(0, 2));
    setLifelines((l) => ({ ...l, fifty: false }));
    gameSfx.tick();
  }

  function choose(i: number) {
    if (picked !== null) return;
    setPicked(i);
    const ok = i === q.correctIndex;
    details.current.push({ topicSlug: q.topicSlug, ok, responseMs: readClock() - qStart.current });
    if (ok) gameSfx.correct();
    else gameSfx.wrong();
  }

  function advance() {
    const ok = picked === q.correctIndex;
    if (!ok || step + 1 >= deck.length) {
      const det = details.current;
      const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 4000;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
      return;
    }
    setStep(step + 1);
    setPicked(null);
    setEliminated([]);
    setShowClue(false);
    qStart.current = readClock();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_210px]">
      <div className="rounded-3xl bg-gradient-to-br from-[#0F4C3A] to-[#0A2E23] p-6 text-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#E2B54A]">
            👑 {t("stage")} {step + 1}/{deck.length} · {LADDER[step]} pts
          </span>
          <div className="flex gap-2">
            <button disabled={!lifelines.fifty || picked !== null} onClick={use5050} className="rounded-full bg-[#E2B54A] px-3 py-1 text-xs font-bold text-[#0F4C3A] disabled:opacity-35">{t("lifeline5050")}</button>
            <button disabled={!lifelines.clue || picked !== null} onClick={() => { setShowClue(true); setLifelines((l) => ({ ...l, clue: false })); }} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold disabled:opacity-35"><HelpCircle size={12} /> {t("lifelineHint")}</button>
            <button disabled={!lifelines.audio} onClick={() => { setLifelines((l) => ({ ...l, audio: false })); void playQuranAudio(q.globalAyah, q.quranicText, true); }} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold disabled:opacity-35"><Volume2 size={12} /> {t("lifelineAudio")}</button>
          </div>
        </div>
        <p className="mt-4 text-xs uppercase tracking-wider text-[#5eead4]">{topicName(q.topicSlug)}</p>
        <h3 className="mt-2 text-lg font-bold">{q.prompt}</h3>
        {q.quranicText && (
          <div className="mt-4 rounded-2xl border border-[#E2B54A]/30 bg-white/10 p-4 text-center">
            <p dir="rtl" lang="ar" className="nr-ar text-3xl leading-[2] text-[#fef3c7]">{q.quranicText}</p>
            {q.surahRef && <p className="text-[11px] text-[#E2B54A]">{q.surahRef}</p>}
          </div>
        )}
        {showClue && <p className="mt-3 rounded-xl bg-[#E2B54A]/20 px-4 py-2 text-xs text-[#fef3c7]">💡 {q.explanation.slice(0, 90)}…</p>}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {q.options.map((opt, i) => (
            <button
              key={i}
              disabled={picked !== null || eliminated.includes(i)}
              onClick={() => choose(i)}
              className={cn(
                "rounded-2xl border-2 px-4 py-3.5 text-start text-sm font-semibold transition",
                eliminated.includes(i) && "invisible",
                picked === null && "border-white/20 bg-white/10 hover:border-[#E2B54A] hover:bg-white/20",
                picked !== null && i === q.correctIndex && "border-[#4ade80] bg-[#166534] text-white",
                picked === i && i !== q.correctIndex && "nr-shake border-[#f87171] bg-[#991b1b] text-white",
              )}
            >
              <span className="me-2 inline-grid h-6 w-6 place-items-center rounded-full bg-[#E2B54A] text-xs font-bold text-[#0F4C3A]">{["A", "B", "C", "D"][i]}</span>
              {opt}
            </button>
          ))}
        </div>
        {picked !== null && (
          <div className="nr-pop mt-5 rounded-2xl bg-white/10 p-4">
            <p className="text-xs font-bold text-[#E2B54A]">{picked === q.correctIndex ? `✓ ${t("correct")}` : `✕ ${t("incorrect")}`}</p>
            <p className="mt-1 text-xs leading-5 text-white/85">{q.explanation}</p>
            <div className="mt-3 flex justify-end">
              <button onClick={advance} className="rounded-xl bg-[#E2B54A] px-5 py-2 text-xs font-bold text-[#0F4C3A]">
                {picked === q.correctIndex && step + 1 < deck.length ? `${t("next")} →` : t("finish")}
              </button>
            </div>
          </div>
        )}
      </div>

      <aside className="rounded-3xl border border-[#e3e8df] bg-white p-4 shadow-sm">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#9a7b43]">{t("safeStage")}</p>
        <ol className="flex flex-col-reverse gap-1">
          {LADDER.slice(0, deck.length).map((amt, i) => (
            <li
              key={amt}
              className={cn(
                "flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-bold",
                i === step && "bg-[#D99B26] text-white shadow",
                i < step && "bg-[#e7f4ed] text-[#0F4C3A]",
                i > step && "text-[#8c978f]",
                (i === 2 || i === 5 || i === 9) && i > step && "bg-[#fef9e7] text-[#92400e]",
              )}
            >
              <span>{i + 1}</span>
              <span>{formatNumber(amt)} ★</span>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

// ───────────────────────── GAME 4: FILL IN THE BLANK (DRAG & DROP) ─────────────────────────

export function FillBlankGame({ questions, onFinish }: CoreGameProps) {
  const { t, lang, topicName } = useQg();
  // Mix Tajweed rule blanks AND missing Arabic words inside verified Quranic verses!
  const deck = useMemo(() => {
    const base = shuffleArr(questions).slice(0, 6);
    const wordBlanks: PlayableQuestion[] = [];
    const arabicPool = questions.flatMap((q) => (q.quranicText ?? "").split(/\s+/).filter((w) => w.length >= 2 && !/^[\u06D6-\u06ED]+$/.test(w)));
    for (const q of shuffleArr(questions)) {
      if (wordBlanks.length >= 3) break;
      const words = (q.quranicText ?? "").split(/\s+/).filter((w) => w.length >= 2 && !/^[\u06D6-\u06ED]+$/.test(w));
      if (words.length < 3) continue;
      const gapIdx = Math.floor(words.length / 2);
      const missing = words[gapIdx];
      const dist = shuffleArr([...new Set(arabicPool.filter((w) => w !== missing))]).slice(0, 3);
      if (dist.length < 3) continue;
      const opts = shuffleArr([missing, ...dist]);
      wordBlanks.push({
        id: `wb-${q.id}`,
        topicSlug: q.topicSlug,
        category: q.category,
        difficulty: q.difficulty,
        prompt: lang === "ar" ? "اسحب الكلمة العربية الناقصة لإكمال الآية:" : lang === "fr" ? "Glissez le mot arabe manquant pour compléter le verset :" : "Drag or tap the missing Arabic word to complete this Ayah:",
        quranicText: words.map((w, i) => (i === gapIdx ? "____" : w)).join(" "),
        surahRef: q.surahRef,
        globalAyah: q.globalAyah,
        options: opts,
        correctIndex: opts.indexOf(missing),
        explanation: `${q.quranicText} — ${q.explanation}`,
      });
    }
    return shuffleArr([...base, ...wordBlanks]).slice(0, 8);
  }, [questions, lang]);
  const [idx, setIdx] = useState(0);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [placed, setPlaced] = useState<number | null>(null);
  const qStart = useRef(0);
  useEffect(() => { qStart.current = readClock(); }, []);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const q = deck[idx];
  if (!q) return null;

  function dropTile(tileIdx: number) {
    if (placed !== null) return;
    setPlaced(tileIdx);
    const ok = tileIdx === q.correctIndex;
    details.current.push({ topicSlug: q.topicSlug, ok, responseMs: readClock() - qStart.current });
    if (ok) gameSfx.correct();
    else gameSfx.wrong();
  }

  function next() {
    if (idx + 1 >= deck.length) {
      const det = details.current;
      const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 3500;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
      return;
    }
    setIdx(idx + 1);
    setPlaced(null);
    setSelectedTile(null);
    qStart.current = readClock();
  }

  return (
    <div className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-[#eff6ff] px-3 py-1 text-xs font-bold text-[#1d4ed8]">{topicName(q.topicSlug)}</span>
        <span className="text-xs font-semibold text-[#6f7c74]">{idx + 1} / {deck.length}</span>
      </div>
      <p className="mt-3 text-center text-xs font-semibold text-[#7c877f]">{t("tapOrDrag")}</p>
      <h3 className="mt-2 text-center text-base font-bold text-[#0F4C3A]">{q.prompt}</h3>
      {q.quranicText && (
        <div className="mt-4 rounded-2xl border border-[#e8dfc8] bg-[#fcf9f0] p-4 text-center">
          <p dir="rtl" lang="ar" className="nr-ar text-3xl leading-[2] text-[#0F4C3A]">{q.quranicText}</p>
          {q.surahRef && <p className="text-[11px] font-semibold text-[#9a7b43]">{q.surahRef}</p>}
          <AudioBar globalAyah={q.globalAyah} arabic={q.quranicText} />
        </div>
      )}

      {/* Drop Zone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const i = Number(e.dataTransfer.getData("text/plain"));
          if (!Number.isNaN(i)) dropTile(i);
        }}
        onClick={() => { if (selectedTile !== null) dropTile(selectedTile); }}
        className={cn(
          "mx-auto mt-5 flex min-h-[76px] max-w-lg cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed px-4 py-3 text-center text-sm font-bold transition",
          placed === null && "border-[#2563EB]/50 bg-[#eff6ff] text-[#2563EB]",
          placed !== null && placed === q.correctIndex && "border-[#16a34a] bg-[#ecfdf3] text-[#14532d]",
          placed !== null && placed !== q.correctIndex && "nr-shake border-[#dc2626] bg-[#fef2f2] text-[#991b1b]",
        )}
      >
        {placed === null ? "⬚ Drop or tap answer tile here" : q.options[placed]}
      </div>

      {/* Draggable / Tappable Answer Tiles */}
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        {q.options.map((opt, i) => (
          <button
            key={i}
            draggable={placed === null}
            disabled={placed !== null}
            onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(i)); setSelectedTile(i); }}
            onClick={() => {
              if (selectedTile === i) dropTile(i);
              else setSelectedTile(i);
            }}
            className={cn(
              "cursor-grab rounded-2xl border-2 px-4 py-3 text-sm font-semibold shadow-sm transition active:cursor-grabbing",
              selectedTile === i && placed === null ? "border-[#2563EB] bg-[#dbeafe] text-[#1e3a8a] ring-4 ring-[#bfdbfe]" : "border-[#dfe5dc] bg-white hover:border-[#0D9488]",
              placed !== null && i === q.correctIndex && "border-[#16a34a] bg-[#ecfdf3]",
              placed !== null && i !== q.correctIndex && "opacity-45",
            )}
          >
            {opt}
          </button>
        ))}
      </div>

      {placed !== null && (
        <div className="nr-pop mt-5 rounded-2xl bg-[#f4faf7] p-4">
          <p className="text-xs font-bold text-[#0F4C3A]">{placed === q.correctIndex ? `✓ ${t("correct")}` : `✕ ${t("incorrect")} — ${q.options[q.correctIndex]}`}</p>
          <p className="mt-1 text-xs leading-5 text-[#4d6259]">{q.explanation}</p>
          <div className="mt-3 flex justify-end">
            <button onClick={next} className="rounded-xl bg-[#0F4C3A] px-5 py-2 text-xs font-bold text-white">{t("next")} →</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── GAME 5: TAJWEED FLASHCARDS (SPACED REPETITION) ─────────────────────────

export function FlashcardsGame({ questions, onFinish }: CoreGameProps) {
  const { t, profile, updateProfile, topicName } = useQg();
  const srs = profile.flashcardSrs ?? {};
  const [filterMode, setFilterMode] = useState<"due" | "all">("due");
  const masteredCount = questions.filter((q) => srs[q.id]?.mastered).length;
  const unmasteredCount = Math.max(0, questions.length - masteredCount);

  const buildDeck = (mode: "due" | "all") => {
    const sorted = [...questions].sort((a, b) => Number(Boolean(srs[a.id]?.mastered)) - Number(Boolean(srs[b.id]?.mastered)));
    if (mode === "due") {
      const dueOnly = sorted.filter((q) => !srs[q.id]?.mastered);
      return (dueOnly.length ? dueOnly : sorted).slice(0, 8);
    }
    return sorted.slice(0, 10);
  };

  const [queue, setQueue] = useState(() => buildDeck("due"));
  const [flipped, setFlipped] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const card = queue[0];

  if (!card) return null;

  async function rate(level: "again" | "hard" | "mastered") {
    const ok = level === "mastered";
    details.current.push({ topicSlug: card.topicSlug, ok, responseMs: 3000 });
    void updateProfile("flashcard-srs", { cardId: card.id, rating: level });
    if (ok) gameSfx.correct();
    else gameSfx.step();

    const rest = queue.slice(1);
    // Repeat difficult cards within the same study deck!
    const nextQueue = level === "again" && details.current.length < 14 ? [...rest, card] : rest;
    setDoneCount((d) => d + 1);
    setFlipped(false);
    if (!nextQueue.length) {
      const det = details.current;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: 3000, details: det });
      return;
    }
    setQueue(nextQueue);
  }

  const cardStatus = srs[card.id];

  return (
    <div className="mx-auto max-w-xl space-y-4 text-center">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3 text-xs font-semibold text-[#52665c] shadow-sm ring-1 ring-[#e2e7df]">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[#dcfce7] px-2.5 py-0.5 text-[11px] font-bold text-[#166534]">✓ {t("flashMasteredCount")}: {masteredCount}</span>
          <span className="rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400e]">↻ {t("flashUnmasteredCount")}: {unmasteredCount}</span>
        </div>
        <div className="flex gap-1">
          {(["due", "all"] as const).map((m) => (
            <button
              key={m}
              onClick={() => { setFilterMode(m); setQueue(buildDeck(m)); setFlipped(false); }}
              className={cn("rounded-full px-2.5 py-1 text-[10px] font-bold", filterMode === m ? "bg-[#0F4C3A] text-white" : "bg-[#eef2ee] text-[#52665c]")}
            >
              {m === "due" ? t("flashDue") : t("flashAll")}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between text-xs font-semibold text-[#52665c]">
        <span>{topicName(card.topicSlug)}</span>
        <span>{doneCount} reviewed · {queue.length} left {cardStatus?.nextDue ? `· Next: ${cardStatus.nextDue}` : ""}</span>
      </div>
      <div
        onClick={() => { setFlipped(!flipped); gameSfx.tick(); }}
        className={cn(
          "cursor-pointer rounded-[28px] border-2 p-7 shadow-md transition-all duration-300",
          flipped ? "border-[#D99B26] bg-[#fffdf5]" : "border-[#0F4C3A]/20 bg-white hover:border-[#0D9488]",
        )}
      >
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#9a7b43]">
          <span>{flipped ? t("explanation") : t("flipCard")}</span>
          {cardStatus && <span className="rounded-full bg-[#e6f4ef] px-2 py-0.5 text-[#0F4C3A]">SRS Box {cardStatus.box}</span>}
        </div>
        {!flipped ? (
          <div className="py-6">
            <h3 className="text-base font-bold text-[#0F4C3A] sm:text-lg">{card.prompt}</h3>
            {card.quranicText && <p dir="rtl" lang="ar" className="nr-ar mt-5 text-4xl leading-[2] text-[#0F4C3A]">{card.quranicText}</p>}
            {card.surahRef && <p className="mt-2 text-xs text-[#9a7b43]">{card.surahRef}</p>}
            <AudioBar globalAyah={card.globalAyah} arabic={card.quranicText} />
          </div>
        ) : (
          <div className="nr-pop py-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0D9488]">Answer</p>
            <p className="mt-2 font-display text-2xl text-[#0F4C3A]">{card.options[card.correctIndex]}</p>
            <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-[#4d6259]">{card.explanation}</p>
            {card.quranicText && <p dir="rtl" lang="ar" className="nr-ar mt-4 text-2xl text-[#0F4C3A]">{card.quranicText}</p>}
          </div>
        )}
      </div>

      {flipped && (
        <div className="grid grid-cols-3 gap-2.5">
          <button onClick={() => void rate("again")} className="rounded-2xl border border-[#fecaca] bg-[#fef2f2] py-3 text-xs font-bold text-[#b91c1c] hover:bg-[#fee2e2]"><RotateCcw size={14} className="mx-auto mb-1" />{t("srsAgain")}</button>
          <button onClick={() => void rate("hard")} className="rounded-2xl border border-[#fde68a] bg-[#fffbeb] py-3 text-xs font-bold text-[#b45309] hover:bg-[#fef3c7]">{t("srsHard")}</button>
          <button onClick={() => void rate("mastered")} className="rounded-2xl bg-[#0F4C3A] py-3 text-xs font-bold text-white hover:bg-[#155e49]"><Check size={14} className="mx-auto mb-1" />{t("srsMastered")}</button>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── GAME 11: MADD MEASURE ─────────────────────────

const MADD_TYPES: { id: "tabii" | "muttasil" | "munfasil" | "lazim" | "arid"; en: string; fr: string; ar: string }[] = [
  { id: "tabii", en: "Madd Tabii", fr: "Madd Tabî'î", ar: "مد طبيعي" },
  { id: "muttasil", en: "Madd Muttasil", fr: "Madd Muttasil", ar: "مد متصل" },
  { id: "munfasil", en: "Madd Munfasil", fr: "Madd Munfasil", ar: "مد منفصل" },
  { id: "arid", en: "Madd Arid Lissukun", fr: "Madd 'Ârid", ar: "مد عارض للسكون" },
  { id: "lazim", en: "Madd Lazim", fr: "Madd Lâzim", ar: "مد لازم" },
];

export function MaddMeasureGame({ difficulty, onFinish }: CoreGameProps) {
  const { t, lang } = useQg();
  const deck = useMemo(() => shuffleArr(MADD_ITEMS.filter((m) => m.difficulty <= Math.max(2, difficulty))).slice(0, 7), [difficulty]);
  const [idx, setIdx] = useState(0);
  const [pickedType, setPickedType] = useState<string | null>(null);
  const [pickedCount, setPickedCount] = useState<number | null>(null);
  const [beat, setBeat] = useState(0);
  const [checked, setChecked] = useState<boolean | null>(null);
  const qStart = useRef(0);
  useEffect(() => { qStart.current = readClock(); }, []);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const item = deck[idx];

  // Visual rhythmic beat pulse when a harakat count is picked
  useEffect(() => {
    if (!pickedCount) return;
    let current = 0;
    const timer = window.setInterval(() => {
      current = (current % pickedCount) + 1;
      setBeat(current);
    }, 450);
    return () => window.clearInterval(timer);
  }, [pickedCount]);

  if (!item) return null;

  function check() {
    if (!pickedType || !pickedCount || checked !== null) return;
    const ok = pickedType === item.maddType && item.counts.includes(pickedCount);
    setChecked(ok);
    details.current.push({ topicSlug: "madd", ok, responseMs: readClock() - qStart.current });
    if (ok) gameSfx.correct();
    else gameSfx.wrong();
  }

  function next() {
    if (idx + 1 >= deck.length) {
      const det = details.current;
      const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 4500;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
      return;
    }
    setIdx(idx + 1);
    setPickedType(null);
    setPickedCount(null);
    setBeat(0);
    setChecked(null);
    qStart.current = readClock();
  }

  const note = lang === "ar" ? item.noteAr : lang === "fr" ? item.noteFr : item.noteEn;

  return (
    <div className="space-y-5 rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-[#ccfbf1] px-3 py-1 text-xs font-bold text-[#0f766e]">〰️ Madd Measure · {idx + 1}/{deck.length}</span>
        <span className="text-xs font-semibold text-[#9a7b43]">{item.surahRef}</span>
      </div>
      <div className="rounded-2xl border border-[#e8dfc8] bg-[#fcf9f0] p-5 text-center">
        <p dir="rtl" lang="ar" className="nr-ar text-4xl font-bold text-[#0F4C3A]">{item.word}</p>
        <p dir="rtl" lang="ar" className="nr-ar mt-2 text-xl text-[#52665c]">{item.ayah}</p>
        <AudioBar globalAyah={item.globalAyah} arabic={item.ayah} />
      </div>

      <div>
        <p className="mb-2 text-xs font-bold text-[#0F4C3A]">{t("maddStep1")}</p>
        <div className="flex flex-wrap gap-2">
          {MADD_TYPES.map((mt) => (
            <button
              key={mt.id}
              disabled={checked !== null}
              onClick={() => { setPickedType(mt.id); gameSfx.step(); }}
              className={cn(
                "rounded-xl border-2 px-3.5 py-2 text-xs font-semibold transition",
                pickedType === mt.id ? "border-[#0D9488] bg-[#ccfbf1] text-[#115e59]" : "border-[#e2e7df] bg-white hover:border-[#0D9488]",
              )}
            >
              {lang === "ar" ? mt.ar : lang === "fr" ? mt.fr : mt.en}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold text-[#0F4C3A]">{t("maddStep2")}</p>
        <div className="grid grid-cols-4 gap-2.5">
          {[2, 4, 5, 6].map((cnt) => (
            <button
              key={cnt}
              disabled={checked !== null}
              onClick={() => { setBeat(0); setPickedCount(cnt); gameSfx.tick(); }}
              className={cn(
                "rounded-2xl border-2 py-3 text-center transition",
                pickedCount === cnt ? "border-[#D99B26] bg-[#fef3c7] text-[#92400e]" : "border-[#e2e7df] bg-white hover:border-[#D99B26]",
              )}
            >
              <span className="block font-display text-2xl">{cnt}</span>
              <span className="text-[10px] font-semibold">harakat</span>
            </button>
          ))}
        </div>
        {/* Visual duration beat indicator */}
        <div className="mt-4 flex items-center justify-center gap-2 rounded-2xl bg-[#f4f7f5] p-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6f7c74]">{t("maddPulse")}:</span>
          {Array.from({ length: 6 }, (_, i) => {
            const active = pickedCount ? i < pickedCount : false;
            const pulsing = beat === i + 1;
            return (
              <span
                key={i}
                className={cn(
                  "h-4 w-7 rounded-full transition-all duration-200",
                  pulsing ? "scale-125 bg-[#D99B26] shadow-md" : active ? "bg-[#0D9488]" : "bg-[#dce3de]",
                )}
              />
            );
          })}
        </div>
      </div>

      {checked === null ? (
        <div className="flex justify-end">
          <button
            disabled={!pickedType || !pickedCount}
            onClick={check}
            className="rounded-2xl bg-[#0F4C3A] px-6 py-3 text-sm font-bold text-white disabled:opacity-45"
          >
            {t("maddCheck")}
          </button>
        </div>
      ) : (
        <div className={cn("nr-pop rounded-2xl p-4", checked ? "bg-[#ecfdf3] text-[#14532d]" : "bg-[#fef2f2] text-[#991b1b]")}>
          <p className="text-xs font-bold">{checked ? `✓ ${t("correct")}` : `✕ ${t("incorrect")} — ${item.maddType.toUpperCase()} (${item.counts.join(" / ")} harakat)`}</p>
          <p className="mt-1 text-xs leading-5">{note}</p>
          <div className="mt-3 flex justify-end">
            <button onClick={next} className="rounded-xl bg-[#0F4C3A] px-5 py-2 text-xs font-bold text-white">{t("next")} →</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── GAME 12: QALQALAH SORT ─────────────────────────

export function QalqalahSortGame({ difficulty, onFinish }: CoreGameProps) {
  const { t, lang } = useQg();
  const deck = useMemo(() => shuffleArr(QALQALAH_ITEMS.filter((q) => q.difficulty <= Math.max(2, difficulty))).slice(0, 8), [difficulty]);
  const [idx, setIdx] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; picked: string } | null>(null);
  const qStart = useRef(0);
  useEffect(() => { qStart.current = readClock(); }, []);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const item = deck[idx];
  if (!item) return null;

  function sortInto(bin: "sughra" | "kubra" | "none") {
    if (result !== null) return;
    const ok = bin === item.kind;
    setResult({ ok, picked: bin });
    details.current.push({ topicSlug: "qalqalah", ok, responseMs: readClock() - qStart.current });
    if (ok) gameSfx.correct();
    else gameSfx.wrong();
  }

  function next() {
    if (idx + 1 >= deck.length) {
      const det = details.current;
      const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 3200;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
      return;
    }
    setIdx(idx + 1);
    setResult(null);
    qStart.current = readClock();
  }

  const note = lang === "ar" ? item.noteAr : lang === "fr" ? item.noteFr : item.noteEn;

  return (
    <div className="space-y-5 rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold text-[#7C3AED]">قُطْبُ جَدٍّ:</span>
          {["ق", "ط", "ب", "ج", "د"].map((l) => (
            <span key={l} className="nr-ar grid h-8 w-8 place-items-center rounded-lg bg-[#f3e8ff] text-lg font-bold text-[#6d28d9]">{l}</span>
          ))}
        </div>
        <span className="text-xs font-semibold text-[#6f7c74]">{idx + 1} / {deck.length}</span>
      </div>

      {/* Draggable Card */}
      <div
        draggable={result === null}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", item.id)}
        className="mx-auto max-w-md cursor-grab rounded-3xl border-2 border-[#e8dfc8] bg-[#fcf9f0] p-6 text-center shadow-sm active:cursor-grabbing"
      >
        <p dir="rtl" lang="ar" className="nr-ar text-5xl font-bold text-[#0F4C3A]">{item.word}</p>
        <p className="mt-2 text-xs font-semibold text-[#9a7b43]">{item.surahRef}</p>
        <AudioBar globalAyah={item.globalAyah} arabic={item.word} />
      </div>

      {/* 3 Drop Baskets */}
      <div className="grid gap-3 sm:grid-cols-3">
        {([
          { id: "sughra" as const, label: t("qalqSughra"), color: "border-[#0D9488] bg-[#f0fdfa] text-[#115e59]" },
          { id: "kubra" as const, label: t("qalqKubra"), color: "border-[#7C3AED] bg-[#faf5ff] text-[#6b21a8]" },
          { id: "none" as const, label: t("qalqNone"), color: "border-[#94a3b8] bg-[#f8fafc] text-[#334155]" },
        ]).map((bin) => (
          <button
            key={bin.id}
            disabled={result !== null}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); sortInto(bin.id); }}
            onClick={() => sortInto(bin.id)}
            className={cn(
              "min-h-[96px] rounded-2xl border-2 border-dashed p-4 text-center text-xs font-bold transition hover:scale-[1.02]",
              bin.color,
              result && item.kind === bin.id && "!border-solid !border-[#16a34a] !bg-[#ecfdf3]",
              result && result.picked === bin.id && !result.ok && "nr-shake !border-[#dc2626] !bg-[#fef2f2]",
            )}
          >
            <span className="mb-1 block text-2xl">{bin.id === "sughra" ? "🔹" : bin.id === "kubra" ? "💎" : "⭕"}</span>
            {bin.label}
          </button>
        ))}
      </div>

      {result && (
        <div className="nr-pop rounded-2xl bg-[#f4faf7] p-4">
          <p className="text-xs font-bold text-[#0F4C3A]">{result.ok ? `✓ ${t("correct")}` : `✕ ${t("incorrect")}`}</p>
          <p className="mt-1 text-xs leading-5 text-[#4d6259]">{note}</p>
          <div className="mt-3 flex justify-end">
            <button onClick={next} className="rounded-xl bg-[#0F4C3A] px-5 py-2 text-xs font-bold text-white">{t("next")} →</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── GAME 13: TAJWEED LAB (DISCOVERY + PRACTICE) ─────────────────────────

const LAB_TRIGGERS: { id: LabTrigger; symbol: string; en: string; fr: string; ar: string }[] = [
  { id: "noon-sakinah", symbol: "نْ", en: "Noon Sakinah", fr: "Nûn Sâkinah", ar: "نون ساكنة" },
  { id: "tanween", symbol: "ـًـٍـٌ", en: "Tanween", fr: "Tanwîn", ar: "تنوين" },
  { id: "meem-sakinah", symbol: "مْ", en: "Meem Sakinah", fr: "Mîm Sâkinah", ar: "ميم ساكنة" },
  { id: "madd-alif", symbol: "ـَا", en: "Madd Alif", fr: "Madd Alif", ar: "ألف مدية" },
  { id: "qalqalah-stop", symbol: "ـْ", en: "Stopping Sukoon", fr: "Arrêt Sukûn", ar: "سكون الوقف" },
];

const LAB_LETTERS = ["ء", "ه", "ع", "ح", "غ", "خ", "ب", "ت", "ج", "د", "ر", "س", "ش", "ص", "ط", "ق", "ك", "ل", "م", "ن", "و", "ي"];

export function TajweedLabGame({ questions, onFinish }: CoreGameProps) {
  const { t, lang } = useQg();
  const [trigger, setTrigger] = useState<LabTrigger>("noon-sakinah");
  const [letter, setLetter] = useState("ب");
  const [discoveries, setDiscoveries] = useState<Set<string>>(() => new Set(["noon-sakinah:ب"]));
  const [quizMode, setQuizMode] = useState(false);

  const discovery = evaluateTajweedLab(trigger, letter);

  function combine(nextTrigger: LabTrigger, nextLetter: string) {
    setTrigger(nextTrigger);
    setLetter(nextLetter);
    gameSfx.unlock();
    setDiscoveries((prev) => new Set([...prev, `${nextTrigger}:${nextLetter}`]));
  }

  if (quizMode) {
    return <QuickFireGame questions={questions} difficulty={1} onFinish={onFinish} />;
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
        <div className="space-y-4 rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
          <div>
            <p className="mb-2 text-xs font-bold text-[#0F4C3A]">{t("labTrigger")}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {LAB_TRIGGERS.map((tr) => (
                <button
                  key={tr.id}
                  onClick={() => combine(tr.id, letter)}
                  className={cn(
                    "rounded-2xl border-2 p-2.5 text-center transition",
                    trigger === tr.id ? "border-[#2563EB] bg-[#eff6ff] text-[#1e3a8a]" : "border-[#e2e7df] bg-white hover:border-[#0D9488]",
                  )}
                >
                  <span dir="rtl" className="nr-ar block text-2xl font-bold">{tr.symbol}</span>
                  <span className="text-[10px] font-semibold">{lang === "ar" ? tr.ar : lang === "fr" ? tr.fr : tr.en}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-bold text-[#0F4C3A]">{t("labFollow")}</p>
            <div dir="rtl" className="grid grid-cols-6 gap-2 sm:grid-cols-8">
              {LAB_LETTERS.map((ch) => (
                <button
                  key={ch}
                  onClick={() => combine(trigger, ch)}
                  className={cn(
                    "nr-ar grid h-11 place-items-center rounded-xl border-2 text-2xl font-bold transition",
                    letter === ch ? "border-[#0D9488] bg-[#ccfbf1] text-[#0f766e] scale-105" : "border-[#e2e7df] bg-[#fafbf8] hover:border-[#0D9488]",
                  )}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Reaction Chamber Result */}
        <div className="flex flex-col justify-between rounded-3xl bg-gradient-to-br from-[#0F4C3A] via-[#115e59] to-[#1e3a8a] p-6 text-white shadow-lg">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-[#E2B54A]"><FlaskConical size={13} /> {t("labDiscovery")}</span>
              <span className="text-xs text-white/70">{discoveries.size} tested</span>
            </div>
            <div dir="rtl" className="mt-5 flex items-center justify-center gap-4 rounded-2xl bg-white/10 py-4">
              <span className="nr-ar text-4xl font-bold text-[#E2B54A]">{LAB_TRIGGERS.find((x) => x.id === trigger)?.symbol}</span>
              <span className="text-xl text-white/60">+</span>
              <span className="nr-ar text-4xl font-bold text-[#5eead4]">{letter}</span>
            </div>
            <h3 className="mt-5 font-display text-2xl text-[#fef3c7]">
              {lang === "ar" ? discovery.ruleAr : lang === "fr" ? discovery.ruleFr : discovery.ruleEn}
            </h3>
            {discovery.counts && <span className="mt-2 inline-block rounded-full bg-[#E2B54A]/20 px-3 py-0.5 text-xs font-bold text-[#fef3c7]">{discovery.counts}</span>}
            <p className="mt-3 text-xs leading-6 text-white/85">
              {lang === "ar" ? discovery.explainAr : lang === "fr" ? discovery.explainFr : discovery.explainEn}
            </p>
            <div className="mt-4 rounded-2xl bg-white/10 p-4 text-center">
              <p dir="rtl" lang="ar" className="nr-ar text-2xl leading-[2] text-white">{discovery.exampleArabic}</p>
              <p className="text-[11px] text-[#E2B54A]">{discovery.surahRef}</p>
              <AudioBar globalAyah={discovery.globalAyah} arabic={discovery.exampleArabic} />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button
              onClick={() => setQuizMode(true)}
              className="flex-1 rounded-2xl bg-[#E2B54A] py-3 text-xs font-bold text-[#0F4C3A] shadow hover:bg-[#eab308]"
            >
              {t("labPractice")} →
            </button>
            <button
              onClick={() => onFinish({ questionsTotal: Math.max(4, discoveries.size), correctCount: Math.max(4, discoveries.size), avgResponseMs: 3000, details: [{ topicSlug: discovery.topicSlug, ok: true }] })}
              className="rounded-2xl bg-white/15 px-4 py-3 text-xs font-semibold text-white hover:bg-white/25"
            >
              {t("finish")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
