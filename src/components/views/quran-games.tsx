"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award, BarChart3, Clock, Flame, Play, Radio, Sparkles, Trophy, Volume2, VolumeX,
} from "lucide-react";
import { useSchool } from "@/components/school-context";
import { Modal, Progress } from "@/components/ui";
import { cn, formatDate, formatNumber } from "@/lib/utils";
import { QG_AVATARS, QG_CATEGORIES, QG_GAMES, getGameDef, type QgCategory, type QgGameDef } from "@/lib/qg-curriculum";
import { pickLang } from "@/lib/qg-i18n";
import { LanguageSwitcher } from "@/i18n/switcher";
import { localDate } from "@/lib/planner";
import { GameArt, GeometricPattern, QgProvider, StudentAvatar, useQg } from "@/components/quran-games/art";
import { GameEngineModal, type LaunchGameConfig } from "@/components/quran-games/game-engine";
import { LiveArenaTab } from "@/components/quran-games/live-arena";
import { AdminControlTab, StudioTab, TeacherHubTab } from "@/components/quran-games/studio-and-admin";

function QuranGamesInner() {
  const { data, toast } = useSchool();
  const {
    lang, t, muted, toggleMute, student, staff, admin, profile, settings,
    topics, topicName, gameTitle, gameObjective, updateProfile,
  } = useQg();

  const [tab, setTab] = useState<"hub" | "hifz" | "live" | "progress" | "studio" | "teacher" | "admin">("hub");
  const [category, setCategory] = useState<"all" | QgCategory>("all");
  const [launch, setLaunch] = useState<LaunchGameConfig | null>(null);
  const [avatarModal, setAvatarModal] = useState(false);

  const level = Math.floor(student.points / 400) + 1;
  const levelPct = Math.round(((student.points % 400) / 400) * 100);
  const myBadges = data.achievements.filter((a) => a.studentId === student.id);
  const mySessions = useMemo(
    () => data.qgSessions.filter((s) => s.studentId === student.id).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [data.qgSessions, student.id],
  );
  const myMastery = useMemo(() => data.qgTopicMastery.filter((m) => m.studentId === student.id), [data.qgTopicMastery, student.id]);
  const myMems = useMemo(() => data.memorizations.filter((m) => m.studentId === student.id), [data.memorizations, student.id]);

  // Weak topics & AI-recommended games
  const weakTopics = useMemo(() => {
    return myMastery
      .map((m) => ({ slug: m.topicSlug, acc: m.attempts ? Math.round((m.correct / (m.correct + m.wrong || 1)) * 100) : 100, wrong: m.wrong }))
      .filter((m) => m.wrong > 0 && m.acc < 78)
      .sort((a, b) => a.acc - b.acc);
  }, [myMastery]);

  const aiRecommended = useMemo(() => {
    const recs: { game: QgGameDef; topicSlug: string; reason: string }[] = [];
    if (weakTopics[0]) {
      const slug = weakTopics[0].slug;
      const g = slug === "madd" ? getGameDef("madd-measure") : slug === "qalqalah" ? getGameDef("qalqalah-sort") : getGameDef("spin-wheel");
      recs.push({ game: g, topicSlug: slug, reason: `${topicName(slug)} · ${weakTopics[0].acc}% accuracy` });
    }
    if (myMems.some((m) => m.mastery < 65 || m.lapses >= 2)) {
      recs.push({ game: getGameDef("morajaa-challenge"), topicSlug: "morajaa-fluency", reason: "Overdue Hifz verses ready for revision" });
    }
    if (recs.length < 3) {
      for (const fallbackKey of ["tajweed-lab", "birds", "quran-adventure"]) {
        if (recs.length >= 3) break;
        const g = getGameDef(fallbackKey);
        if (!recs.some((r) => r.game.key === g.key)) {
          recs.push({ game: g, topicSlug: g.defaultTopic, reason: "Boost daily mastery & Empire scrolls" });
        }
      }
    }
    return recs;
  }, [weakTopics, myMems, topicName]);

  // Weekly leaderboard across students (fair weighting: XP earned this week + accuracy)
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const weekAgo = clock - 7 * 86400000;
  const weeklyBoard = useMemo(() => {
    return data.students.map((s) => {
      const runs = data.qgSessions.filter((r) => r.studentId === s.id && new Date(r.createdAt).getTime() >= weekAgo);
      const weekXp = runs.reduce((sum, r) => sum + r.xpEarned, 0);
      const avgAcc = runs.length ? Math.round(runs.reduce((sum, r) => sum + r.accuracy, 0) / runs.length) : 0;
      const prof = data.qgPlayerProfiles.find((p) => p.studentId === s.id);
      return { student: s, weekXp, avgAcc, runs: runs.length, avatarId: prof?.avatarId ?? "lantern" };
    }).sort((a, b) => b.weekXp - a.weekXp || b.avgAcc - a.avgAcc).slice(0, 6);
  }, [data.students, data.qgSessions, data.qgPlayerProfiles, weekAgo]);

  // Teacher assignments for active student
  const myAssignments = useMemo(
    () => data.qgAssignments.filter((a) => a.studentId === student.id || (a.classId !== null && a.classId === student.classId)),
    [data.qgAssignments, student.id, student.classId],
  );

  const publishedCustom = useMemo(() => data.qgCustomGames.filter((g) => g.status === "published"), [data.qgCustomGames]);
  const filteredGames = useMemo(
    () => QG_GAMES.filter((g) => (category === "all" || g.category === category) && settings.enabledCategories.includes(g.category)),
    [category, settings.enabledCategories],
  );

  const todayDone = profile.dailyChallengeDate === localDate() ? profile.dailyChallengeCount : 0;
  const dailyPct = Math.min(100, Math.round((todayDone / Math.max(1, settings.dailyGoalGames)) * 100));

  const tabs = [
    { id: "hub" as const, label: t("tab.hub"), icon: "🎮" },
    { id: "hifz" as const, label: t("tab.hifz"), icon: "📖" },
    { id: "live" as const, label: t("tab.live"), icon: "🏫" },
    { id: "progress" as const, label: t("tab.progress"), icon: "📊" },
    ...(staff ? [{ id: "studio" as const, label: t("tab.studio"), icon: "✨" }, { id: "teacher" as const, label: t("tab.teacher"), icon: "👩‍🏫" }] : []),
    ...(admin ? [{ id: "admin" as const, label: t("tab.admin"), icon: "🛡️" }] : []),
  ];

  return (
    <div className="space-y-6">
      {/* ───────── Premium Islamic-Inspired Hero Header ───────── */}
      <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#0F4C3A] via-[#115e59] to-[#0b3b3c] p-6 text-white shadow-[0_18px_50px_rgba(15,76,58,.18)] sm:p-7">
        <GeometricPattern opacity={0.11} />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => setAvatarModal(true)} title={t("chooseAvatar")} className="group relative transition hover:scale-105">
              <StudentAvatar avatarId={profile.avatarId} size={68} />
              <span className="absolute -bottom-1 -end-1 rounded-full bg-[#E2B54A] px-2 py-0.5 text-[9px] font-extrabold text-[#0F4C3A] shadow">Lv.{level}</span>
            </button>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.18em] text-[#5eead4]">{t("platformTitle")}</p>
              <h2 className="font-display text-2xl leading-tight sm:text-3xl">{student.name}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 font-bold text-[#fef3c7]"><Sparkles size={13} /> {formatNumber(student.points)} {t("xp")}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 font-semibold"><Award size={13} className="text-[#E2B54A]" /> {myBadges.length} {t("badges")}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 font-semibold"><Flame size={13} className="text-[#fb923c]" /> {student.streak} {t("days")}</span>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <div className="h-2 w-40 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#E2B54A] to-[#5eead4]" style={{ width: `${levelPct}%` }} />
                </div>
                <span className="text-[10px] text-white/75">{levelPct}% → {t("level")} {level + 1}</span>
              </div>
            </div>
          </div>

          {/* Language Switcher (EN / FR / AR) + Sound + Empire Quick Resources */}
          <div className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher />
            <button onClick={toggleMute} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-2 text-xs font-semibold hover:bg-white/25">
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {muted ? t("mute") : t("unmute")}
            </button>
            <button
              onClick={() => setLaunch({ gameKey: "quran-empire" })}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E2B54A] px-3.5 py-2 text-xs font-extrabold text-[#0F4C3A] shadow hover:bg-[#eab308]"
            >
              🏰 📜{profile.empireResources?.scrolls ?? 0} 🪙{profile.empireResources?.gold ?? 0} 💎{profile.empireResources?.gems ?? 0}
            </button>
          </div>
        </div>
      </section>

      {/* ───────── Section Navigation Tabs ───────── */}
      <nav className="scroll-thin flex gap-2 overflow-x-auto pb-1">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition sm:text-sm",
              tab === item.id ? "bg-[#0F4C3A] text-white shadow-md" : "bg-white text-[#52665c] ring-1 ring-[#e2e7df] hover:bg-[#f2f7f4]",
            )}
          >
            <span>{item.icon}</span> {item.label}
          </button>
        ))}
      </nav>

      {/* ═══════════════════ TAB 1: STUDENT GAMING HUB ═══════════════════ */}
      {tab === "hub" && (
        <div className="space-y-6">
          {/* Daily Challenge + AI Recommended Games */}
          <div className="grid gap-5 lg:grid-cols-[0.9fr_1.4fr]">
            <section className="flex flex-col justify-between rounded-3xl border border-[#e8dfc8] bg-gradient-to-br from-[#fffdf7] to-[#faf3e0] p-5 shadow-sm">
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-[#D99B26]/15 px-3 py-1 text-[11px] font-extrabold text-[#92400e]">✨ {t("dailyChallenge")}</span>
                  <span className="font-display text-2xl text-[#0F4C3A]">{todayDone} / {settings.dailyGoalGames}</span>
                </div>
                <p className="mt-2.5 text-xs leading-5 text-[#6d5d3f]">{t("dailyGoalDesc", { n: settings.dailyGoalGames })}</p>
                <Progress value={dailyPct} className="mt-4 h-2.5 bg-[#eadfc3]" color="#D99B26" />
              </div>

              {myAssignments.length > 0 && (
                <div className="mt-4 space-y-2 border-t border-[#eadfc3] pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#92400e]">📌 {t("assignedGames")}</p>
                  {myAssignments.slice(0, 2).map((a) => {
                    const cg = a.customGameId ? data.qgCustomGames.find((g) => g.id === a.customGameId) : undefined;
                    return (
                      <button
                        key={a.id}
                        onClick={() => setLaunch({ gameKey: a.gameKey, topicSlug: a.topicSlug ?? undefined, difficulty: a.difficulty, customGame: cg })}
                        className="flex w-full items-center justify-between rounded-xl bg-white px-3 py-2 text-start text-xs shadow-sm ring-1 ring-[#eadfc3] hover:bg-[#fefce8]"
                      >
                        <span className="truncate font-bold text-[#0F4C3A]">{cg?.title ?? gameTitle(getGameDef(a.gameKey))}</span>
                        <span className="shrink-0 font-semibold text-[#0D9488]">{t("playNow")} →</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* AI Recommended Games */}
            <section className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-xl text-[#0F4C3A]"><Sparkles size={18} className="text-[#0D9488]" /> {t("aiRecommended")}</h3>
                <button onClick={() => setTab("progress")} className="text-xs font-bold text-[#0D9488] hover:underline">{t("personalProgress")} →</button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {aiRecommended.map((rec) => (
                  <button
                    key={`${rec.game.key}-${rec.topicSlug}`}
                    onClick={() => setLaunch({ gameKey: rec.game.key, topicSlug: rec.topicSlug })}
                    className="group flex flex-col justify-between rounded-2xl border border-[#e3e8df] bg-[#fafcf9] p-4 text-start transition hover:-translate-y-0.5 hover:border-[#0D9488] hover:shadow-md"
                  >
                    <div>
                      <GameArt art={rec.game.art} accent={rec.game.accent} />
                      <p className="mt-3 text-sm font-bold text-[#0F4C3A]">{gameTitle(rec.game)}</p>
                      <p className="mt-1 text-[11px] leading-4 text-[#66776d]">{rec.reason}</p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#0D9488] group-hover:translate-x-0.5"><Play size={12} /> {t("playNow")} · +{rec.game.rewardXp} {t("xp")}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Category Filters + Full Original Game Library */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => setCategory("all")}
                  className={cn("rounded-full px-4 py-2 text-xs font-bold transition", category === "all" ? "bg-[#0F4C3A] text-white" : "bg-white text-[#52665c] ring-1 ring-[#e2e7df] hover:bg-[#f2f7f4]")}
                >
                  {t("allCategories")} ({QG_GAMES.length})
                </button>
                {QG_CATEGORIES.filter((c) => settings.enabledCategories.includes(c.id)).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCategory(c.id)}
                    className={cn("rounded-full px-3.5 py-2 text-xs font-bold transition", category === c.id ? "text-white shadow-sm" : "bg-white text-[#52665c] ring-1 ring-[#e2e7df] hover:bg-[#f2f7f4]")}
                    style={category === c.id ? { background: c.color } : undefined}
                  >
                    {pickLang(lang, c.en, c.fr, c.ar)}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredGames.map((g) => (
                <article
                  key={g.key}
                  className="group flex flex-col justify-between rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:border-[#0D9488]/60 hover:shadow-lg"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <GameArt art={g.art} accent={g.accent} />
                      <span className="rounded-full bg-[#fef3c7] px-2.5 py-1 text-[10px] font-extrabold text-[#92400e]">+{g.rewardXp} {t("xp")}</span>
                    </div>
                    <h3 className="mt-3.5 font-display text-lg text-[#0F4C3A]">{gameTitle(g)}</h3>
                    <p className="mt-1 text-xs leading-5 text-[#66776d]">{gameObjective(g)}</p>
                  </div>
                  <div className="mt-4 border-t border-[#eef2ec] pt-3">
                    <div className="mb-3 flex items-center justify-between text-[10px] font-semibold text-[#7c877f]">
                      <span className="rounded-full bg-[#f1f5f2] px-2.5 py-0.5 text-[#0F4C3A]">{t(`d${g.difficulty}`)}</span>
                      <span className="inline-flex items-center gap-1"><Clock size={11} /> ~{g.durationMin} {t("min")}</span>
                    </div>
                    <button
                      onClick={() => setLaunch({ gameKey: g.key, topicSlug: g.defaultTopic, difficulty: g.difficulty })}
                      className="flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
                      style={{ background: g.accent }}
                    >
                      <Play size={13} /> {t("playNow")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Teacher & AI Studio Published Games */}
          {publishedCustom.length > 0 && (
            <section className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
              <h3 className="font-display text-xl text-[#0F4C3A]">✨ {t("studioEditions")}</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {publishedCustom.map((cg) => (
                  <div key={cg.id} className="flex flex-col justify-between rounded-2xl border border-[#e3e8df] bg-[#fafcf9] p-4">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#0F4C3A]">{cg.source} · {cg.language.toUpperCase()}</span>
                        <span className="text-[11px] font-bold text-[#D99B26]">+{cg.rewardXp} {t("xp")}</span>
                      </div>
                      <h4 className="mt-2 font-display text-lg text-[#0F4C3A]">{cg.title}</h4>
                      <p className="mt-1 line-clamp-2 text-xs text-[#66776d]">{cg.description}</p>
                    </div>
                    <button
                      onClick={() => setLaunch({ gameKey: cg.templateId, customGame: cg })}
                      className="mt-3 w-full rounded-xl bg-[#0F4C3A] py-2 text-xs font-bold text-white hover:bg-[#155e49]"
                    >
                      <Play size={12} className="me-1 inline" /> {t("playNow")} ({cg.questions.length} Qs)
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Weekly Leaderboard + Recently Played + Live Room Shortcut */}
          <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
            <section className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-xl text-[#0F4C3A]"><Trophy size={18} className="text-[#D99B26]" /> {t("weeklyLeaderboard")}</h3>
                <button onClick={() => setTab("live")} className="inline-flex items-center gap-1 rounded-full bg-[#e6f4ef] px-3 py-1 text-xs font-bold text-[#0F4C3A]"><Radio size={12} /> {t("classCompetitions")}</button>
              </div>
              <ol className="space-y-2">
                {weeklyBoard.map((row, i) => (
                  <li key={row.student.id} className={cn("flex items-center gap-3 rounded-2xl p-2.5", row.student.id === student.id ? "bg-[#fef9e7] ring-1 ring-[#fde68a]" : "bg-[#f8faf8]")}>
                    <span className="w-7 text-center text-sm font-extrabold text-[#9a7b43]">{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
                    <StudentAvatar avatarId={row.avatarId} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#0F4C3A]">{row.student.name}</p>
                      <p className="text-[10px] text-[#7c877f]">{row.runs} games · {row.avgAcc}% avg accuracy</p>
                    </div>
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-extrabold text-[#0F4C3A] ring-1 ring-[#e2e7df]">+{row.weekXp} XP</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
              <h3 className="mb-3 font-display text-xl text-[#0F4C3A]">{t("recentlyPlayed")}</h3>
              {mySessions.length ? (
                <ul className="divide-y divide-[#edf1eb]">
                  {mySessions.slice(0, 6).map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#0F4C3A]">{gameTitle(getGameDef(s.gameKey))}</p>
                        <p className="text-[10px] text-[#7c877f]">{topicName(s.topicSlug)} · {formatDate(s.createdAt, { month: "short", day: "numeric" })}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", s.accuracy >= 80 ? "bg-[#dcfce7] text-[#166534]" : "bg-[#fef3c7] text-[#92400e]")}>{s.accuracy}%</span>
                        <span className="text-xs font-bold text-[#D99B26]">+{s.xpEarned} XP</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-10 text-center text-xs text-[#7c877f]">{t("noSessionsYet")}</p>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ═══════════════════ TAB 2: DEDICATED HIFZ & MORAJAA GAMES ═══════════════════ */}
      {tab === "hifz" && (
        <div className="space-y-5">
          <div className="rounded-3xl bg-gradient-to-r from-[#0F4C3A] to-[#0D9488] p-6 text-white shadow-lg">
            <h3 className="font-display text-2xl">{t("hifzArenaTitle")}</h3>
            <p className="mt-1 text-xs text-white/85">{t("hifzLinked", { name: student.name, n: myMems.length })}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {myMems.slice(0, 6).map((m) => (
                <span key={m.id} className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
                  {m.surahName} ({m.fromAyah}–{m.toAyah}) · {m.mastery}%
                </span>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {QG_GAMES.filter((g) => g.category === "hifz" || g.category === "morajaa").map((g) => (
              <article key={g.key} className="flex flex-col justify-between rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div>
                  <div className="flex items-start justify-between">
                    <GameArt art={g.art} accent={g.accent} />
                    <span className="rounded-full bg-[#e6f4ef] px-2.5 py-1 text-[10px] font-bold text-[#0F4C3A]">+{g.rewardXp} XP</span>
                  </div>
                  <h4 className="mt-3 font-display text-xl text-[#0F4C3A]">{gameTitle(g)}</h4>
                  <p className="mt-1 text-xs leading-5 text-[#66776d]">{gameObjective(g)}</p>
                </div>
                <button
                  onClick={() => setLaunch({ gameKey: g.key, topicSlug: g.defaultTopic, difficulty: g.difficulty })}
                  className="mt-4 w-full rounded-2xl py-2.5 text-xs font-bold text-white"
                  style={{ background: g.accent }}
                >
                  <Play size={13} className="me-1 inline" /> {t("playNow")}
                </button>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* ═══════════════════ TAB 3: LIVE CLASSROOM COMPETITIONS ═══════════════════ */}
      {tab === "live" && <LiveArenaTab onLaunchGame={(cfg) => setLaunch(cfg)} />}

      {/* ═══════════════════ TAB 4: TAJWEED & QURAN MASTERY ANALYTICS ═══════════════════ */}
      {tab === "progress" && (
        <div className="space-y-6">
          <div className="grid gap-5 lg:grid-cols-[1.25fr_.75fr]">
            <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
              <h3 className="flex items-center gap-2 font-display text-2xl text-[#0F4C3A]"><BarChart3 size={20} className="text-[#0D9488]" /> {t("personalProgress")}</h3>
              <div className="mt-4 space-y-4">
                {topics.map((tp) => {
                  const m = myMastery.find((x) => x.topicSlug === tp.slug);
                  const total = m ? m.correct + m.wrong : 0;
                  const pct = total ? Math.round((m!.correct / total) * 100) : null;
                  return (
                    <div key={tp.slug}>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0F4C3A]">{topicName(tp.slug)}</span>
                        <span className="font-semibold text-[#66776d]">{pct === null ? "Not practiced yet" : `${pct}% (${m!.correct}/${total})`}</span>
                      </div>
                      <Progress value={pct ?? 0} className="h-2.5" color={pct === null ? "#cbd5e1" : pct >= 80 ? "#0F4C3A" : pct >= 60 ? "#D99B26" : "#dc2626"} />
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
              <h3 className="font-display text-xl text-[#0F4C3A]">{t("weakTopics")}</h3>
              {weakTopics.length ? (
                <div className="mt-4 space-y-3">
                  {weakTopics.map((wt) => (
                    <div key={wt.slug} className="rounded-2xl border border-[#fecaca] bg-[#fef2f2] p-4">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-[#991b1b]">{topicName(wt.slug)}</p>
                        <span className="text-sm font-extrabold text-[#dc2626]">{wt.acc}%</span>
                      </div>
                      <button
                        onClick={() => setLaunch({ gameKey: wt.slug === "madd" ? "madd-measure" : wt.slug === "qalqalah" ? "qalqalah-sort" : "flashcards", topicSlug: wt.slug })}
                        className="mt-2.5 rounded-xl bg-[#0F4C3A] px-3.5 py-1.5 text-[11px] font-bold text-white"
                      >
                        {t("practiceWeak")} →
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 rounded-2xl bg-[#ecfdf3] p-4 text-xs text-[#166534]">All practiced topics are above 78% accuracy — excellent consistency!</p>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ═══════════════════ TAB 5, 6, 7: AI STUDIO / TEACHER / ADMIN ═══════════════════ */}
      {tab === "studio" && staff && <StudioTab onPreview={(cfg) => setLaunch(cfg)} />}
      {tab === "teacher" && staff && <TeacherHubTab onLaunchLive={() => setTab("live")} />}
      {tab === "admin" && admin && <AdminControlTab />}

      {/* ───────── Avatar Selector Modal ───────── */}
      <Modal open={avatarModal} onClose={() => setAvatarModal(false)} title={t("chooseAvatar")} description="Unlock new original avatars automatically as you earn XP across Quran Games, Hifz, and Morajaa.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {QG_AVATARS.map((av) => {
            const unlocked = (profile.unlockedAvatars ?? ["lantern", "compass"]).includes(av.id) || student.points >= av.minXp;
            const active = profile.avatarId === av.id;
            return (
              <button
                key={av.id}
                disabled={!unlocked}
                onClick={async () => {
                  const ok = await updateProfile("avatar", { avatarId: av.id });
                  if (ok) { toast("Avatar updated!", av.nameEn); setAvatarModal(false); }
                }}
                className={cn(
                  "flex flex-col items-center rounded-2xl border-2 p-3 text-center transition",
                  active ? "border-[#D99B26] bg-[#fffbeb]" : unlocked ? "border-[#e3e8df] bg-white hover:border-[#0D9488]" : "border-dashed border-[#dce3de] opacity-55",
                )}
              >
                <StudentAvatar avatarId={av.id} size={52} />
                <span className="mt-2 text-xs font-bold text-[#0F4C3A]">{pickLang(lang, av.nameEn, av.nameFr, av.nameAr)}</span>
                <span className="mt-0.5 text-[10px] text-[#7c877f]">{unlocked ? (active ? "✓ Active" : t("unlocked")) : t("lockedAt", { xp: av.minXp })}</span>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* ───────── Reusable Game Engine Player Modal ───────── */}
      {launch && <GameEngineModal launch={launch} onClose={() => setLaunch(null)} />}
    </div>
  );
}

export function QuranGamesView() {
  return (
    <QgProvider>
      <QuranGamesInner />
    </QgProvider>
  );
}
