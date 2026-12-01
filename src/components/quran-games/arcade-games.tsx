"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// Clock readings occur only in effects and interaction callbacks.
const readClock = () => Date.now();
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Heart, KeyRound, ShieldAlert, Volume2, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { gameSfx, playQuranAudio } from "@/lib/game-sound";
import { shuffleArr, type PlayableQuestion } from "@/lib/qg-hifz";
import { useQg } from "./art";
import type { CoreGameProps } from "./core-games";

// ───────────────────────── GAME 6: TAJWEED BIRDS (REAL-TIME FLYING GATES) ─────────────────────────

export function TajweedBirdsGame({ questions, difficulty, onFinish }: CoreGameProps) {
  const { t } = useQg();
  const deck = useMemo(() => shuffleArr(questions).slice(0, 7), [questions]);
  const [qIdx, setQIdx] = useState(0);
  const [lane, setLane] = useState(1); // 0 = top, 1 = mid, 2 = bottom
  const [gateX, setGateX] = useState(100); // % from left
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [flash, setFlash] = useState<"ok" | "bad" | null>(null);
  const [paused, setPaused] = useState(false);

  const laneRef = useRef(1);
  useEffect(() => { laneRef.current = lane; }, [lane]);
  const livesRef = useRef(3);
  useEffect(() => { livesRef.current = lives; }, [lives]);
  const qIdxRef = useRef(0);
  useEffect(() => { qIdxRef.current = qIdx; }, [qIdx]);
  const detailsRef = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const finishedRef = useRef(false);
  const waveStartRef = useRef(0);
  useEffect(() => { waveStartRef.current = readClock(); }, []);

  const q = deck[qIdx];
  // Present 3 gates per wave (always includes the correct option + 2 distractors)
  const gates = useMemo(() => {
    if (!q) return [];
    const correctOpt = { idx: q.correctIndex, label: q.options[q.correctIndex] };
    const others = shuffleArr(q.options.map((label, idx) => ({ idx, label })).filter((o) => o.idx !== q.correctIndex)).slice(0, 2);
    return shuffleArr([correctOpt, ...others]);
  }, [q]);
  const gatesRef = useRef(gates);
  useEffect(() => { gatesRef.current = gates; }, [gates]);

  const endNow = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const det = detailsRef.current;
    const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 3500;
    onFinish({ questionsTotal: det.length || 1, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
  }, [onFinish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "w") { e.preventDefault(); setLane((l) => Math.max(0, l - 1)); gameSfx.step(); }
      if (e.key === "ArrowDown" || e.key === "s") { e.preventDefault(); setLane((l) => Math.min(2, l + 1)); gameSfx.step(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!q || paused || finishedRef.current) return;
    let raf = 0;
    let last = performance.now();
    let x = 100;
    const speed = (difficulty === 3 ? 13 : difficulty === 2 ? 10 : 7.8) + qIdx * 0.7; // % per second

    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      x -= speed * dt;
      setGateX(x);
      if (x <= 18) {
        // Collision check at bird X = 18%
        const hitGate = gatesRef.current[laneRef.current];
        const ok = hitGate?.idx === q.correctIndex;
        detailsRef.current.push({ topicSlug: q.topicSlug, ok, responseMs: readClock() - waveStartRef.current });
        setPaused(true);
        setFlash(ok ? "ok" : "bad");
        if (ok) {
          gameSfx.correct();
          setScore((s) => s + 120);
        } else {
          gameSfx.wrong();
          const nextLives = livesRef.current - 1;
          setLives(nextLives);
          if (nextLives <= 0) {
            window.setTimeout(endNow, 900);
            return;
          }
        }
        window.setTimeout(() => {
          setFlash(null);
          if (qIdxRef.current + 1 >= deck.length) {
            endNow();
          } else {
            waveStartRef.current = readClock();
            setGateX(100);
            setQIdx((i) => i + 1);
            setPaused(false);
          }
        }, 950);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [q, qIdx, paused, difficulty, deck.length, endNow]);

  if (!q) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-[#e2e7df]">
        <span className="text-xs font-bold text-[#0F4C3A]">🐦 Wave {qIdx + 1} / {deck.length} · {score} pts</span>
        <p className="text-[11px] font-semibold text-[#0D9488]">{t("birdsHelp")}</p>
        <div className="flex items-center gap-1">{[0, 1, 2].map((i) => <Heart key={i} size={17} className={i < lives ? "fill-[#dc2626] text-[#dc2626]" : "text-[#d6dcd7]"} />)}</div>
      </div>

      {/* Question Banner */}
      <div className="rounded-2xl border border-[#e3e8df] bg-white p-4 text-center shadow-sm">
        <p className="text-sm font-bold text-[#0F4C3A]">{q.prompt}</p>
        {q.quranicText && (
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
            <span dir="rtl" lang="ar" className="nr-ar text-2xl text-[#0F4C3A]">{q.quranicText}</span>
            <button onClick={() => void playQuranAudio(q.globalAyah, q.quranicText)} className="inline-flex items-center gap-1 rounded-full bg-[#e6f4ef] px-2.5 py-1 text-[11px] font-bold text-[#0F4C3A]"><Volume2 size={13} />{t("listen")}</button>
          </div>
        )}
      </div>

      {/* Interactive Sky Courtyard Stage */}
      <div className="relative h-[300px] overflow-hidden rounded-3xl border-2 border-[#0D9488]/30 bg-gradient-to-b from-[#bae6fd] via-[#e0f2fe] to-[#d1fae5] shadow-inner select-none" dir="ltr">
        {/* Clickable 3 altitude lanes */}
        {[0, 1, 2].map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => { setLane(l); gameSfx.step(); }}
            style={{ top: `${l * 33.33}%`, height: "33.33%" }}
            className={cn(
              "absolute inset-x-0 border-b border-dashed border-[#0F4C3A]/10 text-start transition last:border-0",
              lane === l ? "bg-white/25" : "hover:bg-white/10",
            )}
            aria-label={`Fly to lane ${l + 1}`}
          />
        ))}

        {/* Emerald & Gold Songbird */}
        <div
          className="pointer-events-none absolute start-[12%] z-20 -translate-y-1/2 transition-all duration-150"
          style={{ top: `${lane * 33.33 + 16.6}%` }}
        >
          <svg width="56" height="44" viewBox="0 0 56 44" fill="none">
            <ellipse cx="26" cy="24" rx="16" ry="11" fill="#0F4C3A" />
            <path d="M16 20c5-11 16-12 20-3" fill="#0D9488" />
            <path d="M40 21l11 3-11 4v-7Z" fill="#D99B26" />
            <circle cx="34" cy="20" r="2.6" fill="#fff" />
            <circle cx="35" cy="20" r="1.2" fill="#0F4C3A" />
            <path d="M8 19l9 5-9 6 3-5.5L8 19Z" fill="#E2B54A" />
          </svg>
        </div>

        {/* 3 Scrolling Answer Gates */}
        {gates.map((g, gLane) => (
          <div
            key={`${qIdx}-${gLane}`}
            onClick={() => { setLane(gLane); gameSfx.step(); }}
            style={{ left: `${Math.max(14, gateX)}%`, top: `${gLane * 33.33 + 5}%`, height: "24%" }}
            className={cn(
              "absolute z-10 flex min-w-[140px] max-w-[230px] cursor-pointer items-center justify-center rounded-2xl border-2 px-3 text-center text-xs font-bold shadow-md transition-colors",
              flash && g.idx === q.correctIndex ? "border-[#16a34a] bg-[#ecfdf3] text-[#14532d]"
                : flash === "bad" && lane === gLane ? "border-[#dc2626] bg-[#fef2f2] text-[#991b1b]"
                : lane === gLane ? "border-[#D99B26] bg-white text-[#0F4C3A] ring-2 ring-[#E2B54A]"
                : "border-[#0F4C3A]/25 bg-white/95 text-[#0F4C3A]",
            )}
          >
            <span className="line-clamp-2">{g.label}</span>
          </div>
        ))}

        {flash && (
          <div className={cn("nr-pop pointer-events-none absolute inset-x-0 bottom-3 z-30 mx-auto w-fit rounded-full px-4 py-1.5 text-xs font-bold text-white shadow", flash === "ok" ? "bg-[#16a34a]" : "bg-[#dc2626]")}>
            {flash === "ok" ? `✓ ${t("correct")}` : `✕ ${q.options[q.correctIndex]}`}
          </div>
        )}
      </div>

      {/* Explicit lane buttons for easy touch/mobile play */}
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((l) => (
          <button
            key={l}
            onClick={() => { setLane(l); gameSfx.step(); }}
            className={cn("rounded-xl py-2.5 text-xs font-bold transition", lane === l ? "bg-[#0F4C3A] text-white" : "bg-white text-[#52665c] ring-1 ring-[#dfe5dc]")}
          >
            {l === 0 ? "▲ Top Gate" : l === 1 ? "● Mid Gate" : "▼ Low Gate"}
          </button>
        ))}
      </div>
    </div>
  );
}

// ───────────────────────── GAME 7: TAJWEED TURBO (RACING TRACK) ─────────────────────────

export function TajweedTurboGame({ questions, difficulty, onFinish }: CoreGameProps) {
  const { t, topicName } = useQg();
  const deck = useMemo(() => shuffleArr(questions).slice(0, 8), [questions]);
  const [multiplayer, setMultiplayer] = useState(false);
  const [idx, setIdx] = useState(0);
  const [speed, setSpeed] = useState(90); // km/h
  const [progress, setProgress] = useState(0); // 0..100
  const [p2Progress, setP2Progress] = useState(0);
  const [rivals, setRivals] = useState<[number, number]>([0, 0]);
  const [picked, setPicked] = useState<number | null>(null);
  const qStart = useRef(0);
  useEffect(() => { qStart.current = readClock(); }, []);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const q = deck[idx];

  useEffect(() => {
    if (multiplayer) return;
    const rivalPace = difficulty === 3 ? 2.4 : difficulty === 2 ? 1.8 : 1.3;
    const timer = window.setInterval(() => {
      setRivals(([a, b]) => [Math.min(96, a + Math.random() * rivalPace), Math.min(94, b + Math.random() * (rivalPace * 0.85))]);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [difficulty, multiplayer]);

  if (!q) return null;
  const activePlayer = multiplayer ? idx % 2 : 0;

  function choose(i: number) {
    if (picked !== null) return;
    setPicked(i);
    const ok = i === q.correctIndex;
    details.current.push({ topicSlug: q.topicSlug, ok, responseMs: readClock() - qStart.current });
    const step = multiplayer ? Math.ceil(100 / (deck.length / 2)) : Math.ceil(100 / deck.length);
    if (ok) {
      gameSfx.correct();
      setSpeed((s) => Math.min(240, s + 35));
      if (multiplayer && activePlayer === 1) setP2Progress((p) => Math.min(100, p + step));
      else setProgress((p) => Math.min(100, p + step));
    } else {
      gameSfx.wrong();
      setSpeed((s) => Math.max(55, s - 30));
    }
    window.setTimeout(() => {
      if (idx + 1 >= deck.length) {
        const det = details.current;
        const avg = det.length ? Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length) : 3500;
        onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
        return;
      }
      setPicked(null);
      setIdx((n) => n + 1);
      qStart.current = readClock();
    }, ok ? 900 : 1500);
  }

  return (
    <div className="space-y-4">
      {/* Oasis Track + Speedometer */}
      <div className="rounded-3xl bg-gradient-to-r from-[#0F4C3A] via-[#134e4a] to-[#0f172a] p-5 text-white shadow-lg" dir="ltr">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E2B54A] px-3 py-1 text-xs font-extrabold text-[#0F4C3A]"><Zap size={13} /> {speed} km/h</span>
            <button
              type="button"
              onClick={() => setMultiplayer(!multiplayer)}
              className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-white hover:bg-white/25"
            >
              {multiplayer ? `🏁 ${t("turboRelay")}` : `🏎️ ${t("turboSolo")}`}
            </button>
          </div>
          <span className="text-xs font-semibold text-[#5eead4]">
            {multiplayer ? `Turn: Player ${activePlayer + 1} · ` : `${t("turboLap")}: ${Math.min(100, progress)}% · `}{idx + 1}/{deck.length}
          </span>
        </div>
        <div className="space-y-2.5">
          {(multiplayer
            ? [
                { label: activePlayer === 0 ? "Player 1 (Turn)" : "Player 1", pos: progress, color: "#E2B54A", icon: "🏎️" },
                { label: activePlayer === 1 ? "Player 2 (Turn)" : "Player 2", pos: p2Progress, color: "#5eead4", icon: "🚗" },
              ]
            : [
                { label: "You", pos: progress, color: "#E2B54A", icon: "🏎️" },
                { label: "Oasis Racer", pos: rivals[0], color: "#5eead4", icon: "🚗" },
                { label: "Dune Runner", pos: rivals[1], color: "#93c5fd", icon: "🚙" },
              ]
          ).map((lane) => (
            <div key={lane.label} className="relative h-9 overflow-hidden rounded-full bg-white/10 px-2">
              <div className="absolute inset-y-0 start-0 opacity-30 transition-all duration-500" style={{ width: `${lane.pos}%`, background: lane.color }} />
              <div className="absolute top-1.5 text-xl transition-all duration-500" style={{ left: `calc(${Math.min(89, lane.pos)}% + 4px)` }}>{lane.icon}</div>
              <span className="absolute end-3 top-2.5 text-[10px] font-bold text-white/70">{lane.label} 🏁</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
        <span className="rounded-full bg-[#fff7ed] px-3 py-1 text-[11px] font-bold text-[#c2410c]">{topicName(q.topicSlug)}</span>
        <h3 className="mt-3 text-base font-bold text-[#0F4C3A]">{q.prompt}</h3>
        {q.quranicText && <p dir="rtl" lang="ar" className="nr-ar mt-3 rounded-2xl bg-[#fcf9f0] py-3 text-center text-3xl text-[#0F4C3A]">{q.quranicText}</p>}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {q.options.map((opt, i) => (
            <button
              key={i}
              disabled={picked !== null}
              onClick={() => choose(i)}
              className={cn(
                "rounded-2xl border-2 px-4 py-3 text-start text-sm font-semibold transition",
                picked === null && "border-[#e2e7df] bg-white hover:border-[#EA580C] hover:bg-[#fff7ed]",
                picked !== null && i === q.correctIndex && "border-[#16a34a] bg-[#ecfdf3] text-[#14532d]",
                picked === i && i !== q.correctIndex && "nr-shake border-[#dc2626] bg-[#fef2f2] text-[#991b1b]",
              )}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── GAME 8: TAJWEED MAZE RUNNER (INTERACTIVE 2D LABYRINTH) ─────────────────────────

// 0 = open path, 1 = wall, 2 = golden locked gate, 3 = goal sanctuary
const MAZE_MAPS: Record<number, number[][]> = {
  1: [
    [0, 0, 2, 0, 1],
    [1, 1, 0, 1, 0],
    [0, 0, 0, 2, 0],
    [0, 1, 1, 1, 0],
    [0, 2, 0, 0, 3],
  ],
  2: [
    [0, 0, 1, 0, 2, 0, 1],
    [1, 0, 1, 0, 1, 0, 0],
    [0, 2, 0, 0, 1, 2, 0],
    [0, 1, 1, 0, 0, 1, 0],
    [0, 0, 2, 1, 0, 0, 0],
    [1, 1, 0, 1, 1, 2, 1],
    [0, 0, 0, 0, 0, 0, 3],
  ],
  3: [
    [0, 2, 0, 1, 0, 2, 0],
    [1, 1, 0, 1, 0, 1, 0],
    [0, 0, 0, 2, 0, 0, 0],
    [0, 1, 1, 1, 1, 1, 2],
    [0, 2, 0, 0, 0, 1, 0],
    [1, 1, 0, 1, 0, 0, 0],
    [0, 0, 0, 1, 2, 0, 3],
  ],
};

export function TajweedMazeGame({ questions, difficulty, onFinish }: CoreGameProps) {
  const { t } = useQg();
  const [mazeLevel, setMazeLevel] = useState<number>(Math.max(1, Math.min(3, difficulty)));
  const baseMap = MAZE_MAPS[mazeLevel] ?? MAZE_MAPS[1];
  const size = baseMap.length;
  const deck = useMemo(() => shuffleArr(questions), [questions]);

  const [pos, setPos] = useState<[number, number]>([0, 0]);
  const [unlockedGates, setUnlockedGates] = useState<Set<string>>(() => new Set());
  const [gateModal, setGateModal] = useState<{ r: number; c: number; q: PlayableQuestion } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [mazeScore, setMazeScore] = useState(0);
  const qCursor = useRef(0);
  const qStart = useRef(0);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const move = useCallback((dr: number, dc: number) => {
    if (gateModal) return;
    const nr = pos[0] + dr;
    const nc = pos[1] + dc;
    if (nr < 0 || nc < 0 || nr >= size || nc >= size) return;
    const cell = baseMap[nr][nc];
    if (cell === 1) return; // wall
    const key = `${nr},${nc}`;
    if (cell === 2 && !unlockedGates.has(key)) {
      const q = deck[qCursor.current % deck.length];
      qCursor.current++;
      qStart.current = readClock();
      setPicked(null);
      setGateModal({ r: nr, c: nc, q });
      return;
    }
    gameSfx.step();
    setPos([nr, nc]);
    if (cell === 3) {
      gameSfx.win();
      const det = details.current.length ? details.current : [{ topicSlug: deck[0]?.topicSlug ?? "tafkheem", ok: true, responseMs: 2500 }];
      const avg = Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length);
      window.setTimeout(() => onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det }), 450);
    }
  }, [baseMap, size, pos, unlockedGates, gateModal, deck, onFinish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp") { e.preventDefault(); move(-1, 0); }
      if (e.key === "ArrowDown") { e.preventDefault(); move(1, 0); }
      if (e.key === "ArrowLeft") { e.preventDefault(); move(0, -1); }
      if (e.key === "ArrowRight") { e.preventDefault(); move(0, 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  function solveGate(optIdx: number) {
    if (!gateModal || picked !== null) return;
    setPicked(optIdx);
    const ok = optIdx === gateModal.q.correctIndex;
    details.current.push({ topicSlug: gateModal.q.topicSlug, ok, responseMs: readClock() - qStart.current });
    if (ok) {
      gameSfx.unlock();
      setMazeScore((s) => s + 150 * mazeLevel);
      window.setTimeout(() => {
        setUnlockedGates((prev) => new Set([...prev, `${gateModal.r},${gateModal.c}`]));
        setPos([gateModal.r, gateModal.c]);
        setGateModal(null);
      }, 750);
    } else {
      gameSfx.wrong();
      window.setTimeout(() => setGateModal(null), 1300);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-[#e2e7df]">
        <div className="flex items-center gap-1.5">
          {[1, 2, 3].map((lv) => (
            <button
              key={lv}
              onClick={() => { setMazeLevel(lv); setPos([0, 0]); setUnlockedGates(new Set()); }}
              className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", mazeLevel === lv ? "bg-[#7C3AED] text-white" : "bg-[#f3e8ff] text-[#6d28d9]")}
            >
              {t("mazeLevel")} {lv}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-semibold text-[#52665c]">{t("mazeHelp")}</span>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[#fef3c7] px-2.5 py-1 text-xs font-bold text-[#92400e]">{t("mazeScore")}: {mazeScore}</span>
          <span className="rounded-full bg-[#f3e8ff] px-3 py-1 text-xs font-bold text-[#6d28d9]">⏱ {elapsed}s</span>
        </div>
      </div>

      <div className="grid items-center gap-6 lg:grid-cols-[1fr_240px]">
        <div className="mx-auto w-full max-w-[420px] rounded-3xl border-4 border-[#0F4C3A] bg-[#0F4C3A] p-3 shadow-xl" dir="ltr">
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
            {baseMap.map((row, r) => row.map((cell, c) => {
              const isMe = pos[0] === r && pos[1] === c;
              const isUnlocked = unlockedGates.has(`${r},${c}`);
              const isAdj = Math.abs(pos[0] - r) + Math.abs(pos[1] - c) === 1 && cell !== 1;
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => { if (isAdj) move(r - pos[0], c - pos[1]); }}
                  className={cn(
                    "grid aspect-square place-items-center rounded-xl text-lg font-bold transition",
                    cell === 1 && "cursor-default bg-[#0a2f24]",
                    cell !== 1 && "bg-[#f4f1e6]",
                    isAdj && "ring-2 ring-[#0D9488] hover:bg-[#ccfbf1]",
                    cell === 2 && !isUnlocked && "bg-[#fef3c7] ring-2 ring-[#D99B26]",
                    cell === 3 && "bg-gradient-to-br from-[#D99B26] to-[#f59e0b] text-white",
                    isMe && "!bg-[#0D9488] text-white shadow-md scale-105",
                  )}
                >
                  {isMe ? "🧭" : cell === 3 ? "🏆" : cell === 2 && !isUnlocked ? <KeyRound size={18} className="text-[#b45309]" /> : ""}
                </button>
              );
            }))}
          </div>
        </div>

        {/* Mobile / Desktop D-pad */}
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm" dir="ltr">
          <button onClick={() => move(-1, 0)} aria-label="Up" className="grid h-12 w-12 place-items-center rounded-2xl bg-[#0F4C3A] text-white hover:bg-[#155e49]"><ArrowUp size={20} /></button>
          <div className="flex gap-2">
            <button onClick={() => move(0, -1)} aria-label="Left" className="grid h-12 w-12 place-items-center rounded-2xl bg-[#0F4C3A] text-white hover:bg-[#155e49]"><ArrowLeft size={20} /></button>
            <button onClick={() => move(1, 0)} aria-label="Down" className="grid h-12 w-12 place-items-center rounded-2xl bg-[#0F4C3A] text-white hover:bg-[#155e49]"><ArrowDown size={20} /></button>
            <button onClick={() => move(0, 1)} aria-label="Right" className="grid h-12 w-12 place-items-center rounded-2xl bg-[#0F4C3A] text-white hover:bg-[#155e49]"><ArrowRight size={20} /></button>
          </div>
          <p className="mt-2 text-center text-[11px] text-[#7c877f]">Gates unlocked: {unlockedGates.size}</p>
        </div>
      </div>

      {/* Intersection Question Gate Overlay */}
      {gateModal && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-[#09241b]/65 p-4 backdrop-blur-sm">
          <div className="nr-pop w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-[#D99B26]">🔑 Unlock Maze Gate</p>
            <h3 className="mt-2 text-base font-bold text-[#0F4C3A]">{gateModal.q.prompt}</h3>
            {gateModal.q.quranicText && <p dir="rtl" lang="ar" className="nr-ar mt-3 rounded-2xl bg-[#fcf9f0] py-3 text-center text-3xl text-[#0F4C3A]">{gateModal.q.quranicText}</p>}
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {gateModal.q.options.map((opt, i) => (
                <button
                  key={i}
                  disabled={picked !== null}
                  onClick={() => solveGate(i)}
                  className={cn(
                    "rounded-2xl border-2 px-3.5 py-3 text-start text-xs font-semibold transition",
                    picked === null && "border-[#e2e7df] hover:border-[#7C3AED] hover:bg-[#faf5ff]",
                    picked !== null && i === gateModal.q.correctIndex && "border-[#16a34a] bg-[#ecfdf3]",
                    picked === i && i !== gateModal.q.correctIndex && "nr-shake border-[#dc2626] bg-[#fef2f2]",
                  )}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── GAME 9: BRICK BREAKER CHALLENGE (HTML5 CANVAS PADDLE & BALL) ─────────────────────────

type Brick = { x: number; y: number; w: number; h: number; color: string; bonus: boolean; alive: boolean; row: number };

export function BrickBreakerGame({ questions, difficulty, onFinish }: CoreGameProps) {
  const { t } = useQg();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const deck = useMemo(() => shuffleArr(questions), [questions]);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [bricksLeft, setBricksLeft] = useState(15);
  const [activeQ, setActiveQ] = useState<{ q: PlayableQuestion; targetRow: number; bonus: boolean } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  const bricksRef = useRef<Brick[]>([]);
  const paddleXRef = useRef(260);
  const ballRef = useRef({ x: 300, y: 260, vx: 3.1, vy: -3.2 });
  const pausedRef = useRef(false);
  const qCursor = useRef(0);
  const qStart = useRef(0);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const endedRef = useRef(false);

  const finishGame = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    const det = details.current.length ? details.current : [{ topicSlug: deck[0]?.topicSlug ?? "sifaat", ok: true, responseMs: 3000 }];
    const avg = Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length);
    onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
  }, [deck, onFinish]);

  // Initialize bricks once
  useEffect(() => {
    const colors = ["#0F4C3A", "#0D9488", "#2563EB"];
    const list: Brick[] = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const bonus = row === 0 && col === 2;
        list.push({ x: 24 + col * 112, y: 24 + row * 34, w: 102, h: 24, color: bonus ? "#D99B26" : colors[row], bonus, alive: true, row });
      }
    }
    bricksRef.current = list;
    const spd = difficulty === 3 ? 3.8 : difficulty === 2 ? 3.2 : 2.6;
    ballRef.current = { x: 300, y: 240, vx: spd, vy: -spd };
  }, [difficulty]);

  useEffect(() => {
    pausedRef.current = Boolean(activeQ);
  }, [activeQ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pausedRef.current) return;
      if (e.key === "ArrowLeft" || e.key === "a") { e.preventDefault(); paddleXRef.current = Math.max(54, paddleXRef.current - 34); }
      if (e.key === "ArrowRight" || e.key === "d") { e.preventDefault(); paddleXRef.current = Math.min(546, paddleXRef.current + 34); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Canvas physics loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;

    const loop = () => {
      ctx.clearRect(0, 0, 600, 340);
      // Background
      const grad = ctx.createLinearGradient(0, 0, 0, 340);
      grad.addColorStop(0, "#0b2e24");
      grad.addColorStop(1, "#134e4a");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 600, 340);

      // Draw bricks
      for (const b of bricksRef.current) {
        if (!b.alive) continue;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 7);
        ctx.fill();
        if (b.bonus) {
          ctx.fillStyle = "#fff";
          ctx.font = "bold 12px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("★ BONUS", b.x + b.w / 2, b.y + 16);
        }
      }

      // Draw paddle
      const px = paddleXRef.current;
      ctx.fillStyle = "#E2B54A";
      ctx.beginPath();
      ctx.roundRect(px - 52, 308, 104, 13, 7);
      ctx.fill();

      // Update & draw ball
      const ball = ballRef.current;
      if (!pausedRef.current && !endedRef.current) {
        ball.x += ball.vx;
        ball.y += ball.vy;
        if (ball.x < 10 || ball.x > 590) { ball.vx *= -1; gameSfx.bounce(); }
        if (ball.y < 10) { ball.vy *= -1; gameSfx.bounce(); }
        // Paddle bounce
        if (ball.y >= 298 && ball.y <= 316 && ball.x >= px - 56 && ball.x <= px + 56 && ball.vy > 0) {
          ball.vy *= -1;
          ball.vx = Math.max(-4.8, Math.min(4.8, (ball.x - px) * 0.085));
          gameSfx.bounce();
        }
        // Missed ball
        if (ball.y > 345) {
          gameSfx.wrong();
          ball.x = 300; ball.y = 240; ball.vy = -Math.abs(ball.vy);
          setLives((prev) => {
            const next = prev - 1;
            if (next <= 0) window.setTimeout(finishGame, 350);
            return next;
          });
        }
        // Brick hit -> trigger quick Tajweed question to shatter row!
        for (const b of bricksRef.current) {
          if (!b.alive) continue;
          if (ball.x + 8 >= b.x && ball.x - 8 <= b.x + b.w && ball.y + 8 >= b.y && ball.y - 8 <= b.y + b.h) {
            ball.vy *= -1;
            b.alive = false;
            gameSfx.brick();
            setScore((s) => s + (b.bonus ? 150 : 50));
            const remaining = bricksRef.current.filter((x) => x.alive).length;
            setBricksLeft(remaining);
            if (remaining === 0) {
              gameSfx.win();
              window.setTimeout(finishGame, 500);
            } else {
              const q = deck[qCursor.current % deck.length];
              qCursor.current++;
              qStart.current = readClock();
              setPicked(null);
              setActiveQ({ q, targetRow: b.row, bonus: b.bonus });
            }
            break;
          }
        }
      }

      ctx.fillStyle = "#fef3c7";
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, 9, 0, Math.PI * 2);
      ctx.fill();

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [deck, finishGame]);

  function answerBrick(optIdx: number) {
    if (!activeQ || picked !== null) return;
    setPicked(optIdx);
    const ok = optIdx === activeQ.q.correctIndex;
    details.current.push({ topicSlug: activeQ.q.topicSlug, ok, responseMs: readClock() - qStart.current });
    if (ok) {
      gameSfx.correct();
      // Shatter 2 extra bricks in that row on a correct answer!
      let broken = 0;
      bricksRef.current = bricksRef.current.map((b) => {
        if (b.alive && (b.row === activeQ.targetRow || activeQ.bonus) && broken < 2) {
          broken++;
          return { ...b, alive: false };
        }
        return b;
      });
      setScore((s) => s + (activeQ.bonus ? 250 : 120));
      const remaining = bricksRef.current.filter((x) => x.alive).length;
      setBricksLeft(remaining);
      window.setTimeout(() => {
        setActiveQ(null);
        if (remaining === 0) finishGame();
      }, 750);
    } else {
      gameSfx.wrong();
      window.setTimeout(() => setActiveQ(null), 1200);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-[#e2e7df]">
        <span className="text-xs font-bold text-[#2563EB]">🧱 Bricks: {bricksLeft} · {score} pts</span>
        <span className="text-[11px] text-[#52665c]">{t("brickHelp")}</span>
        <div className="flex items-center gap-1">{[0, 1, 2].map((i) => <Heart key={i} size={17} className={i < lives ? "fill-[#dc2626] text-[#dc2626]" : "text-[#d6dcd7]"} />)}</div>
      </div>

      <div className="relative mx-auto w-full max-w-[600px] overflow-hidden rounded-3xl border-4 border-[#0F4C3A] shadow-xl">
        <canvas
          ref={canvasRef}
          width={600}
          height={340}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            paddleXRef.current = Math.max(54, Math.min(546, ((e.clientX - rect.left) / rect.width) * 600));
          }}
          onTouchMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const touch = e.touches[0];
            if (touch) paddleXRef.current = Math.max(54, Math.min(546, ((touch.clientX - rect.left) / rect.width) * 600));
          }}
          className="block w-full touch-none"
        />
        {activeQ && (
          <div className="nr-pop absolute inset-0 flex items-center justify-center bg-[#09241b]/88 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#D99B26]">{activeQ.bonus ? "★ BONUS BRICK BLAST!" : "🧱 Shatter the Row!"}</p>
              <h3 className="mt-1.5 text-sm font-bold text-[#0F4C3A]">{activeQ.q.prompt}</h3>
              {activeQ.q.quranicText && <p dir="rtl" lang="ar" className="nr-ar mt-2 rounded-xl bg-[#fcf9f0] py-2 text-center text-2xl text-[#0F4C3A]">{activeQ.q.quranicText}</p>}
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {activeQ.q.options.map((opt, i) => (
                  <button
                    key={i}
                    disabled={picked !== null}
                    onClick={() => answerBrick(i)}
                    className={cn(
                      "rounded-xl border-2 px-3 py-2.5 text-start text-xs font-semibold transition",
                      picked === null && "border-[#e2e7df] hover:border-[#2563EB] hover:bg-[#eff6ff]",
                      picked !== null && i === activeQ.q.correctIndex && "border-[#16a34a] bg-[#ecfdf3]",
                      picked === i && i !== activeQ.q.correctIndex && "nr-shake border-[#dc2626] bg-[#fef2f2]",
                    )}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── GAME 10: TAJWEED CHASE (TIMED DESERT ESCAPE) ─────────────────────────

export function TajweedChaseGame({ questions, difficulty, onFinish }: CoreGameProps) {
  const { t, topicName } = useQg();
  const deck = useMemo(() => shuffleArr(questions).slice(0, 9), [questions]);
  const [idx, setIdx] = useState(0);
  const [distance, setDistance] = useState(55); // 0 = caught, 100 = escaped!
  const [picked, setPicked] = useState<number | null>(null);
  const qStart = useRef(0);
  useEffect(() => { qStart.current = readClock(); }, []);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const finished = useRef(false);
  const q = deck[idx];

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const det = details.current.length ? details.current : [{ topicSlug: deck[0]?.topicSlug ?? "waqf", ok: false, responseMs: 4000 }];
    const avg = Math.round(det.reduce((a, b) => a + b.responseMs, 0) / det.length);
    onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: avg, details: det });
  }, [deck, onFinish]);

  useEffect(() => {
    if (picked !== null || finished.current) return;
    const drain = difficulty === 3 ? 2.4 : difficulty === 2 ? 1.8 : 1.2;
    const timer = window.setInterval(() => {
      setDistance((d) => {
        const next = Math.max(0, d - drain);
        if (next <= 0) {
          gameSfx.wrong();
          window.setTimeout(finish, 400);
        }
        return next;
      });
    }, 600);
    return () => window.clearInterval(timer);
  }, [picked, difficulty, finish]);

  if (!q) return null;
  const stage = idx < 3 ? 1 : idx < 6 ? 2 : 3;

  function choose(i: number) {
    if (picked !== null) return;
    setPicked(i);
    const ok = i === q.correctIndex;
    details.current.push({ topicSlug: q.topicSlug, ok, responseMs: readClock() - qStart.current });
    if (ok) {
      gameSfx.correct();
      setDistance((d) => Math.min(100, d + 18));
    } else {
      gameSfx.wrong();
      setDistance((d) => Math.max(0, d - 16));
    }
    window.setTimeout(() => {
      if (idx + 1 >= deck.length) return finish();
      setPicked(null);
      setIdx((n) => n + 1);
      qStart.current = readClock();
    }, ok ? 850 : 1400);
  }

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#7c2d12] via-[#b45309] to-[#0F4C3A] p-5 text-white shadow-lg" dir="ltr">
        <div className="mb-3 flex items-center justify-between text-xs font-bold">
          <span>🏃 {t("stage")} {stage} / 3 · {idx + 1}/{deck.length}</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">{distance < 25 && <ShieldAlert size={13} className="text-[#fde047]" />}{t("chaseDistance")}: {Math.round(distance)}m</span>
        </div>
        <div className="relative h-14 overflow-hidden rounded-2xl bg-black/20">
          {/* Pursuer sandstorm */}
          <div className="absolute top-2 text-3xl transition-all duration-300" style={{ left: `${Math.max(2, Math.min(72, 74 - distance * 0.7))}%` }}>🌪️</div>
          {/* Scholar runner */}
          <div className="absolute end-[10%] top-2 text-3xl">🏃‍♂️</div>
        </div>
      </div>

      <div className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
        <span className="rounded-full bg-[#fef3c7] px-3 py-1 text-[11px] font-bold text-[#92400e]">{topicName(q.topicSlug)}</span>
        <h3 className="mt-3 text-base font-bold text-[#0F4C3A]">{q.prompt}</h3>
        {q.quranicText && <p dir="rtl" lang="ar" className="nr-ar mt-3 rounded-2xl bg-[#fcf9f0] py-3 text-center text-3xl text-[#0F4C3A]">{q.quranicText}</p>}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {q.options.map((opt, i) => (
            <button
              key={i}
              disabled={picked !== null}
              onClick={() => choose(i)}
              className={cn(
                "rounded-2xl border-2 px-4 py-3 text-start text-sm font-semibold transition",
                picked === null && "border-[#e2e7df] hover:border-[#D99B26] hover:bg-[#fffbeb]",
                picked !== null && i === q.correctIndex && "border-[#16a34a] bg-[#ecfdf3]",
                picked === i && i !== q.correctIndex && "nr-shake border-[#dc2626] bg-[#fef2f2]",
              )}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
