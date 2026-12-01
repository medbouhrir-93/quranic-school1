"use client";

// Read wall-clock time only from gameplay callbacks, never during React render.
function readEventTime(): number { return Date.now(); }

import { completionPercent } from "@/lib/school-progress";

import { useEffect, useMemo, useRef, useState } from "react";
import { Award, RotateCcw, Sparkles, Star, Volume2, VolumeX, X } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { cn } from "@/lib/utils";
import { gameSfx } from "@/lib/game-sound";
import { getGameDef, SEED_QUESTIONS } from "@/lib/qg-curriculum";
import { buildHifzQuestions, shuffleArr, type PlayableQuestion } from "@/lib/qg-hifz";
import type { QgCustomGame, QgQuestion } from "@/lib/types";
import { GeometricPattern, useQg, type SaveSessionOutcome } from "./art";
import {
  FillBlankGame, FlashcardsGame, MaddMeasureGame, MillionaireGame, QalqalahSortGame,
  QuickFireGame, SpinWheelGame, TajweedLabGame, type EngineFinishPayload,
} from "./core-games";
import {
  BrickBreakerGame, TajweedBirdsGame, TajweedChaseGame, TajweedMazeGame, TajweedTurboGame,
} from "./arcade-games";
import {
  CompleteTheSurahGame, ContinueAyahGame, QuranAdventureGame, QuranEmpireGame, RecitationChallengeGame, SurahOrderGame,
} from "./world-and-hifz";

export type LaunchGameConfig = {
  gameKey: string;
  topicSlug?: string;
  difficulty?: number;
  customGame?: QgCustomGame;
};

export function GameEngineModal({ launch, onClose }: { launch: LaunchGameConfig; onClose: () => void }) {
  const { data } = useSchool();
  const { lang, t, muted, toggleMute, gameTitle, saveSession, staff, student } = useQg();
  const gameDef = getGameDef(launch.customGame?.templateId ?? launch.gameKey);
  const [difficulty, setDifficulty] = useState(launch.customGame?.difficulty ?? launch.difficulty ?? gameDef.difficulty);
  const [runId, setRunId] = useState(0);
  const [summary, setSummary] = useState<{ payload: EngineFinishPayload; saved: SaveSessionOutcome } | null>(null);
  const startedAt = useRef(0);
  useEffect(() => { startedAt.current = Date.now(); }, []);

  // Build localized question pool from custom game, student Hifz record, or centralized verified bank
  const questions = useMemo<PlayableQuestion[]>(() => {
    if (launch.customGame && launch.customGame.questions.length) {
      return launch.customGame.questions.map((q) => ({
        id: q.id, topicSlug: q.topicSlug, category: launch.customGame!.category, difficulty: q.difficulty,
        prompt: q.prompt, quranicText: q.quranicText, surahRef: q.surahRef, globalAyah: q.globalAyah,
        options: q.options, correctIndex: q.correctIndex, explanation: q.explanation,
        audioData: q.audioData ?? null, imageUrl: q.imageUrl ?? null,
      }));
    }

    const myMems = data.memorizations.filter((m) => m.studentId === student.id);
    const myRevs = data.revisions.filter((r) => r.studentId === student.id);
    if (["hifz-continue", "hifz-missing", "hifz-complete", "morajaa-challenge"].includes(launch.gameKey)) {
      return buildHifzQuestions(launch.gameKey as "hifz-continue", myMems, myRevs, lang, 8);
    }

    const bank: QgQuestion[] = data.qgQuestions.length
      ? data.qgQuestions.filter((q) => q.verified)
      : SEED_QUESTIONS.map((q, idx) => ({
          ...q, id: idx + 1, quranicText: q.quranicText ?? null, surahRef: q.surahRef ?? null, globalAyah: q.globalAyah ?? null,
          meta: q.meta ?? {}, verified: true, createdBy: null, approvedBy: null, createdAt: "",
        }));

    let filtered = bank;
    if (launch.topicSlug && launch.topicSlug !== "all") {
      const byTopic = bank.filter((q) => q.topicSlug === launch.topicSlug);
      if (byTopic.length >= 4) filtered = byTopic;
    } else if (launch.gameKey === "quran-trivia") {
      const byKnowledge = bank.filter((q) => q.category === "knowledge");
      if (byKnowledge.length >= 4) filtered = byKnowledge;
    } else if (launch.gameKey === "letters-reading") {
      const byLetters = bank.filter((q) => q.topicSlug === "makharij" || q.category === "letters");
      if (byLetters.length >= 3) filtered = byLetters;
    }

    return shuffleArr(filtered).map((q) => ({
      id: `db-${q.id}`,
      topicSlug: q.topicSlug,
      category: q.category,
      difficulty: q.difficulty,
      prompt: lang === "ar" ? q.promptAr : lang === "fr" ? q.promptFr : q.promptEn,
      quranicText: q.quranicText ?? undefined,
      surahRef: q.surahRef ?? undefined,
      globalAyah: q.globalAyah ?? null,
      options: q.options.map((o) => (lang === "ar" ? o.ar : lang === "fr" ? o.fr : o.en)),
      correctIndex: q.correctIndex,
      explanation: lang === "ar" ? q.explanationAr : lang === "fr" ? q.explanationFr : q.explanationEn,
      meta: q.meta,
    }));
  }, [launch, data.qgQuestions, data.memorizations, data.revisions, student.id, lang]);

  async function handleFinish(payload: EngineFinishPayload & { adventureStage?: number }) {
    gameSfx.win();
    const durationSec = Math.max(5, Math.round((readEventTime() - startedAt.current) / 1000));
    const saved = await saveSession({
      gameKey: launch.gameKey,
      customGameId: launch.customGame?.id ?? null,
      category: launch.customGame?.category ?? gameDef.category,
      topicSlug: launch.topicSlug ?? launch.customGame?.topicSlugs?.[0] ?? gameDef.defaultTopic,
      difficulty,
      questionsTotal: payload.questionsTotal,
      correctCount: payload.correctCount,
      avgResponseMs: payload.avgResponseMs,
      durationSec,
      adventureStage: payload.adventureStage,
      details: payload.details,
    });
    setSummary({ payload, saved });
  }

  const effectiveKey = launch.customGame ? launch.customGame.templateId : launch.gameKey;
  const headerTitle = launch.customGame ? launch.customGame.title : gameTitle(gameDef);
  const accuracy = summary ? completionPercent(summary.payload.correctCount, summary.payload.questionsTotal) : 0;
  const stars = accuracy >= 90 ? 3 : accuracy >= 70 ? 2 : accuracy >= 45 ? 1 : 0;

  return (
    <div className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-[#F7F5EE]">
      <div className="relative overflow-hidden border-b border-[#e3e7de] bg-gradient-to-r from-[#0F4C3A] to-[#0D9488] px-4 py-3 text-white shadow">
        <GeometricPattern opacity={0.12} />
        <div className="relative mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={onClose} aria-label={t("close")} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 text-white hover:bg-white/25"><X size={18} /></button>
            <div className="min-w-0">
              <h2 className="truncate font-display text-xl leading-tight">{headerTitle}</h2>
              <p className="truncate text-[11px] text-white/75">
                {launch.customGame?.instructions || (lang === "ar" ? gameDef.objectiveAr : lang === "fr" ? gameDef.objectiveFr : gameDef.objectiveEn)}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!summary && !["quran-empire", "quran-adventure"].includes(effectiveKey) && (
              <div className="hidden items-center gap-1 rounded-full bg-white/10 p-1 sm:flex">
                {[1, 2, 3].map((d) => (
                  <button
                    key={d}
                    onClick={() => { setDifficulty(d); setRunId((r) => r + 1); }}
                    className={cn("rounded-full px-2.5 py-1 text-[10px] font-bold transition", difficulty === d ? "bg-[#E2B54A] text-[#0F4C3A]" : "text-white/80 hover:bg-white/10")}
                  >
                    {t(`d${d}`)}
                  </button>
                ))}
              </div>
            )}
            <button onClick={toggleMute} aria-label={muted ? t("unmute") : t("mute")} className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 hover:bg-white/25">
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        {staff && !summary && (
          <div className="mb-4 rounded-2xl border border-[#fde68a] bg-[#fffbeb] px-4 py-2.5 text-xs font-medium text-[#92400e]">
            {t("previewOnly")}
          </div>
        )}

        {summary ? (
          <div className="nr-pop mx-auto max-w-lg rounded-3xl border border-[#e3e8df] bg-white p-8 text-center shadow-xl">
            <div className="flex justify-center gap-2">
              {[1, 2, 3].map((n) => <Star key={n} size={46} className={n <= stars ? "fill-[#E2B54A] text-[#E2B54A]" : "text-[#dce3de]"} />)}
            </div>
            <p className="mt-4 font-display text-5xl text-[#0F4C3A]">{accuracy}%</p>
            <p className="mt-1 text-sm font-semibold text-[#52665c]">
              {summary.payload.correctCount} / {summary.payload.questionsTotal} {t("accuracy")} · {(summary.payload.avgResponseMs / 1000).toFixed(1)}s {t("avgTime")}
            </p>

            {summary.saved.saved && summary.saved.session ? (
              <div className="mt-5 space-y-2.5">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#e6f4ef] px-4 py-2 text-sm font-bold text-[#0F4C3A]">
                  <Sparkles size={15} className="text-[#D99B26]" /> +{summary.saved.session.xpEarned} {t("xp")} · {t("savedProfile")}
                </div>
                {summary.saved.resourcesGained && (
                  <p className="text-xs font-semibold text-[#9a7b43]">
                    Quran Empire Earned: 📜 +{summary.saved.resourcesGained.scrolls} · 🪙 +{summary.saved.resourcesGained.gold} · 💎 +{summary.saved.resourcesGained.gems}
                  </p>
                )}
                {summary.saved.achievements?.map((badge) => (
                  <div key={badge.id} className="flex items-center justify-center gap-2 rounded-2xl border border-[#fde68a] bg-[#fffbeb] p-3 text-xs font-bold text-[#92400e]">
                    <Award size={16} /> New Achievement Unlocked: {badge.title} (+{badge.points} XP)
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-full bg-[#f1f5f2] px-4 py-2 text-xs text-[#66776d]">{t("previewOnly")}</p>
            )}

            <div className="mt-7 flex justify-center gap-3">
              <button onClick={onClose} className="rounded-2xl border border-[#dfe5dc] bg-white px-5 py-3 text-sm font-semibold text-[#0F4C3A] hover:bg-[#f4f7f1]">{t("finish")}</button>
              <button
                onClick={() => { startedAt.current = Date.now(); setSummary(null); setRunId((r) => r + 1); }}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#0F4C3A] px-6 py-3 text-sm font-bold text-white shadow hover:bg-[#155e49]"
              >
                <RotateCcw size={15} /> {t("playAgain")}
              </button>
            </div>
          </div>
        ) : (
          <div key={runId}>
            {effectiveKey === "spin-wheel" && <SpinWheelGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {(effectiveKey === "quick-fire" || effectiveKey === "letters-reading" || effectiveKey === "quran-trivia" || effectiveKey === "hifz-missing" || effectiveKey === "morajaa-challenge") && (
              <QuickFireGame questions={questions} difficulty={difficulty} teamMode={launch.customGame?.teamMode} onFinish={handleFinish} />
            )}
            {effectiveKey === "hifz-continue" && <ContinueAyahGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "hifz-complete" && <CompleteTheSurahGame difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "millionaire" && <MillionaireGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "fill-blank" && <FillBlankGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "flashcards" && <FlashcardsGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "birds" && <TajweedBirdsGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "turbo" && <TajweedTurboGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "maze" && <TajweedMazeGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "brick-breaker" && <BrickBreakerGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "chase" && <TajweedChaseGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "madd-measure" && <MaddMeasureGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "qalqalah-sort" && <QalqalahSortGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "tajweed-lab" && <TajweedLabGame questions={questions} difficulty={difficulty} onFinish={handleFinish} />}
            {effectiveKey === "quran-empire" && <QuranEmpireGame onFinish={handleFinish} />}
            {effectiveKey === "quran-adventure" && <QuranAdventureGame allQuestions={questions} onFinish={handleFinish} />}
            {effectiveKey === "hifz-order" && <SurahOrderGame onFinish={handleFinish} />}
            {effectiveKey === "hifz-recitation" && <RecitationChallengeGame onFinish={handleFinish} />}
          </div>
        )}
      </main>
    </div>
  );
}
