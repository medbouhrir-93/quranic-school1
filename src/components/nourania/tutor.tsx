"use client";

import { useMemo, useState } from "react";
import { useSchool } from "@/components/school-context";
import { cn, formatDate } from "@/lib/utils";
import { LESSONS, SIMILAR, findItem, levelOf, type GameType, type Item } from "@/lib/nourania";
import { gameIcon, gameName, lessonTitle } from "@/lib/nourania-i18n";
import { SKILL_KEYS, mixups, pronunciationTrend, recommendations, skillMastery, weakItems, xpOf, type Recommendation } from "@/lib/nourania-stats";
import { Ar, ItemCard, ListenButton, timeOf, useNr } from "./shared";
import { speechEngine } from "./listen";
import type { GameConfig } from "./games";

type Play = (config: GameConfig) => void;
const card = "rounded-3xl border border-[#e4e8e0] bg-white p-5 shadow-sm";
const PAIRS: [string, string][] = [["ت", "ط"], ["ث", "س"], ["س", "ص"], ["ذ", "ز"], ["ز", "ظ"], ["د", "ض"], ["ح", "ه"], ["خ", "غ"], ["ق", "ك"], ["ع", "ء"]];

function useRecommended(onPlay: Play) {
  const { data } = useSchool();
  const { t, lang, student, items, canPlay } = useNr();
  const list = useMemo(() => recommendations(data.nouraniaMastery, student.id).filter((entry) => canPlay(entry.lessonId)), [data.nouraniaMastery, student.id, canPlay]);
  const start = (entry: Recommendation) => onPlay({ gameType: entry.gameType, lessonId: entry.lessonId, pool: items(entry.lessonId), focus: entry.focus, difficulty: 2, count: 8, title: `${t("lesson")} ${entry.lessonId} · ${lessonTitle(lang, entry.lessonId)}`, mode: entry.gameType === "speak" ? "tutor" : "solo" });
  return { list, start };
}

function RecommendedCards({ onPlay }: { onPlay: Play }) {
  const { t, lang } = useNr();
  const { list, start } = useRecommended(onPlay);
  if (!list.length) return <p className="text-sm text-[#7c877f]">{t("tutor.noWeak")}</p>;
  return <div className="grid gap-3 sm:grid-cols-3">{list.map((entry, index) => <button key={index} onClick={() => start(entry)} className="rounded-2xl border border-[#e4e8e0] bg-[#fbfcf9] p-4 text-start transition hover:-translate-y-0.5 hover:shadow-md">
    <span className="text-2xl">{gameIcon(entry.gameType)}</span>
    <span className="mt-1 block text-sm font-semibold">{gameName(lang, entry.gameType)}</span>
    <span className="block text-[11px] text-[#7c877f]">{t("lesson")} {entry.lessonId} · {t(`sk.${entry.skill}`)}</span>
    <span dir="rtl" className="mt-2 flex flex-wrap gap-1.5">{entry.focus.slice(0, 5).map((text) => <span key={text} className="rounded-lg bg-[#fbeeea] px-1.5"><Ar size={22}>{text}</Ar></span>)}</span>
  </button>)}</div>;
}

export function TutorTab({ onPlay }: { onPlay: Play }) {
  const { data } = useSchool();
  const { t, lang, student, items, canPlay, staff } = useNr();
  const playable = LESSONS.filter((lesson) => canPlay(lesson.id));
  const [lessonId, setLessonId] = useState(playable[0]?.id ?? 1);
  const trend = useMemo(() => pronunciationTrend(data.nouraniaResults, student.id), [data.nouraniaResults, student.id]);
  const confusions = useMemo(() => mixups(data.nouraniaResults, student.id), [data.nouraniaResults, student.id]);
  const weakSpoken = useMemo(() => weakItems(data.nouraniaMastery, student.id, 40).filter((weak) => weak.spoken).map((weak) => weak.item.text), [data.nouraniaMastery, student.id]);
  if (!playable.length) return <p className={cn(card, "text-center text-sm text-[#7c877f]")}>{t("awaiting")}</p>;

  // A pair is practised on the letters themselves, or with fatha/kasra/damma once lesson 4 is open.
  const pairPool = (pair: [string, string]): { lessonId: number; pool: Item[] } => {
    const source = canPlay(4) ? 4 : 1;
    const family = source === 4 ? pair : [...new Set([...pair, ...pair.flatMap((letter) => SIMILAR[letter] ?? [])])];
    return { lessonId: source, pool: items(source).filter((item) => family.includes(item.base ?? item.text)) };
  };
  const playPair = (pair: [string, string], gameType: GameType) => {
    const { lessonId: source, pool } = pairPool(pair);
    onPlay({ gameType, lessonId: source, pool, focus: pool.filter((item) => pair.includes(item.base ?? item.text)).map((item) => item.text), difficulty: 3, count: 6, title: `${pair[0]} / ${pair[1]}`, mode: gameType === "speak" ? "tutor" : "solo" });
  };
  const engine = speechEngine();
  return <div className="space-y-5">
    <section className="rounded-3xl bg-forest-950 p-6 text-white"><h2 className="font-display text-2xl">🎓 {t("tutor.title")}</h2><p className="mt-2 max-w-2xl text-sm text-white/70">{t("tutor.intro")}</p>
      <p className="mt-3 text-[11px] text-white/50">{t(engine === "ai" ? "tutor.engineAi" : engine === "browser" ? "tutor.engineBrowser" : "tutor.engineSelf")} · {t("mic.limit")}</p></section>

    <section className={card}>
      <h3 className="font-display text-xl text-forest-950">{t("tutor.practice")}</h3>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <select value={lessonId} onChange={(event) => setLessonId(Number(event.target.value))} className="input max-w-sm">{playable.map((lesson) => <option key={lesson.id} value={lesson.id}>{t("lesson")} {lesson.id} · {lessonTitle(lang, lesson.id)}</option>)}</select>
        <button onClick={() => onPlay({ gameType: "speak", lessonId, pool: items(lessonId), focus: weakSpoken, difficulty: 1, count: 6, title: `${t("lesson")} ${lessonId} · ${lessonTitle(lang, lessonId)}`, mode: "tutor" })} className="rounded-2xl bg-forest-900 px-5 py-3 text-sm font-semibold text-white hover:bg-forest-800">🎙️ {t("tutor.startSet")}</button>
      </div>
    </section>

    <section className={card}>
      <h3 className="font-display text-xl text-forest-950">{t("tutor.similar")}</h3><p className="text-[11px] text-[#7c877f]">{t("tutor.similarIntro")}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{PAIRS.map((pair) => <div key={pair.join("")} className="rounded-2xl border border-[#e4e8e0] bg-[#fbfcf9] p-3">
        <div dir="rtl" className="grid grid-cols-2 gap-2">{pair.map((letter) => { const item = findItem(letter); return item ? <ItemCard key={letter} item={item} size={44} /> : null; })}</div>
        <div className="mt-2 flex gap-2"><button onClick={() => playPair(pair, "sound")} className="flex-1 rounded-xl bg-white px-2 py-2 text-xs font-semibold ring-1 ring-[#dfe5dc] hover:bg-[#f1f6f0]">👂 {t("listen")}</button><button onClick={() => playPair(pair, "speak")} className="flex-1 rounded-xl bg-forest-900 px-2 py-2 text-xs font-semibold text-white hover:bg-forest-800">🎙️ {t("mic.start")}</button></div>
      </div>)}</div>
    </section>

    <section className={card}><h3 className="font-display text-xl text-forest-950">{t("tutor.plan")}</h3><p className="mb-3 text-[11px] text-[#7c877f]">{t("tutor.planIntro")}{staff ? ` · ${student.name}` : ""}</p><RecommendedCards onPlay={onPlay} /></section>

    <section className={card}>
      <h3 className="font-display text-xl text-forest-950">{t("tutor.trend")}</h3>
      {trend.every((week) => week.pct === null) ? <p className="mt-2 text-sm text-[#7c877f]">{t("tutor.noTrend")}</p> : <div className="mt-4 flex h-36 items-end gap-3" dir="ltr">{trend.map((week) => <div key={week.weeksAgo} className="flex h-full flex-1 flex-col items-center justify-end">
        <span className="mb-1 text-[10px] font-semibold text-[#66776d]">{week.pct === null ? "" : `${week.pct}%`}</span>
        <div className={cn("w-full max-w-12 rounded-t-lg", week.pct === null ? "bg-[#eef0eb]" : "bg-forest-700")} style={{ height: `${week.pct === null ? 4 : Math.max(6, week.pct * 0.9)}%` }} />
        <span className="mt-1 text-[9px] text-[#9aa29b]">{week.weeksAgo === 0 ? t("compete.week") : `-${week.weeksAgo}`}</span>
      </div>)}</div>}
      {confusions.length > 0 && <div className="mt-5"><p className="mb-2 text-xs font-semibold text-[#7d5a1c]">{t("tutor.mixups")}</p><div className="flex flex-wrap gap-2">{confusions.map((entry) => <span key={entry.expected + entry.heardAs} dir="rtl" className="rounded-xl bg-[#f8efd9] px-3 py-1.5 text-sm"><span className="nr-ar text-xl">{entry.expected}</span> ← <span className="nr-ar text-xl">{entry.heardAs}</span> <span dir="ltr" className="text-xs text-[#7d5a1c]">×{entry.count}</span></span>)}</div></div>}
    </section>
  </div>;
}

export function ProgressTab({ onPlay }: { onPlay: Play }) {
  const { data } = useSchool();
  const { t, lang, student, enrolled } = useNr();
  const mastery = useMemo(() => skillMastery(data.nouraniaMastery, student.id), [data.nouraniaMastery, student.id]);
  const weak = useMemo(() => weakItems(data.nouraniaMastery, student.id, 14), [data.nouraniaMastery, student.id]);
  const xp = xpOf(data.nouraniaResults, student.id);
  const level = levelOf(xp);
  const recent = data.nouraniaResults.filter((row) => row.studentId === student.id && row.total > 0).sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt)).slice(0, 8);
  const done = data.nouraniaProgress.filter((row) => row.studentId === student.id && row.status === "done").length;
  if (!enrolled) return <p className={cn(card, "text-center text-sm text-[#7c877f]")}>{t("notEnrolledStaff")}</p>;
  return <div className="space-y-5">
    <section className="grid gap-3 sm:grid-cols-3">
      <div className={card}><p className="text-[11px] text-[#7c877f]">{student.name}</p><p className="mt-1 font-display text-3xl">{t("level")} {level.level}</p><div className="mt-3 h-2 overflow-hidden rounded-full bg-[#eef0eb]"><div className="h-full rounded-full bg-[#e2b54a]" style={{ width: `${level.progress}%` }} /></div><p className="mt-1 text-[10px] text-[#9aa29b]">{xp} / {level.next} {t("xp")}</p></div>
      <div className={card}><p className="text-[11px] text-[#7c877f]">{t("tab.learn")}</p><p className="mt-1 font-display text-3xl">{done} / 17</p><p className="mt-3 text-[10px] text-[#9aa29b]">{t("st.done")}</p></div>
      <div className={card}><p className="text-[11px] text-[#7c877f]">{t("progress.activity")}</p><p className="mt-1 font-display text-3xl">{data.nouraniaResults.filter((row) => row.studentId === student.id && row.total > 0).length}</p><p className="mt-3 text-[10px] text-[#9aa29b]">{t("tab.play")}</p></div>
    </section>
    <section className={card}><h3 className="mb-4 font-display text-xl text-forest-950">{t("progress.mastery")}</h3>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{SKILL_KEYS.map((key) => { const entry = mastery[key]; return <div key={key}><div className="flex items-baseline justify-between text-sm"><span className="font-semibold">{t(`sk.${key}`)}</span><span className="text-xs text-[#7c877f]">{entry.pct === null ? t("progress.notStarted") : `${entry.pct}% · ${entry.correct + entry.wrong} ${t("progress.answers")}`}</span></div>
        <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#eef0eb]"><div className={cn("h-full rounded-full", entry.pct === null ? "" : entry.pct >= 80 ? "bg-[#2f8a57]" : entry.pct >= 60 ? "bg-[#e2b54a]" : "bg-[#c9543f]")} style={{ width: `${entry.pct ?? 0}%` }} /></div></div>; })}</div>
    </section>
    <section className={card}><h3 className="mb-3 font-display text-xl text-forest-950">{t("progress.weak")}</h3>
      {weak.length === 0 ? <p className="text-sm text-[#7c877f]">{t("progress.noWeak")}</p> : <div dir="rtl" className="flex flex-wrap gap-2">{weak.map((entry, index) => <span key={index} className="flex items-center gap-2 rounded-2xl bg-[#fbeeea] px-3 py-1.5"><Ar size={30}>{entry.item.text}</Ar><span dir="ltr" className="text-[10px] text-[#a74c3e]">{entry.spoken ? "🎙️ " : ""}{entry.pct}%</span><ListenButton item={entry.item} className="!px-2 !py-1" /></span>)}</div>}
      <h4 className="mb-3 mt-6 text-sm font-semibold text-forest-950">{t("progress.recommended")}</h4><RecommendedCards onPlay={onPlay} />
    </section>
    <section className={card}><h3 className="mb-3 font-display text-xl text-forest-950">{t("progress.activity")}</h3>
      {recent.length === 0 ? <p className="text-sm text-[#7c877f]">{t("progress.noData")}</p> : <ul className="divide-y divide-[#edf0e9]">{recent.map((row) => <li key={row.id} className="flex items-center gap-3 py-2.5 text-sm"><span className="text-xl">{gameIcon(row.mode === "tutor" ? "tutor" : row.gameType)}</span><span className="min-w-0 flex-1"><span className="block font-semibold">{gameName(lang, row.mode === "tutor" ? "tutor" : row.gameType)}</span><span className="block text-[11px] text-[#7c877f]">{t("lesson")} {row.lessonId} · {formatDate(row.createdAt, { day: "numeric", month: "short" })}</span></span><span className={cn("font-semibold", row.score >= 70 ? "text-[#256b45]" : "text-[#a74c3e]")}>{row.score}%</span><span className="w-14 text-end text-xs text-[#7d5a1c]">+{row.xp} {t("xp")}</span></li>)}</ul>}
    </section>
  </div>;
}
