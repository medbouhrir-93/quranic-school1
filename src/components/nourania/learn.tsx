"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, Check, Lock, ShieldAlert, Star } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { cn } from "@/lib/utils";
import { GAME_TYPES, LESSONS, LETTERS, getLesson, type GameType, type Item } from "@/lib/nourania";
import { gameBlurb, gameIcon, gameName, lessonGoal, lessonTitle } from "@/lib/nourania-i18n";
import type { NouraniaAssignment } from "@/lib/types";
import { Ar, DIFFICULTIES, ItemCard, timeOf, useNr } from "./shared";
import type { GameConfig } from "./games";

type Play = (config: GameConfig) => void;
const card = "rounded-3xl border border-[#e4e8e0] bg-white p-5 shadow-sm";

function DifficultyPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useNr();
  return <div className="flex items-center gap-1.5"><span className="text-[11px] font-semibold text-[#7c877f]">{t("difficulty")}</span>{DIFFICULTIES.map((level) => <button key={level} onClick={() => onChange(level)} className={cn("rounded-full px-3 py-1.5 text-[11px] font-semibold transition", value === level ? "bg-forest-900 text-white" : "bg-white text-[#66776d] ring-1 ring-[#dfe5dc]")}>{t(`d${level}`)}</button>)}</div>;
}

export function GameGrid({ lessonId, difficulty, onPlay, onLab }: { lessonId: number; difficulty: number; onPlay: Play; onLab?: () => void }) {
  const { t, lang, items, progressOf } = useNr();
  const passed = progressOf(lessonId)?.gamesPassed ?? [];
  const pool = items(lessonId);
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
    {GAME_TYPES.map((type) => <button key={type} onClick={() => onPlay({ gameType: type, lessonId, pool, difficulty, count: 10, title: `${t("lesson")} ${lessonId} · ${lessonTitle(lang, lessonId)}` })} className="group relative rounded-2xl border border-[#e4e8e0] bg-white p-4 text-start transition hover:-translate-y-0.5 hover:border-[#b9cabd] hover:shadow-md">
      {passed.includes(type) && <span className="absolute end-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-[#2f8a57] text-white"><Check size={13} /></span>}
      <span className="text-3xl">{gameIcon(type)}</span>
      <span className="mt-2 block text-sm font-semibold text-forest-950">{gameName(lang, type)}</span>
      <span className="mt-0.5 block text-[11px] leading-4 text-[#7c877f]">{gameBlurb(lang, type)}</span>
    </button>)}
    {onLab && <button onClick={onLab} className="rounded-2xl border border-dashed border-[#bfae84] bg-[#fbf6e9] p-4 text-start transition hover:-translate-y-0.5 hover:shadow-md"><span className="text-3xl">{gameIcon("lab")}</span><span className="mt-2 block text-sm font-semibold text-forest-950">{gameName(lang, "lab")}</span><span className="mt-0.5 block text-[11px] leading-4 text-[#7c877f]">{gameBlurb(lang, "lab")}</span></button>}
  </div>;
}

/** Assignments for the active student that have no result yet since they were set. */
export function useOpenAssignments() {
  const { data } = useSchool();
  const { student } = useNr();
  return useMemo(() => data.nouraniaAssignments.filter((assignment: NouraniaAssignment) => (assignment.studentId === student.id || (assignment.classId !== null && assignment.classId === student.classId))
    && !data.nouraniaResults.some((result) => result.studentId === student.id && result.lessonId === assignment.lessonId && (!assignment.gameType || result.gameType === assignment.gameType) && (!assignment.gameId || result.gameId === assignment.gameId) && timeOf(result.createdAt) >= timeOf(assignment.createdAt))),
  [data.nouraniaAssignments, data.nouraniaResults, student.id, student.classId]);
}

export function AssignedList({ onPlay }: { onPlay: Play }) {
  const { data } = useSchool();
  const { t, lang, items, canPlay } = useNr();
  const open = useOpenAssignments();
  if (!open.length) return null;
  return <section className="rounded-3xl border border-[#ead9ae] bg-[#fdf8ea] p-5"><p className="mb-3 text-sm font-semibold text-[#7d5a1c]">📌 {t("teach.assigned")}</p><div className="space-y-2">
    {open.map((assignment) => {
      const game = assignment.gameId ? data.nouraniaGames.find((row) => row.id === assignment.gameId && row.status === "published") : undefined;
      const type = (game?.gameType ?? assignment.gameType ?? "quiz") as GameType;
      const lessonIds = game?.lessonIds.length ? game.lessonIds : [assignment.lessonId];
      const playable = lessonIds.every(canPlay);
      const pool = lessonIds.flatMap((id) => items(id));
      return <div key={assignment.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3">
        <span className="text-2xl">{gameIcon(type)}</span>
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{game?.title ?? `${t("lesson")} ${assignment.lessonId} · ${lessonTitle(lang, assignment.lessonId)}`}</p><p className="text-[11px] text-[#7c877f]">{gameName(lang, type)} · {t(`d${assignment.difficulty}`)}{assignment.dueDate ? ` · ${t("teach.due")} ${assignment.dueDate}` : ""}{assignment.note ? ` · ${assignment.note}` : ""}</p></div>
        <button disabled={!playable} onClick={() => onPlay({ gameType: type, lessonId: assignment.lessonId, pool, focus: game?.items, difficulty: assignment.difficulty, count: game?.questionCount ?? 10, title: game?.title ?? lessonTitle(lang, assignment.lessonId), gameId: game?.id, mode: "assignment" })} className="rounded-full bg-forest-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">{playable ? t("start") : t("st.locked")}</button>
      </div>;
    })}
  </div></section>;
}

/** Everything one letter can do: the letter with each mark, taken from the lessons the student may open. */
function SoundLab({ onClose }: { onClose: () => void }) {
  const { t, lang, items, canPlay } = useNr();
  const [letter, setLetter] = useState("ب");
  const rows = [4, 5, 8, 10, 12].filter(canPlay).map((lessonId) => ({ lessonId, list: items(lessonId).filter((item) => item.base === letter) })).filter((row) => row.list.length);
  return <div className="fixed inset-0 z-[70] overflow-y-auto bg-[#f7f5ee] p-4"><div className="mx-auto max-w-4xl">
    <button onClick={onClose} className="mb-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold ring-1 ring-[#dfe5dc]"><ArrowLeft size={16} className="rtl:rotate-180" />{t("back")}</button>
    <h2 className="font-display text-2xl text-forest-950">{gameIcon("lab")} {gameName(lang, "lab")}</h2>
    <div dir="rtl" className="mt-4 flex flex-wrap gap-2">{LETTERS.filter((entry) => entry.char !== "ا").map((entry) => <button key={entry.char} onClick={() => setLetter(entry.char)} className={cn("grid h-14 w-14 place-items-center rounded-2xl border-2 bg-white transition", letter === entry.char ? "border-forest-700 ring-4 ring-[#cfe3d3]" : "border-[#e2e6de]")}><Ar size={30}>{entry.char}</Ar></button>)}</div>
    {rows.length === 0 && <p className="mt-8 text-sm text-[#7c877f]">{t("awaiting")}</p>}
    {rows.map((row) => <section key={row.lessonId} className="mt-6"><p className="mb-2 text-xs font-semibold text-[#9a7b43]">{t("lesson")} {row.lessonId} · {lessonTitle(lang, row.lessonId)}</p><div dir="rtl" className="grid grid-cols-3 gap-3 sm:grid-cols-5">{row.list.map((item) => <ItemCard key={item.text} item={item} size={48} />)}</div></section>)}
  </div></div>;
}

function LessonDetail({ lessonId, onBack, onPlay }: { lessonId: number; onBack: () => void; onPlay: Play }) {
  const { t, lang, items, approved, staff, progressOf, voiceOf, canPlay } = useNr();
  const [difficulty, setDifficulty] = useState(1);
  const [lab, setLab] = useState(false);
  const list = items(lessonId);
  const progress = progressOf(lessonId);
  const groups = [...new Set(list.map((item) => item.group ?? ""))];
  const voices = list.reduce<Record<string, number>>((acc, item) => { const kind = voiceOf(item); acc[kind] = (acc[kind] ?? 0) + 1; return acc; }, {});
  const sections = groups.length > 1 && groups.length <= 6 ? groups.map((group) => ({ group, list: list.filter((item) => (item.group ?? "") === group) })) : [{ group: "", list }];
  return <div className="space-y-5">
    <button onClick={onBack} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold ring-1 ring-[#dfe5dc]"><ArrowLeft size={16} className="rtl:rotate-180" />{t("back")}</button>
    <section className="rounded-3xl bg-forest-950 p-6 text-white">
      <p className="text-xs font-semibold uppercase tracking-widest text-[#dec790]">{t("lesson")} {lessonId}</p>
      <h2 className="mt-1 font-display text-3xl">{lessonTitle(lang, lessonId)}</h2>
      <p className="mt-2 text-sm text-white/70">{t("objective")}: {lessonGoal(lang, lessonId)}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px]">
        {progress && <span className="rounded-full bg-white/10 px-3 py-1.5">{progress.gamesPassed.length}/3 {t("gamesPassed")}</span>}
        {progress && <span className="flex items-center gap-0.5 rounded-full bg-white/10 px-3 py-1.5">{[1, 2, 3].map((n) => <Star key={n} size={12} className={n <= progress.stars ? "fill-[#e2b54a] text-[#e2b54a]" : "text-white/30"} />)}</span>}
        {!approved(lessonId) && <span className="flex items-center gap-1 rounded-full bg-[#7d3b2d] px-3 py-1.5"><ShieldAlert size={12} />{t(staff ? "awaitingStaff" : "awaiting")}</span>}
      </div>
      <p className="mt-3 text-[11px] text-white/50">{t("completeHint")}</p>
    </section>

    {canPlay(lessonId) ? <>
      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-display text-xl text-forest-950">{t("learnFirst")}</h3><p className="text-[11px] text-[#7c877f]">{t("tapToListen")} · {list.length} {t("items")}</p></div>
          <p className="text-[10px] text-[#9aa29b]">🔊 {(["teacher", "reciter", "device"] as const).filter((kind) => voices[kind]).map((kind) => `${t(`voice.${kind}`)} ${voices[kind]}`).join(" · ")}</p></div>
        {voices.none ? <p className="mb-3 rounded-xl bg-[#fbeae6] px-3 py-2 text-xs text-[#a74c3e]">{t("voice.none")}</p> : null}
        <div className="max-h-[460px] space-y-4 overflow-y-auto pe-1">{sections.map((section) => <div key={section.group}>
          {section.group && <p className="mb-2 text-xs font-semibold text-[#9a7b43]">{t(`grp.${section.group}`)}</p>}
          <div dir="rtl" className={cn("grid gap-2.5", getLesson(lessonId).kind === "words" || lessonId === 3 ? "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6" : "grid-cols-4 sm:grid-cols-6 lg:grid-cols-8")}>{section.list.map((item: Item) => <ItemCard key={item.text} item={item} size={item.text.length > 5 ? 30 : 40} />)}</div>
        </div>)}</div>
      </section>
      <section className={card}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h3 className="font-display text-xl text-forest-950">{t("chooseGame")}</h3><DifficultyPicker value={difficulty} onChange={setDifficulty} /></div>
        <GameGrid lessonId={lessonId} difficulty={difficulty} onPlay={onPlay} onLab={() => setLab(true)} />
      </section>
    </> : <p className={cn(card, "text-center text-sm text-[#7c877f]")}>{approved(lessonId) ? t("lockedHint") : t("awaiting")}</p>}
    {lab && <SoundLab onClose={() => setLab(false)} />}
  </div>;
}

export function LessonsTab({ onPlay }: { onPlay: Play }) {
  const { t, lang, staff, enrolled, approved, statusOf, progressOf, canPlay } = useNr();
  const [openLesson, setOpenLesson] = useState<number | null>(null);
  if (openLesson) return <LessonDetail lessonId={openLesson} onBack={() => setOpenLesson(null)} onPlay={onPlay} />;
  return <div className="space-y-5">
    {!enrolled && <p className="rounded-2xl bg-[#f8efd9] px-4 py-3 text-sm text-[#7d5a1c]">{t(staff ? "notEnrolledStaff" : "notEnrolled")}</p>}
    {!staff && <AssignedList onPlay={onPlay} />}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {LESSONS.map((lesson) => {
        const status = statusOf(lesson.id);
        const progress = progressOf(lesson.id);
        const ok = approved(lesson.id);
        const playable = canPlay(lesson.id);
        const tone = status === "done" ? "border-[#bfdcc6] bg-[#f1f8f2]" : playable && status === "open" ? "border-[#ead9ae] bg-[#fdf8ea]" : "border-[#e4e8e0] bg-white";
        return <button key={lesson.id} onClick={() => setOpenLesson(lesson.id)} className={cn("flex items-start gap-3 rounded-3xl border p-4 text-start transition hover:-translate-y-0.5 hover:shadow-md", tone, !playable && "opacity-70")}>
          <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-lg font-bold", status === "done" ? "bg-[#2f8a57] text-white" : playable ? "bg-forest-900 text-white" : "bg-[#e9ece5] text-[#8a948d]")}>{status === "done" ? <Check size={20} /> : playable ? lesson.id : <Lock size={17} />}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#9a7b43]">{t("lesson")} {lesson.id}</span>
            <span className="block text-sm font-semibold leading-5 text-forest-950">{lessonTitle(lang, lesson.id)}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
              {!ok ? <span className="rounded-full bg-[#fbeae6] px-2 py-0.5 font-semibold text-[#a74c3e]">{t(staff ? "teach.notReviewed" : "st.pending")}</span> : <span className={cn("rounded-full px-2 py-0.5 font-semibold", status === "done" ? "bg-[#dff0e3] text-[#256b45]" : status === "open" ? "bg-[#f8efd9] text-[#7d5a1c]" : "bg-[#eef0eb] text-[#68746b]")}>{t(`st.${status}`)}</span>}
              {progress && progress.attempts > 0 && <span className="text-[#7c877f]">{progress.gamesPassed.length}/3 · {progress.bestScore}%</span>}
              {progress && progress.stars > 0 && <span className="flex">{Array.from({ length: progress.stars }, (_, n) => <Star key={n} size={11} className="fill-[#e2b54a] text-[#e2b54a]" />)}</span>}
            </span>
          </span>
          <span dir="rtl" className="shrink-0 opacity-70"><Ar size={26}>{lesson.items[lesson.id === 2 ? 1 : 0]?.text}</Ar></span>
        </button>;
      })}
    </div>
  </div>;
}

export function GamesTab({ onPlay }: { onPlay: Play }) {
  const { data } = useSchool();
  const { t, lang, items, canPlay, staff } = useNr();
  const playable = LESSONS.filter((lesson) => canPlay(lesson.id));
  const [lessonId, setLessonId] = useState(playable[0]?.id ?? 1);
  const [difficulty, setDifficulty] = useState(1);
  const custom = data.nouraniaGames.filter((game) => game.status === "published" && game.lessonIds.every(canPlay));
  if (!playable.length) return <p className={cn(card, "text-center text-sm text-[#7c877f]")}>{t("awaiting")}</p>;
  return <div className="space-y-5">
    {!staff && <AssignedList onPlay={onPlay} />}
    {custom.length > 0 && <section className={card}><h3 className="mb-3 font-display text-xl text-forest-950">{t("studio.customGames")}</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{custom.map((game) => <button key={game.id} onClick={() => onPlay({ gameType: game.gameType as GameType, lessonId: game.lessonIds[0], pool: game.lessonIds.flatMap((id) => items(id)).filter((item) => !game.items.length || game.items.includes(item.text)), difficulty: game.difficulty, count: game.questionCount, title: game.title, gameId: game.id })} className="rounded-2xl border border-[#e4e8e0] bg-[#fbfcf9] p-4 text-start transition hover:-translate-y-0.5 hover:shadow-md"><span className="text-2xl">{gameIcon(game.gameType)}</span><span className="mt-1 block text-sm font-semibold">{game.title}</span><span className="block text-[11px] text-[#7c877f]">{gameName(lang, game.gameType)} · {t("lesson")} {game.lessonIds.join(", ")} · {t(`d${game.difficulty}`)}</span>{game.description && <span className="mt-1 block text-[11px] leading-4 text-[#7c877f]">{game.description}</span>}</button>)}</div></section>}
    <section className={card}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <select value={lessonId} onChange={(event) => setLessonId(Number(event.target.value))} className="input max-w-sm">{playable.map((lesson) => <option key={lesson.id} value={lesson.id}>{t("lesson")} {lesson.id} · {lessonTitle(lang, lesson.id)}</option>)}</select>
        <DifficultyPicker value={difficulty} onChange={setDifficulty} />
      </div>
      <GameGrid lessonId={lessonId} difficulty={difficulty} onPlay={onPlay} />
    </section>
  </div>;
}
