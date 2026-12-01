"use client";

// Read wall-clock time only from gameplay callbacks, never during React render.
function readEventTime(): number { return Date.now(); }

import { completionPercent } from "@/lib/school-progress";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Radio, SkipForward, Square, Trophy, Users, Volume2 } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { authFetch } from "@/lib/client-session";
import { cn } from "@/lib/utils";
import { gameSfx, playQuranAudio } from "@/lib/game-sound";
import type { QgLiveRoom } from "@/lib/types";
import { GeometricPattern, StudentAvatar, useQg } from "./art";
import type { LaunchGameConfig } from "./game-engine";

export function LiveArenaTab({ onLaunchGame }: { onLaunchGame: (cfg: LaunchGameConfig) => void }) {
  const { data, setData, toast } = useSchool();
  const { t, lang, student, staff, topics, topicName } = useQg();
  const [codeInput, setCodeInput] = useState("NOOR26");
  const [activeRoom, setActiveRoom] = useState<QgLiveRoom | null>(null);
  const [roleView, setRoleView] = useState<"host" | "player">("player");
  const [joining, setJoining] = useState(false);

  // Host creation form
  const [hostForm, setHostForm] = useState({
    title: "",
    mode: "team",
    topicSlug: "madd",
    customGameId: "",
    classId: String(data.classes[0]?.id ?? ""),
    questionCount: 6,
  });
  const [creating, setCreating] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState<{ qIdx: number; ok: boolean; explanation: string; correctIndex: number } | null>(null);
  const qShownAt = useRef(0);
  useEffect(() => { qShownAt.current = Date.now(); }, []);

  const pollRoom = useCallback(async (code: string) => {
    try {
      const res = await authFetch(`/api/quran-games/live?code=${encodeURIComponent(code)}`);
      if (!res.ok) return;
      const json = (await res.json()) as { room: QgLiveRoom };
      if (json.room) {
        setActiveRoom((prev) => {
          if (prev && prev.currentIndex !== json.room.currentIndex) {
            qShownAt.current = Date.now();
            setAnswerFeedback(null);
          }
          return json.room;
        });
      }
    } catch { /* ignore transient poll failure */ }
  }, []);

  useEffect(() => {
    if (!activeRoom || activeRoom.status === "finished") return;
    const timer = window.setInterval(() => void pollRoom(activeRoom.code), 1800);
    return () => window.clearInterval(timer);
  }, [activeRoom, pollRoom]);

  async function joinRoom(code: string) {
    if (!code.trim()) return;
    setJoining(true);
    try {
      const res = await authFetch("/api/quran-games/live", {
        method: "POST",
        body: JSON.stringify({ action: "join", code: code.trim().toUpperCase(), studentId: student.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not join room.");
      setActiveRoom(json.room as QgLiveRoom);
      setRoleView("player");
      qShownAt.current = Date.now();
      gameSfx.unlock();
      toast("Joined classroom competition!", `Room ${json.room.code}`);
    } catch (e) {
      toast("Could not join", e instanceof Error ? e.message : "Check the room code.", "error");
    } finally {
      setJoining(false);
    }
  }

  async function createRoom() {
    setCreating(true);
    try {
      const res = await authFetch("/api/quran-games/live", {
        method: "POST",
        body: JSON.stringify({
          action: "create",
          title: hostForm.title,
          mode: hostForm.mode,
          topicSlug: hostForm.topicSlug,
          customGameId: hostForm.customGameId ? Number(hostForm.customGameId) : null,
          classId: hostForm.classId ? Number(hostForm.classId) : null,
          questionCount: hostForm.questionCount,
          language: lang,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to launch room.");
      const room = json.room as QgLiveRoom;
      setActiveRoom(room);
      setRoleView("host");
      setData((cur) => ({ ...cur, qgLiveRooms: [room, ...cur.qgLiveRooms] }));
      toast("Classroom room live!", `Share join code ${room.code} with your students.`);
    } catch (e) {
      toast("Could not create room", e instanceof Error ? e.message : "Try again.", "error");
    } finally {
      setCreating(false);
    }
  }

  async function sendHostCommand(command: "start" | "pause" | "resume" | "next" | "finish" | "assign-team" | "kick", extra?: Record<string, unknown>) {
    if (!activeRoom) return;
    const res = await authFetch("/api/quran-games/live", {
      method: "POST",
      body: JSON.stringify({ action: "control", code: activeRoom.code, command, ...extra }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast("Control failed", json.error || "Try again.", "error");
      return;
    }
    const updated = json.room as QgLiveRoom;
    setActiveRoom(updated);
    setData((cur) => ({ ...cur, qgLiveRooms: cur.qgLiveRooms.map((r) => (r.id === updated.id ? updated : r)) }));
    if (command === "finish") {
      gameSfx.win();
      toast("Competition saved!", "All student scores and XP have been synced to profiles.");
    }
  }

  async function submitAnswer(choice: number) {
    if (!activeRoom) return;
    const res = await authFetch("/api/quran-games/live", {
      method: "POST",
      body: JSON.stringify({
        action: "answer",
        code: activeRoom.code,
        studentId: student.id,
        questionIndex: activeRoom.currentIndex,
        choice,
        responseMs: readEventTime() - qShownAt.current,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast("Answer not recorded", json.error || "Try again.", "error");
      return;
    }
    setActiveRoom(json.room as QgLiveRoom);
    setAnswerFeedback({ qIdx: activeRoom.currentIndex, ok: json.ok, explanation: json.explanation, correctIndex: json.correctIndex });
    if (json.ok) gameSfx.correct();
    else gameSfx.wrong();
  }

  // ───────── Active Room View (Host OR Student Player) ─────────
  if (activeRoom) {
    const q = activeRoom.questions[activeRoom.currentIndex];
    const me = activeRoom.participants.find((p) => p.studentId === student.id);
    const myAnswer = me?.answers?.[String(activeRoom.currentIndex)];
    const sortedPlayers = [...activeRoom.participants].sort((a, b) => b.score - a.score || b.correct - a.correct);
    const teamStandings = activeRoom.teams.map((tm) => {
      const members = activeRoom.participants.filter((p) => p.teamId === tm.id);
      return { ...tm, members, score: members.reduce((sum, m) => sum + m.score, 0) };
    }).sort((a, b) => b.score - a.score);

    const answeredCurrent = activeRoom.participants.filter((p) => Boolean(p.answers?.[String(activeRoom.currentIndex)])).length;

    return (
      <div className="space-y-5">
        {/* Room Header */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F4C3A] via-[#0f5c4a] to-[#0D9488] p-6 text-white shadow-xl">
          <GeometricPattern opacity={0.12} />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase text-[#fef3c7]">
                  <Radio size={12} className={activeRoom.status === "active" ? "animate-pulse text-[#4ade80]" : ""} /> {activeRoom.status}
                </span>
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold capitalize">{activeRoom.mode} mode</span>
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl">{activeRoom.title}</h2>
              <p className="mt-1 text-xs text-white/75">{t("liveRankingNote")}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="rounded-2xl border-2 border-[#E2B54A] bg-black/25 px-5 py-2.5 text-center">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#E2B54A]">Join Code</p>
                <p className="font-mono text-2xl font-extrabold tracking-[.22em]">{activeRoom.code}</p>
              </div>
              <button onClick={() => setActiveRoom(null)} className="rounded-xl bg-white/15 px-4 py-2.5 text-xs font-bold hover:bg-white/25">{t("back")}</button>
            </div>
          </div>

          {roleView === "host" && staff && (
            <div className="relative mt-5 flex flex-wrap items-center gap-2 border-t border-white/15 pt-4">
              {activeRoom.status === "lobby" && (
                <button onClick={() => void sendHostCommand("start")} className="inline-flex items-center gap-1.5 rounded-xl bg-[#E2B54A] px-4 py-2 text-xs font-extrabold text-[#0F4C3A]"><Play size={14} /> {t("liveStart")}</button>
              )}
              {activeRoom.status === "active" && (
                <>
                  <button onClick={() => void sendHostCommand("pause")} className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold"><Pause size={14} /> {t("livePause")}</button>
                  <button onClick={() => void sendHostCommand("next")} className="inline-flex items-center gap-1.5 rounded-xl bg-[#E2B54A] px-4 py-2 text-xs font-extrabold text-[#0F4C3A]"><SkipForward size={14} /> {t("liveNextQ")}</button>
                </>
              )}
              {activeRoom.status === "paused" && (
                <button onClick={() => void sendHostCommand("resume")} className="inline-flex items-center gap-1.5 rounded-xl bg-[#E2B54A] px-4 py-2 text-xs font-extrabold text-[#0F4C3A]"><Play size={14} /> {t("liveResume")}</button>
              )}
              {activeRoom.status !== "finished" && (
                <button onClick={() => void sendHostCommand("finish")} className="ms-auto inline-flex items-center gap-1.5 rounded-xl bg-[#dc2626] px-4 py-2 text-xs font-bold text-white"><Square size={13} /> {t("liveEndSave")}</button>
              )}
            </div>
          )}
        </div>

        {/* Team Scoreboard */}
        {activeRoom.teams.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-3">
            {teamStandings.map((tm, idx) => (
              <div key={tm.id} className="rounded-2xl p-4 text-white shadow-sm" style={{ background: tm.color }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">{idx === 0 && tm.score > 0 ? "🏆 " : ""}{tm.name}</span>
                  <span className="text-[11px] opacity-80">{tm.members.length} players</span>
                </div>
                <p className="mt-1 font-display text-3xl">{tm.score}</p>
              </div>
            ))}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
          {/* Active Question / Lobby / Podium */}
          <div className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
            {activeRoom.status === "lobby" && (
              <div className="py-10 text-center">
                <p className="text-4xl">🕌</p>
                <h3 className="mt-3 font-display text-2xl text-[#0F4C3A]">Waiting in Classroom Lobby</h3>
                <p className="mt-1 text-xs text-[#66776d]">
                  {activeRoom.participants.length} students connected · Code <strong className="font-mono text-[#0F4C3A]">{activeRoom.code}</strong>
                </p>
                {roleView === "player" && !me && (
                  <button onClick={() => void joinRoom(activeRoom.code)} className="mt-4 rounded-xl bg-[#0F4C3A] px-5 py-2.5 text-xs font-bold text-white">Join as {student.name}</button>
                )}
              </div>
            )}

            {activeRoom.status === "paused" && (
              <div className="py-12 text-center">
                <p className="text-4xl">⏸️</p>
                <h3 className="mt-2 font-display text-2xl text-[#0F4C3A]">Competition Paused by Teacher</h3>
                <p className="mt-1 text-xs text-[#66776d]">Take a breath — discussion time!</p>
              </div>
            )}

            {activeRoom.status === "active" && q && (
              <div>
                <div className="flex items-center justify-between text-xs font-bold text-[#0D9488]">
                  <span>Question {activeRoom.currentIndex + 1} / {activeRoom.questions.length}</span>
                  <span>{answeredCurrent} / {activeRoom.participants.length} answered</span>
                </div>
                <h3 className="mt-3 text-lg font-bold text-[#0F4C3A]">{q.prompt}</h3>
                {q.quranicText && (
                  <div className="mt-3 rounded-2xl border border-[#e8dfc8] bg-[#fcf9f0] p-4 text-center">
                    <p dir="rtl" lang="ar" className="nr-ar text-3xl leading-[2] text-[#0F4C3A]">{q.quranicText}</p>
                    {q.surahRef && <p className="text-[11px] font-semibold text-[#9a7b43]">{q.surahRef}</p>}
                    <button onClick={() => void playQuranAudio(q.globalAyah, q.quranicText)} className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#0F4C3A] px-3 py-1 text-xs font-semibold text-white"><Volume2 size={13} /> {t("listen")}</button>
                  </div>
                )}
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {q.options.map((opt, idx) => {
                    const chosen = myAnswer?.choice === idx;
                    const reveal = Boolean(myAnswer) || (roleView === "host" && answeredCurrent === activeRoom.participants.length && activeRoom.participants.length > 0);
                    return (
                      <button
                        key={idx}
                        disabled={roleView === "host" || Boolean(myAnswer)}
                        onClick={() => void submitAnswer(idx)}
                        className={cn(
                          "rounded-2xl border-2 px-4 py-3.5 text-start text-sm font-semibold transition",
                          !reveal && "border-[#e2e7df] bg-white hover:border-[#0D9488] hover:bg-[#f0fdfa]",
                          reveal && idx === q.correctIndex && "border-[#16a34a] bg-[#ecfdf3] text-[#14532d]",
                          chosen && idx !== q.correctIndex && "border-[#dc2626] bg-[#fef2f2] text-[#991b1b]",
                        )}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {answerFeedback && answerFeedback.qIdx === activeRoom.currentIndex && (
                  <div className="nr-pop mt-4 rounded-2xl bg-[#f4faf7] p-4">
                    <p className="text-xs font-bold text-[#0F4C3A]">{answerFeedback.ok ? `✓ ${t("correct")}` : `✕ ${t("incorrect")}`}</p>
                    <p className="mt-1 text-xs text-[#4d6259]">{answerFeedback.explanation}</p>
                  </div>
                )}
                {/* Real-time per-student answer monitor for Host */}
                {roleView === "host" && staff && (
                  <div className="mt-5 rounded-2xl border border-[#e3e8df] bg-[#fafbf8] p-4">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#0F4C3A]">📡 {t("liveAnswers")} ({answeredCurrent}/{activeRoom.participants.length})</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {activeRoom.participants.map((p) => {
                        const ans = p.answers?.[String(activeRoom.currentIndex)];
                        return (
                          <div key={p.studentId} className={cn("flex items-center justify-between rounded-xl px-3 py-2 text-xs", !ans ? "bg-white text-[#7c877f]" : ans.ok ? "bg-[#ecfdf3] text-[#14532d]" : "bg-[#fef2f2] text-[#991b1b]")}>
                            <span className="truncate font-semibold">{p.name}</span>
                            <span className="font-bold">{!ans ? "Thinking…" : `${ans.ok ? "✓" : "✕"} ${["A", "B", "C", "D"][ans.choice] ?? ""} (${(ans.responseMs / 1000).toFixed(1)}s)`}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeRoom.status === "finished" && (
              <div className="py-8 text-center">
                <Trophy size={48} className="mx-auto text-[#D99B26]" />
                <h3 className="mt-3 font-display text-3xl text-[#0F4C3A]">Competition Complete!</h3>
                <p className="mt-1 text-xs text-[#66776d]">All accuracy, participation, and improvement scores have been synced to student profiles.</p>
                {sortedPlayers[0] && (
                  <div className="mx-auto mt-5 flex w-fit items-center gap-3 rounded-2xl border border-[#fde68a] bg-[#fffbeb] px-5 py-3">
                    <StudentAvatar avatarId={sortedPlayers[0].avatarId} size={42} />
                    <div className="text-start">
                      <p className="text-xs font-bold text-[#92400e]">Top Fair-Play Scholar</p>
                      <p className="font-display text-lg text-[#0F4C3A]">{sortedPlayers[0].name} · {sortedPlayers[0].score} pts</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Real-Time Participant & Fair Leaderboard */}
          <aside className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
            <h4 className="flex items-center gap-2 font-display text-lg text-[#0F4C3A]"><Users size={17} /> Live Standings</h4>
            <p className="mt-0.5 text-[10px] text-[#7c877f]">Accuracy + Participation + Improvement</p>
            <ol className="mt-3 space-y-2">
              {sortedPlayers.map((p, rank) => {
                const acc = p.answered ? completionPercent(p.correct, p.answered) : 0;
                return (
                  <li key={p.studentId} className="flex items-center gap-2.5 rounded-2xl bg-[#f8faf8] p-2.5">
                    <span className="w-6 text-center text-xs font-extrabold text-[#9a7b43]">{["🥇", "🥈", "🥉"][rank] ?? rank + 1}</span>
                    <StudentAvatar avatarId={p.avatarId} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#0F4C3A]">{p.name}</p>
                      <p className="text-[10px] text-[#7c877f]">{p.correct}/{p.answered} ({acc}%)</p>
                      {roleView === "host" && staff && activeRoom.status === "lobby" && activeRoom.teams.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {activeRoom.teams.map((tm) => (
                            <button
                              key={tm.id}
                              onClick={() => void sendHostCommand("assign-team", { studentId: p.studentId, teamId: tm.id })}
                              className={cn("rounded-md px-1.5 py-0.5 text-[9px] font-bold text-white transition", p.teamId === tm.id ? "ring-2 ring-[#0F4C3A]" : "opacity-50 hover:opacity-100")}
                              style={{ background: tm.color }}
                            >
                              {tm.name.split(" ")[0]}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="text-xs font-extrabold text-[#0D9488]">{p.score}</span>
                  </li>
                );
              })}
              {!sortedPlayers.length && <p className="py-6 text-center text-xs text-[#7c877f]">Waiting for students to enter code {activeRoom.code}…</p>}
            </ol>
          </aside>
        </div>
      </div>
    );
  }

  // ───────── Main Live Classroom Hub (Join by Code + Host Launcher + Async Competitions) ─────────
  const asyncComps = data.qgAssignments.filter((a) => a.mode === "async_competition");

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Student Join Card */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F4C3A] to-[#0D9488] p-6 text-white shadow-lg">
          <GeometricPattern opacity={0.12} />
          <div className="relative">
            <span className="rounded-full bg-[#E2B54A]/20 px-3 py-1 text-[11px] font-bold text-[#fef3c7]">🎮 {t("liveJoinCode")}</span>
            <h3 className="mt-3 font-display text-2xl">Join a Live Classroom Game</h3>
            <p className="mt-1 text-xs text-white/80">{t("liveEnterCode")} (demo code: <strong className="font-mono text-[#E2B54A]">NOOR26</strong>)</p>
            <div className="mt-4 flex gap-2">
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="NOOR26"
                className="h-12 w-44 rounded-2xl border-2 border-white/25 bg-white/15 px-4 text-center font-mono text-lg font-extrabold tracking-[.22em] text-white placeholder:text-white/40 focus:border-[#E2B54A] focus:outline-none"
              />
              <button
                disabled={joining || codeInput.length < 4}
                onClick={() => void joinRoom(codeInput)}
                className="rounded-2xl bg-[#E2B54A] px-6 text-sm font-extrabold text-[#0F4C3A] shadow hover:bg-[#eab308] disabled:opacity-50"
              >
                {joining ? "..." : t("liveJoinBtn")}
              </button>
            </div>
            <p className="mt-3 text-[11px] text-white/70">{t("liveRankingNote")}</p>
          </div>
        </section>

        {/* Teacher Host Card (or Open Rooms list for students/parents) */}
        {staff ? (
          <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
            <h3 className="font-display text-2xl text-[#0F4C3A]">🏫 {t("liveHostTitle")}</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">Competition Title</span>
                <input className="input" value={hostForm.title} onChange={(e) => setHostForm({ ...hostForm, title: e.target.value })} placeholder="e.g. Friday Tajweed Cup — Madd & Qalqalah" />
              </label>
              <label>
                <span className="label">Mode</span>
                <select className="input" value={hostForm.mode} onChange={(e) => setHostForm({ ...hostForm, mode: e.target.value })}>
                  <option value="team">Team Competition</option>
                  <option value="individual">Individual Competition</option>
                  <option value="live">Live Classroom Screen</option>
                </select>
              </label>
              <label>
                <span className="label">Tajweed Topic or Custom Game</span>
                <select
                  className="input"
                  value={hostForm.customGameId ? `cg:${hostForm.customGameId}` : hostForm.topicSlug}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith("cg:")) setHostForm({ ...hostForm, customGameId: v.slice(3) });
                    else setHostForm({ ...hostForm, customGameId: "", topicSlug: v });
                  }}
                >
                  <optgroup label="Tajweed Topics">
                    {topics.map((tp) => <option key={tp.slug} value={tp.slug}>{topicName(tp.slug)}</option>)}
                  </optgroup>
                  {data.qgCustomGames.filter((g) => g.status === "published").length > 0 && (
                    <optgroup label="Published Studio Games">
                      {data.qgCustomGames.filter((g) => g.status === "published").map((g) => <option key={g.id} value={`cg:${g.id}`}>✨ {g.title}</option>)}
                    </optgroup>
                  )}
                </select>
              </label>
              <label>
                <span className="label">Class</span>
                <select className="input" value={hostForm.classId} onChange={(e) => setHostForm({ ...hostForm, classId: e.target.value })}>
                  {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label>
                <span className="label">Questions</span>
                <input type="number" min={4} max={20} className="input" value={hostForm.questionCount} onChange={(e) => setHostForm({ ...hostForm, questionCount: Number(e.target.value) })} />
              </label>
            </div>
            <button disabled={creating} onClick={() => void createRoom()} className="mt-4 w-full rounded-2xl bg-[#0F4C3A] py-3 text-sm font-bold text-white shadow hover:bg-[#155e49]">
              {creating ? "Creating..." : `🚀 ${t("liveLaunch")}`}
            </button>
          </section>
        ) : (
          <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
            <h3 className="font-display text-2xl text-[#0F4C3A]">Active Classroom Rooms</h3>
            <div className="mt-3 space-y-2.5">
              {data.qgLiveRooms.filter((r) => r.status !== "finished").map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-2xl border border-[#e2e7df] p-3.5">
                  <div>
                    <p className="text-sm font-bold text-[#0F4C3A]">{r.title}</p>
                    <p className="text-xs text-[#7c877f]">Code <strong className="font-mono">{r.code}</strong> · {r.participants.length} joined · {r.status}</p>
                  </div>
                  <button onClick={() => void joinRoom(r.code)} className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white">{t("liveJoinBtn")}</button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Existing Live Rooms & Async Homework Competitions */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
          <h4 className="font-display text-xl text-[#0F4C3A]">Recent Live Rooms</h4>
          <div className="mt-3 space-y-2">
            {data.qgLiveRooms.slice(0, 6).map((room) => (
              <div key={room.id} className="flex items-center justify-between rounded-2xl border border-[#e6ebe4] p-3">
                <div>
                  <p className="text-xs font-bold text-[#0F4C3A]">{room.title}</p>
                  <p className="text-[11px] text-[#7c877f]">Code <span className="font-mono font-bold">{room.code}</span> · {room.mode} · {room.participants.length} players · {room.status}</p>
                </div>
                <div className="flex gap-1.5">
                  {staff && room.status !== "finished" && (
                    <button onClick={() => { setActiveRoom(room); setRoleView("host"); }} className="rounded-xl bg-[#0F4C3A] px-3 py-1.5 text-xs font-bold text-white">Host View</button>
                  )}
                  <button onClick={() => { setActiveRoom(room); setRoleView("player"); }} className="rounded-xl border border-[#dfe5dc] px-3 py-1.5 text-xs font-semibold text-[#0F4C3A]">Open</button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
          <h4 className="font-display text-xl text-[#0F4C3A]">Asynchronous Homework Competitions</h4>
          <p className="text-xs text-[#7c877f]">Compete at home before the deadline — ranked fairly by accuracy and effort.</p>
          <div className="mt-3 space-y-2.5">
            {asyncComps.length ? asyncComps.map((a) => {
              const cg = a.customGameId ? data.qgCustomGames.find((g) => g.id === a.customGameId) : undefined;
              return (
                <div key={a.id} className="flex items-center justify-between rounded-2xl border border-[#fde68a] bg-[#fffbeb] p-3.5">
                  <div>
                    <p className="text-xs font-bold text-[#92400e]">{cg?.title ?? a.gameKey} · {a.dueDate ? `Due ${a.dueDate}` : "Open"}</p>
                    <p className="mt-0.5 text-[11px] text-[#785a22]">{a.note || "Accuracy & improvement competition"}</p>
                  </div>
                  <button
                    onClick={() => onLaunchGame({ gameKey: a.gameKey, topicSlug: a.topicSlug ?? undefined, difficulty: a.difficulty, customGame: cg })}
                    className="rounded-xl bg-[#D99B26] px-4 py-2 text-xs font-bold text-white hover:bg-[#b47f1d]"
                  >
                    {t("playNow")}
                  </button>
                </div>
              );
            }) : <p className="py-6 text-center text-xs text-[#7c877f]">No asynchronous competitions scheduled yet.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
