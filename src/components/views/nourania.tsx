"use client";

import { useEffect, useMemo, useState } from "react";
import { useSchool } from "@/components/school-context";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/i18n/switcher";
import { NouraniaProvider, useNr } from "@/components/nourania/shared";
import { GamePlayer, type GameConfig } from "@/components/nourania/games";
import { GamesTab, LessonsTab } from "@/components/nourania/learn";
import { ProgressTab, TutorTab } from "@/components/nourania/tutor";
import { CompeteTab } from "@/components/nourania/compete";
import { TeachTab } from "@/components/nourania/teach";
import { StudioTab } from "@/components/nourania/studio";

function Inner() {
  const { t, showTranslit, setShowTranslit, staff, student, rtl } = useNr();
  const { data, user, setActiveStudentId } = useSchool();
  const [tab, setTab] = useState("learn");
  // Who this person may look at: a parent's own children, or (for staff) every active student. Enrolled first.
  const enrolledIds = useMemo(() => new Set(data.nouraniaProgress.map((row) => row.studentId)), [data.nouraniaProgress]);
  const candidates = useMemo(() => (user.role === "student" ? [] : data.students.filter((row) => (user.role === "parent" ? row.parentId === user.id : row.status === "active")))
    .sort((a, b) => Number(enrolledIds.has(b.id)) - Number(enrolledIds.has(a.id)) || a.name.localeCompare(b.name)), [data.students, user, enrolledIds]);
  // On arrival, show an enrolled student when the current one is not learning Nourania.
  useEffect(() => { if (!enrolledIds.has(student.id)) { const first = candidates.find((row) => enrolledIds.has(row.id)); if (first) setActiveStudentId(first.id); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [game, setGame] = useState<{ config: GameConfig; run: number } | null>(null);
  const play = (config: GameConfig) => setGame({ config, run: Date.now() });
  const tabs = ["learn", "play", "tutor", "compete", "progress", ...(staff ? ["teach", "studio"] : [])];
  const icons: Record<string, string> = { learn: "📖", play: "🎮", tutor: "🎓", compete: "🏆", progress: "📈", teach: "🛡️", studio: "✨" };
  return <div className="space-y-5">
    <section className="flex flex-col gap-4 rounded-3xl border border-[#e4e8e0] bg-white p-5 shadow-sm lg:flex-row lg:items-center">
      <div className="flex-1"><p className={cn("nr-ar text-3xl leading-tight text-forest-900", rtl ? "text-end" : "text-start")} dir="rtl" lang="ar">القاعدة النورانية</p>{!rtl && <h2 className="font-display text-2xl text-forest-950">{t("title")}</h2>}<p className="mt-1 text-sm text-[#7c877f]">{t("subtitle")}</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {candidates.length > 1 ? <label className="flex items-center gap-1.5 rounded-full bg-[#eef3ec] py-1 pe-1 ps-3 text-xs font-semibold text-forest-800">👤<select aria-label={t("student")} value={student.id} onChange={(event) => setActiveStudentId(Number(event.target.value))} className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-forest-900 ring-1 ring-[#dfe5dc]">{candidates.map((row) => <option key={row.id} value={row.id}>{row.name}{enrolledIds.has(row.id) ? "" : ` — ${t("st.none")}`}</option>)}</select></label>
          : <span className="rounded-full bg-[#eef3ec] px-3 py-1.5 text-xs font-semibold text-forest-800">👤 {student.name}</span>}
        <LanguageSwitcher />
        <button onClick={() => setShowTranslit(!showTranslit)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", showTranslit ? "bg-forest-900 text-white" : "bg-white text-[#66776d] ring-1 ring-[#dfe5dc]")}>abc {t("translit")}</button>
      </div>
    </section>
    <nav className="scroll-thin flex gap-2 overflow-x-auto pb-1">{tabs.map((id) => <button key={id} onClick={() => setTab(id)} className={cn("flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition", tab === id ? "bg-forest-900 text-white shadow" : "bg-white text-[#52665c] ring-1 ring-[#e4e8e0] hover:bg-[#f4f7f1]")}><span>{icons[id]}</span>{t(`tab.${id}`)}</button>)}</nav>
    {tab === "learn" && <LessonsTab onPlay={play} />}
    {tab === "play" && <GamesTab onPlay={play} />}
    {tab === "tutor" && <TutorTab onPlay={play} />}
    {tab === "compete" && <CompeteTab />}
    {tab === "progress" && <ProgressTab onPlay={play} />}
    {tab === "teach" && staff && <TeachTab />}
    {tab === "studio" && staff && <StudioTab onPlay={play} />}
    {game && <GamePlayer key={game.run} config={game.config} onClose={() => setGame(null)} />}
  </div>;
}

export function NouraniaView() {
  return <NouraniaProvider><Inner /></NouraniaProvider>;
}
