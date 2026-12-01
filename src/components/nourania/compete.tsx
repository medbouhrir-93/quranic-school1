"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Volume2, X } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { cn } from "@/lib/utils";
import { LESSONS, buildRound, levelOf, type Question } from "@/lib/nourania";
import { lessonTitle } from "@/lib/nourania-i18n";
import { xpOf } from "@/lib/nourania-stats";
import type { NouraniaCompetition, NouraniaResult, NouraniaTeam, Student } from "@/lib/types";
import { Ar, timeOf, useNr } from "./shared";

const card = "rounded-3xl border border-[#e4e8e0] bg-white p-5 shadow-sm";
const TEAM_COLORS = ["#2f6c50", "#c19449", "#5a7f8f", "#a45e4c"];
// A city that grows with XP: each building opens at a threshold.
const CITY: [number, string][] = [[0, "⛺"], [50, "🏠"], [150, "🌳"], [300, "🕌"], [500, "📚"], [800, "🏫"], [1200, "⛲"], [1700, "🏪"], [2300, "🌉"], [3000, "🏰"]];

function LiveGame({ title, lessonIds, classId, teams: initial, count, onClose }: { title: string; lessonIds: number[]; classId: number | null; teams: NouraniaTeam[]; count: number; onClose: () => void }) {
  const { setData } = useSchool();
  const { t, items, play, api } = useNr();
  const questions = useMemo<Question[]>(() => buildRound(lessonIds.flatMap((id) => items(id)), { count, difficulty: 2, gameType: "race" }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState(0);
  const [scores, setScores] = useState(initial.map(() => 0));
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = useRef(false);
  const question = questions[index];
  const over = index >= questions.length;
  useEffect(() => { if (question) void play(question.item); }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  function answer(id: string) {
    if (picked || !question) return;
    setPicked(id);
    const ok = id === question.answerId;
    if (ok) setScores(scores.map((score, team) => (team === turn ? score + 10 : score))); else void play(question.item);
    window.setTimeout(() => { setPicked(null); setIndex(index + 1); setTurn((turn + 1) % initial.length); }, ok ? 1100 : 2000);
  }
  async function save() {
    if (saved.current) return onClose();
    setSaving(true);
    const { ok, data } = await api({ action: "competition-save", title, lessonIds, classId, teams: initial.map((team, n) => ({ ...team, score: scores[n] })) });
    setSaving(false);
    if (!ok) return;
    saved.current = true;
    const result = data as { competition: NouraniaCompetition; results: NouraniaResult[]; students: Student[] };
    setData((current) => ({ ...current, nouraniaCompetitions: [...current.nouraniaCompetitions, result.competition], nouraniaResults: [...current.nouraniaResults, ...result.results], students: current.students.map((row) => result.students.find((item) => item.id === row.id) ?? row) }));
    onClose();
  }
  const top = Math.max(...scores);
  const winners = initial.filter((_, n) => scores[n] === top);
  return <div className="fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-forest-950 text-white">
    <header className="flex items-center gap-3 px-5 py-4"><button onClick={onClose} aria-label={t("close")} className="grid h-10 w-10 place-items-center rounded-full bg-white/10"><X size={18} /></button><p className="flex-1 font-display text-xl">🏫 {title}</p><span className="text-sm text-white/60">{Math.min(index + 1, questions.length)}/{questions.length}</span></header>
    <div className="grid gap-3 px-5" style={{ gridTemplateColumns: `repeat(${initial.length}, minmax(0, 1fr))` }}>{initial.map((team, n) => <div key={n} className={cn("rounded-2xl p-3 text-center transition", !over && n === turn ? "scale-[1.03] ring-4 ring-white" : "opacity-80")} style={{ background: team.color }}><p className="text-sm font-semibold">{team.name}</p><p className="font-display text-4xl">{scores[n]}</p>{!over && n === turn && <p className="text-[11px] font-bold uppercase tracking-wide">{t("compete.turn")}</p>}</div>)}</div>
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 py-8">
      {!questions.length ? <p className="text-white/70">{t("awaitingStaff")}</p> : over ? <div className="nr-pop text-center">
        <p className="text-6xl">🏆</p><p className="mt-3 font-display text-4xl">{winners.length === 1 ? `${t("compete.winner")}: ${winners[0].name}` : t("compete.tie")}</p>
        <button disabled={saving} onClick={save} className="mt-8 rounded-2xl bg-[#e2b54a] px-6 py-3 text-base font-semibold text-forest-950 disabled:opacity-60">{t("compete.endLive")}</button>
      </div> : <>
        <p className="text-sm font-semibold uppercase tracking-widest text-[#dec790]">{t(`q.${question.kind}`)}</p>
        {question.kind === "blank" && <div className="mt-3 rounded-3xl bg-white px-8 py-2"><Ar size={96}>{question.promptText}</Ar></div>}
        <button onClick={() => void play(question.item)} className="nr-pulse mt-5 grid h-24 w-24 place-items-center rounded-full bg-[#e2b54a] text-forest-950"><Volume2 size={40} /></button>
        <div className="mt-8 grid w-full grid-cols-2 gap-4">{question.options.map((option) => <button key={option.id} disabled={!!picked} onClick={() => answer(option.id)} className={cn("rounded-3xl bg-white py-6 transition hover:scale-[1.02]", picked && option.id === question.answerId && "!bg-[#bfe8cb]", picked === option.id && option.id !== question.answerId && "nr-shake !bg-[#f3c4ba]", picked && option.id !== question.answerId && option.id !== picked && "opacity-40")}><Ar size={72}>{option.label}</Ar></button>)}</div>
      </>}
    </main>
  </div>;
}

export function CompeteTab() {
  const { data, setData, user } = useSchool();
  const { t, lang, student, staff, approved, api } = useNr();
  const [period, setPeriod] = useState<"week" | "all">("week");
  const [live, setLive] = useState<{ title: string; lessonIds: number[]; classId: number | null; teams: NouraniaTeam[]; count: number } | null>(null);
  const approvedLessons = LESSONS.filter((lesson) => approved(lesson.id));
  const [form, setForm] = useState({ title: "", lessonId: approvedLessons[0]?.id ?? 1, classId: data.classes[0]?.id ?? 0, teams: 2, count: 10 });

  const enrolledIds = useMemo(() => [...new Set(data.nouraniaProgress.map((row) => row.studentId))], [data.nouraniaProgress]);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const since = period === "week" ? clock - 7 * 86400000 : 0;
  const board = useMemo(() => enrolledIds.map((id) => ({ student: data.students.find((row) => row.id === id), xp: xpOf(data.nouraniaResults, id, since), total: xpOf(data.nouraniaResults, id) }))
    .filter((row): row is { student: Student; xp: number; total: number } => Boolean(row.student)).sort((a, b) => b.xp - a.xp || b.total - a.total), [enrolledIds, data.students, data.nouraniaResults, since]);
  const badges = data.achievements.filter((row) => row.studentId === student.id && row.type === "nourania").sort((a, b) => timeOf(b.earnedAt) - timeOf(a.earnedAt));
  const myXp = xpOf(data.nouraniaResults, student.id);
  const nextBuilding = CITY.find(([needed]) => needed > myXp);
  const history = [...data.nouraniaCompetitions].sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));

  function startLive() {
    const members = data.students.filter((row) => row.classId === form.classId && enrolledIds.includes(row.id));
    const teams: NouraniaTeam[] = Array.from({ length: form.teams }, (_, n) => ({ name: `${t("compete.team")} ${n + 1}`, color: TEAM_COLORS[n], studentIds: members.filter((_, index) => index % form.teams === n).map((row) => row.id), score: 0 }));
    setLive({ title: form.title.trim() || `${t("lesson")} ${form.lessonId} · ${lessonTitle(lang, form.lessonId)}`, lessonIds: [form.lessonId], classId: form.classId || null, teams, count: form.count });
  }
  async function remove(id: number) {
    const { ok } = await api({ action: "competition-delete", id });
    if (ok) setData((current) => ({ ...current, nouraniaCompetitions: current.nouraniaCompetitions.filter((row) => row.id !== id) }));
  }
  const pill = (on: boolean) => cn("rounded-full px-3 py-1.5 text-[11px] font-semibold transition", on ? "bg-forest-900 text-white" : "bg-white text-[#66776d] ring-1 ring-[#dfe5dc]");

  return <div className="space-y-5">
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <section className={card}>
        <div className="mb-4 flex items-center justify-between"><h3 className="font-display text-xl text-forest-950">🏆 {t("compete.board")} <span className="text-xs font-normal text-[#9aa29b]">· {t("compete.individual")}</span></h3><div className="flex gap-1.5"><button className={pill(period === "week")} onClick={() => setPeriod("week")}>{t("compete.week")}</button><button className={pill(period === "all")} onClick={() => setPeriod("all")}>{t("compete.allTime")}</button></div></div>
        {board.every((row) => row.xp === 0) ? <p className="text-sm text-[#7c877f]">{t("compete.empty")}</p> : <ol className="space-y-2">{board.map((row, rank) => <li key={row.student.id} className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5", row.student.id === student.id ? "bg-[#fdf8ea] ring-1 ring-[#ead9ae]" : "bg-[#fafbf7]")}>
          <span className="w-7 text-center text-lg font-bold text-[#9aa29b]">{["🥇", "🥈", "🥉"][rank] ?? rank + 1}</span>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e7f0e4] text-xs font-bold text-forest-800">{row.student.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{row.student.name}</span><span className="block text-[11px] text-[#7c877f]">{t("level")} {levelOf(row.total).level}</span></span>
          <span className="text-sm font-bold text-[#7d5a1c]">{row.xp} {t("xp")}</span>
        </li>)}</ol>}
      </section>
      <div className="space-y-5">
        <section className={card}><h3 className="font-display text-xl text-forest-950">🏙️ {t("compete.city")}</h3><p className="mb-3 text-[11px] text-[#7c877f]">{t("compete.cityIntro")}</p>
          <div className="grid grid-cols-5 gap-2 rounded-2xl bg-gradient-to-b from-[#dff0f7] to-[#eaf3e2] p-3">{CITY.map(([needed, icon]) => <div key={needed} className={cn("rounded-xl p-2 text-center", myXp >= needed ? "nr-pop bg-white/80" : "bg-white/30 opacity-40 grayscale")}><span className="block text-3xl">{icon}</span><span className="block text-[9px] font-semibold text-[#66776d]">{needed}</span></div>)}</div>
          <p className="mt-2 text-[11px] text-[#7c877f]">{student.name} · {myXp} {t("xp")}{nextBuilding ? ` → ${nextBuilding[1]} ${nextBuilding[0]}` : ""}</p></section>
        <section className={card}><h3 className="mb-3 font-display text-xl text-forest-950">🏅 {t("compete.badges")}</h3>
          {badges.length === 0 ? <p className="text-sm text-[#7c877f]">{t("compete.noBadges")}</p> : <div className="flex flex-wrap gap-2">{badges.map((badge) => <span key={badge.id} title={badge.description} className="rounded-2xl border border-[#ead9ae] bg-[#fdf8ea] px-3 py-2 text-xs font-semibold text-[#7d5a1c]">🏅 {badge.title.replace("Nourania: ", "")}{badge.points ? ` · +${badge.points}` : ""}</span>)}</div>}</section>
      </div>
    </div>

    <section className={card}><h3 className="mb-3 font-display text-xl text-forest-950">🤝 {t("compete.history")}</h3>
      {history.length === 0 ? <p className="text-sm text-[#7c877f]">{t("compete.noHistory")}</p> : <div className="grid gap-3 sm:grid-cols-2">{history.map((row) => { const top = Math.max(...row.teams.map((team) => team.score)); const tie = row.teams.filter((team) => team.score === top).length > 1; return <div key={row.id} className="rounded-2xl border border-[#e4e8e0] bg-[#fbfcf9] p-3">
        <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-semibold">{row.title}</p><span className="flex items-center gap-2 text-[11px] text-[#9aa29b]">{row.startDate}{(user.role === "admin" || row.createdBy === user.id) && <button aria-label={t("del")} onClick={() => remove(row.id)} className="rounded-md p-1 hover:bg-[#fbeae6] hover:text-[#a74c3e]"><Trash2 size={13} /></button>}</span></div>
        <div className="mt-2 flex gap-2">{row.teams.map((team, n) => <span key={n} className="flex-1 rounded-xl px-2 py-1.5 text-center text-xs font-semibold text-white" style={{ background: team.color }}>{!tie && team.score === top ? "🏆 " : ""}{team.name} · {team.score}</span>)}</div>
      </div>; })}</div>}
    </section>

    {staff && <section className={card}><h3 className="font-display text-xl text-forest-950">🏫 {t("compete.live")}</h3><p className="mb-4 text-[11px] text-[#7c877f]">{t("compete.liveIntro")}</p>
      {approvedLessons.length === 0 ? <p className="text-sm text-[#a74c3e]">{t("awaitingStaff")}</p> : <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="lg:col-span-2"><span className="label">{t("studio.name")}</span><input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder={t("compete.live")} /></label>
        <label><span className="label">{t("lesson")}</span><select className="input" value={form.lessonId} onChange={(event) => setForm({ ...form, lessonId: Number(event.target.value) })}>{approvedLessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.id} · {lessonTitle(lang, lesson.id)}</option>)}</select></label>
        <label><span className="label">{t("klass")}</span><select className="input" value={form.classId} onChange={(event) => setForm({ ...form, classId: Number(event.target.value) })}>{data.classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label><span className="label">{t("compete.teams")}</span><select className="input" value={form.teams} onChange={(event) => setForm({ ...form, teams: Number(event.target.value) })}>{[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <button onClick={startLive} className="rounded-2xl bg-forest-900 px-5 py-3 text-sm font-semibold text-white hover:bg-forest-800 lg:col-span-5 lg:justify-self-start">▶ {t("compete.startLive")}</button>
      </div>}
    </section>}
    {live && <LiveGame {...live} onClose={() => setLive(null)} />}
  </div>;
}
