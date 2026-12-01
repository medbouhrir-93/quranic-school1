"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Heart, Mic, RotateCcw, Square, Star, Volume2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CHOICE_GAMES, HEAVY_LETTERS, LESSONS, buildRound, distractors, findItem, scoreOf, shuffle, splitUnits, starsOf, type GameType, type Item, type Question } from "@/lib/nourania";
import { gameIcon, gameName } from "@/lib/nourania-i18n";
import type { NouraniaDetail } from "@/lib/types";
import { Ar, ListenButton, useNr, type SubmitOutcome } from "./shared";
import { useListener, type Heard } from "./listen";

export type GameConfig = { gameType: GameType; lessonId: number; pool: Item[]; focus?: string[]; difficulty: number; count: number; title: string; gameId?: number | null; mode?: string };
type GameProps = { config: GameConfig; onFinish: (details: NouraniaDetail[]) => void };

const detail = (item: Item, ok: boolean, heard?: string): NouraniaDetail => ({ item: item.text, skill: item.skill, ok, ...(heard ? { heard } : {}) });
function choose(config: GameConfig, count: number) {
  const focus = new Set(config.focus ?? []);
  return [...shuffle(config.pool.filter((item) => focus.has(item.text))), ...shuffle(config.pool.filter((item) => !focus.has(item.text)))].slice(0, count);
}
const bigButton = "inline-flex items-center justify-center gap-2 rounded-2xl bg-forest-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-800 disabled:opacity-50";
const softButton = "inline-flex items-center justify-center gap-2 rounded-2xl border border-[#dfe5dc] bg-white px-4 py-3 text-sm font-semibold text-forest-900 transition hover:bg-[#f4f7f1]";

// ───────────────────────── Player shell ─────────────────────────
export function GamePlayer({ config, onClose }: { config: GameConfig; onClose: () => void }) {
  const { t, lang, slow, setSlow, showTranslit, setShowTranslit, submit, staff } = useNr();
  const [round, setRound] = useState(0);
  const [outcome, setOutcome] = useState<{ details: NouraniaDetail[]; saved: SubmitOutcome } | null>(null);
  const started = useRef(0);
  useEffect(() => { started.current = Date.now(); }, []);
  async function finish(details: NouraniaDetail[]) {
    const seconds = Math.round((Date.now() - started.current) / 1000);
    const saved = details.length ? await submit({ lessonId: config.lessonId, gameType: config.gameType, gameId: config.gameId, difficulty: config.difficulty, mode: config.mode, details, durationSec: seconds }) : { saved: false };
    setOutcome({ details, saved });
  }
  const Game = CHOICE_GAMES.includes(config.gameType) ? ChoiceGame : config.gameType === "match" ? MatchGame : config.gameType === "dragdrop" ? DragDropGame : config.gameType === "puzzle" ? PuzzleGame : config.gameType === "speak" ? SpeakGame : FlashcardsGame;
  const toggle = (on: boolean) => cn("rounded-full px-3 py-1.5 text-[11px] font-semibold transition", on ? "bg-forest-900 text-white" : "bg-white text-[#66776d] ring-1 ring-[#dfe5dc]");
  return <div className="fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-[#f7f5ee]">
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#e6e2d6] bg-[#f7f5ee]/95 px-4 py-3 backdrop-blur">
      <button onClick={onClose} aria-label={t("close")} className="grid h-10 w-10 place-items-center rounded-full bg-white text-forest-900 ring-1 ring-[#dfe5dc] hover:bg-[#f0f3ec]"><X size={18} /></button>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-forest-950">{gameIcon(config.gameType)} {gameName(lang, config.gameType)}</p><p className="truncate text-[11px] text-[#879189]">{config.title} · {t(`d${config.difficulty}`)}</p></div>
      <button className={toggle(slow)} onClick={() => setSlow(!slow)}>🐢 {t("slow")}</button>
      <button className={cn(toggle(showTranslit), "hidden sm:block")} onClick={() => setShowTranslit(!showTranslit)}>abc {t("translit")}</button>
    </header>
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6">
      {staff && !outcome && <p className="mb-4 rounded-xl bg-[#f8efd9] px-3 py-2 text-[11px] text-[#7d5a1c]">{t("previewNote")}</p>}
      {config.pool.length < 4 ? <p className="py-20 text-center text-sm text-[#7c877f]">This game needs at least four items.</p>
        : outcome ? <ResultScreen details={outcome.details} saved={outcome.saved} onAgain={() => { started.current = Date.now(); setOutcome(null); setRound(round + 1); }} onClose={onClose} />
        : <Game key={round} config={config} onFinish={finish} />}
    </main>
  </div>;
}

function ResultScreen({ details, saved, onAgain, onClose }: { details: NouraniaDetail[]; saved: SubmitOutcome; onAgain: () => void; onClose: () => void }) {
  const { t } = useNr();
  const correct = details.filter((entry) => entry.ok).length;
  const score = scoreOf(correct, details.length);
  const stars = starsOf(score);
  const missed = [...new Set(details.filter((entry) => !entry.ok).map((entry) => entry.item))];
  return <div className="nr-pop mx-auto w-full max-w-md py-6 text-center">
    <div className="flex justify-center gap-2">{[1, 2, 3].map((n) => <Star key={n} size={44} className={n <= stars ? "fill-[#e2b54a] text-[#e2b54a]" : "text-[#d9d6c8]"} />)}</div>
    <p className="mt-4 font-display text-5xl text-forest-950">{score}%</p>
    <p className="mt-1 text-sm text-[#66776d]">{correct} / {details.length} · {score >= 70 ? t("wellDone") : t("keepGoing")}</p>
    {saved.saved && saved.result && <p className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full bg-[#e7f0e4] px-4 py-2 text-sm font-semibold text-forest-800">+{saved.result.xp} {t("xp")} · {t("result.saved")}</p>}
    {!saved.saved && <p className="mx-auto mt-4 inline-block rounded-full bg-[#eef0eb] px-4 py-2 text-xs text-[#68746b]">{saved.error || t("result.notSaved")}</p>}
    {saved.lessonDone && <p className="mt-4 rounded-2xl bg-[#f8efd9] p-4 text-sm font-semibold text-[#7d5a1c]">🎉 {t("lessonDone")} {t("nextUnlocked")}</p>}
    {saved.achievements?.map((badge) => <p key={badge.id} className="mt-2 rounded-2xl border border-[#ead9ae] bg-white p-3 text-sm"><span className="font-semibold">🏅 {t("newBadge")}:</span> {badge.title.replace("Nourania: ", "")}</p>)}
    {missed.length > 0 && <div className="mt-5 rounded-2xl border border-[#e6e2d6] bg-white p-4"><p className="mb-2 text-xs font-semibold text-[#7c877f]">{t("progress.weak")}</p><div className="flex flex-wrap justify-center gap-2">{missed.slice(0, 10).map((text) => { const item = findItem(text); return item ? <span key={text} className="flex items-center gap-1 rounded-xl bg-[#fbeeea] px-2 py-1"><Ar size={26}>{text}</Ar><ListenButton item={item} className="!px-2 !py-1" /></span> : null; })}</div></div>}
    <div className="mt-6 flex justify-center gap-3"><button className={softButton} onClick={onClose}>{t("finish")}</button><button className={bigButton} onClick={onAgain}><RotateCcw size={16} />{t("playAgain")}</button></div>
  </div>;
}

// ───────────────────────── Multiple-choice games (ten sets of rules) ─────────────────────────
const WHEEL = [1, 2, 1, 3, 1, 2];
function ChoiceGame({ config, onFinish }: GameProps) {
  const { t, play, showTranslit } = useNr();
  const type = config.gameType;
  const questions = useMemo<Question[]>(() => buildRound(config.pool, { count: config.count, difficulty: config.difficulty, gameType: type, focus: config.focus }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [lives, setLives] = useState(3);
  const [points, setPoints] = useState(0);
  const [right, setRight] = useState(0);
  const [multiplier, setMultiplier] = useState(1);
  const [spun, setSpun] = useState(type !== "wheel");
  const [angle, setAngle] = useState(0);
  const [rivals, setRivals] = useState([0, 0]);
  const [used, setUsed] = useState({ half: false, slow: false });
  const answers = useRef<NouraniaDetail[]>([]);
  const over = useRef(false);
  const question = questions[index];
  const usesLives = type === "maze" || type === "birds" || type === "bricks";
  const end = () => { if (!over.current) { over.current = true; onFinish(answers.current); } };

  useEffect(() => { if (question && spun && question.kind !== "read") void play(question.item); }, [index, spun]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rivals in the race and the chaser move on their own clock.
  useEffect(() => {
    if (type !== "race" && type !== "chase") return;
    const every = type === "race" ? 7500 - config.difficulty * 1500 : 11000 - config.difficulty * 2000;
    const timer = window.setInterval(() => setRivals(([a, b]) => (type === "race" ? [a + (Math.random() < 0.6 ? 1 : 0), b + (Math.random() < 0.45 ? 1 : 0)] : [a + 1, b])), every);
    return () => window.clearInterval(timer);
  }, [type, config.difficulty]);
  const caught = type === "chase" && rivals[0] >= right + 2;
  useEffect(() => { if (caught) end(); }, [caught]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!question) return <p className="py-20 text-center text-sm text-[#7c877f]">This lesson does not have enough items for this game.</p>;

  function answer(id: string) {
    if (picked || over.current) return;
    const ok = id === question.answerId;
    setPicked(id);
    answers.current.push(detail(question.item, ok));
    const livesLeft = usesLives && !ok ? lives - 1 : lives;
    if (ok) { setPoints(points + 10 * multiplier); setRight(right + 1); } else { if (usesLives) setLives(livesLeft); void play(question.item); }
    window.setTimeout(() => {
      if ((type === "millionaire" && !ok) || livesLeft <= 0 || index + 1 >= questions.length) return end();
      setIndex(index + 1); setPicked(null); setRemoved([]); if (type === "wheel") setSpun(false);
    }, ok ? 1000 : 1900);
  }
  function spin() {
    const slot = Math.floor(Math.random() * WHEEL.length);
    setAngle((current) => current - (current % 360) + 360 * 3 + (360 - slot * 60 - 30));
    window.setTimeout(() => { setMultiplier(WHEEL[slot]); setSpun(true); }, 2100);
  }
  const state = (id: string) => (!picked ? "idle" : id === question.answerId ? "right" : id === picked ? "wrong" : "dim");
  const options = question.options.filter((option) => !removed.includes(option.id));
  const total = questions.length;

  const optionBody = (option: Question["options"][number], size: number) => question.kind === "read"
    ? <span className="flex items-center gap-2"><Volume2 size={22} />{showTranslit && option.say?.translit && <span dir="ltr" className="text-sm">{option.say.translit}</span>}</span>
    : <Ar size={size}>{option.label}</Ar>;
  // "Which sound is this?" options are sounds: one button plays, the other chooses.
  const soundOption = (option: Question["options"][number]) => <div key={option.id} className={cn("flex items-stretch overflow-hidden rounded-2xl border-2 bg-white transition", state(option.id) === "right" && "border-[#2f8a57] bg-[#e9f6ec]", state(option.id) === "wrong" && "nr-shake border-[#c9543f] bg-[#fbeae6]", state(option.id) === "idle" && "border-[#e2e6de]", state(option.id) === "dim" && "border-[#e2e6de] opacity-50")}>
    <button className="flex flex-1 items-center justify-center gap-2 py-5 text-forest-800 hover:bg-[#f1f6f0]" onClick={() => option.say && void play(option.say)}>{optionBody(option, 34)}</button>
    <button aria-label="choose" disabled={!!picked} onClick={() => answer(option.id)} className="grid w-16 place-items-center bg-forest-900 text-white hover:bg-forest-800 disabled:opacity-60"><Check size={22} /></button>
  </div>;

  return <div className="flex flex-1 flex-col">
    <div className="mb-4 flex items-center gap-3">
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#e6e2d6]"><div className="h-full rounded-full bg-forest-700 transition-all" style={{ width: `${(index / total) * 100}%` }} /></div>
      <span className="text-xs font-semibold text-[#66776d]">{index + 1}/{total}</span>
      {usesLives && <span className="flex gap-0.5" aria-label={t("hearts")}>{[0, 1, 2].map((n) => <Heart key={n} size={18} className={n < lives ? "fill-[#d2604d] text-[#d2604d]" : "text-[#d9d6c8]"} />)}</span>}
      {type === "wheel" && <span className="rounded-full bg-[#f8efd9] px-2.5 py-1 text-xs font-bold text-[#7d5a1c]">{points} ★</span>}
    </div>

    {type === "millionaire" && <div className="mb-4"><div className="flex flex-wrap gap-1">{questions.map((_, n) => <span key={n} className={cn("grid h-7 min-w-7 place-items-center rounded-lg px-1 text-[11px] font-bold", n < index ? "bg-[#2f8a57] text-white" : n === index ? "bg-[#e2b54a] text-forest-950" : "bg-white text-[#9aa29b] ring-1 ring-[#e2e6de]")}>{(n + 1) * 100}</span>)}</div>
      <div className="mt-2 flex gap-2"><button disabled={used.half || !!picked} onClick={() => { setUsed({ ...used, half: true }); setRemoved(shuffle(question.options.filter((option) => option.id !== question.answerId)).slice(0, question.options.length - 2).map((option) => option.id)); }} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-[#dfe5dc] disabled:opacity-40">{t("life.5050")}</button>
        <button disabled={used.slow} onClick={() => { setUsed({ ...used, slow: true }); void play(question.item, { slow: true, times: 2 }); }} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-[#dfe5dc] disabled:opacity-40">🐢 {t("life.slow")}</button></div></div>}

    {type === "race" && <div className="mb-4 space-y-1.5 rounded-2xl bg-white p-3 ring-1 ring-[#e2e6de]">{[{ icon: "🏎️", label: t("you"), at: right }, { icon: "🚗", label: t("rival"), at: rivals[0] }, { icon: "🚙", label: t("rival"), at: rivals[1] }].map((car, n) => <div key={n} className="relative h-8 rounded-full bg-[#f1efe6]" dir="ltr"><span className="absolute top-0.5 text-xl transition-all duration-500" style={{ left: `calc(${Math.min(100, (car.at / total) * 100)}% - ${Math.min(100, (car.at / total) * 100) * 0.28}px)` }}>{car.icon}</span><span className="absolute end-2 top-2 text-[9px] font-semibold text-[#9aa29b]">{n === 0 ? car.label : "🏁"}</span></div>)}</div>}
    {type === "chase" && <div className="relative mb-4 h-12 rounded-2xl bg-white ring-1 ring-[#e2e6de]" dir="ltr"><span className="absolute top-2 text-2xl transition-all duration-500" style={{ left: `${Math.min(92, ((right + 2) / (total + 2)) * 92)}%` }}>🏃</span><span className="absolute top-2 text-2xl transition-all duration-700" style={{ left: `${Math.min(92, (rivals[0] / (total + 2)) * 92)}%` }}>🦊</span></div>}
    {type === "maze" && <p className="mb-3 text-center text-xs font-semibold text-[#8a6a3a]">{Array.from({ length: total }, (_, n) => (n < index ? "🟩" : n === index ? "🧭" : "⬜")).join(" ")}</p>}

    {!spun ? <div className="flex flex-1 flex-col items-center justify-center gap-6 py-6">
      <div className="relative"><div className="absolute start-1/2 top-[-14px] z-10 -translate-x-1/2 text-2xl">🔻</div>
        <div className="grid h-56 w-56 place-items-center rounded-full border-8 border-white shadow-lg" style={{ background: "conic-gradient(#2f6c50 0 60deg,#e2b54a 60deg 120deg,#5a7f8f 120deg 180deg,#c9543f 180deg 240deg,#7a6487 240deg 300deg,#c19449 300deg 360deg)", transform: `rotate(${angle}deg)`, transition: "transform 2s cubic-bezier(.2,.8,.2,1)" }}>
          {WHEEL.map((value, n) => <span key={n} className="absolute text-lg font-black text-white" style={{ transform: `rotate(${n * 60 + 30}deg) translateY(-78px)` }}>×{value}</span>)}
        </div></div>
      <button className={bigButton} onClick={spin}>🎡 {t("spin")}</button>
    </div> : <>
      <div className="mb-5 rounded-3xl border border-[#e6e2d6] bg-white p-5 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#9a7b43]">{t(`q.${question.kind}`)}{type === "wheel" && multiplier > 1 ? ` · ${t("bonus")} ×${multiplier}` : ""}</p>
        {question.kind === "read" && <div className="mt-2"><Ar size={84}>{question.item.text}</Ar></div>}
        {question.kind === "blank" && <div className="mt-2"><Ar size={72}>{question.promptText}</Ar></div>}
        {question.kind !== "read" && <div className="mt-3 flex justify-center gap-2"><button onClick={() => void play(question.item)} className="nr-pulse grid h-16 w-16 place-items-center rounded-full bg-forest-900 text-white"><Volume2 size={28} /></button><button onClick={() => void play(question.item, { slow: true })} className="grid h-16 w-16 place-items-center rounded-full bg-white text-2xl ring-1 ring-[#dfe5dc]" aria-label={t("slow")}>🐢</button></div>}
        {picked && <p className={cn("nr-pop mt-3 text-sm font-bold", picked === question.answerId ? "text-[#2f8a57]" : "text-[#c9543f]")}>{picked === question.answerId ? t("correct") : t("wrong")}{picked !== question.answerId && question.kind !== "blank" && <span className="ms-2 inline-block align-middle"><Ar size={30}>{question.item.text}</Ar></span>}</p>}
      </div>

      {question.kind === "read" ? <div className="grid gap-3 sm:grid-cols-2">{options.map(soundOption)}</div>
        : type === "birds" ? <div className="relative h-64 overflow-hidden rounded-3xl bg-gradient-to-b from-[#cfe8f5] to-[#eef7fb]">{options.map((option, n) => <button key={option.id} disabled={!!picked} onClick={() => answer(option.id)} style={{ left: `${(n + 0.5) * (100 / options.length)}%`, top: `${[14, 46, 26, 54][n % 4]}%`, animationDelay: `${n * -1.3}s`, animationPlayState: picked ? "paused" : "running" }} className={cn("nr-fly absolute -translate-x-1/2 text-center", state(option.id) === "wrong" && "opacity-40", state(option.id) === "dim" && "opacity-40")}><span className="block text-3xl">🐦</span><span className={cn("mt-1 block rounded-2xl border-2 bg-white px-3 py-1 shadow", state(option.id) === "right" ? "border-[#2f8a57] bg-[#e9f6ec]" : "border-white")}><Ar size={34}>{option.label}</Ar></span></button>)}</div>
        : type === "bricks" ? <div className="rounded-3xl bg-[#3b2a22] p-4"><div className="grid grid-cols-2 gap-2">{options.map((option) => <button key={option.id} disabled={!!picked} onClick={() => answer(option.id)} className={cn("rounded-lg border-b-4 border-[#8d4a37] bg-[#c9705a] py-4 shadow-inner transition hover:brightness-110", state(option.id) === "right" && "nr-break", state(option.id) === "wrong" && "nr-shake bg-[#7d5b52]")}><Ar size={38} className="!text-white">{option.label}</Ar></button>)}</div><div className="mx-auto mt-4 h-2 w-24 rounded-full bg-[#e2b54a]" /><div className="mx-auto -mt-5 h-4 w-4 rounded-full bg-white" /></div>
        : <div className={cn("grid gap-3", type === "maze" ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>{options.map((option) => <button key={option.id} disabled={!!picked} onClick={() => answer(option.id)} className={cn("border-2 bg-white py-4 transition hover:-translate-y-0.5 hover:shadow-md", type === "maze" ? "rounded-t-[42px] rounded-b-lg border-[#a8814f] bg-[#f6ead5] pb-6 pt-8" : "rounded-2xl", state(option.id) === "right" && "!border-[#2f8a57] !bg-[#e9f6ec]", state(option.id) === "wrong" && "nr-shake !border-[#c9543f] !bg-[#fbeae6]", state(option.id) === "idle" && type !== "maze" && "border-[#e2e6de]", state(option.id) === "dim" && "opacity-50")}>{optionBody(option, 46)}</button>)}</div>}
      {caught && <p className="mt-4 text-center text-sm font-semibold text-[#c9543f]">{t("caught")}</p>}
    </>}
  </div>;
}

// ───────────────────────── Matching ─────────────────────────
function MatchGame({ config, onFinish }: GameProps) {
  const { t, play, showTranslit } = useNr();
  const perBoard = config.difficulty === 1 ? 4 : config.difficulty === 2 ? 5 : 6;
  const boards = useMemo(() => {
    const out: Item[][] = [];
    const candidates = choose(config, config.pool.length);
    for (let b = 0; b < Math.max(1, Math.round(config.count / perBoard)); b++) {
      const board: Item[] = [];
      for (const item of candidates) {
        if (board.length >= perBoard) break;
        if (out.flat().includes(item) || board.some((other) => other.say === item.say || (item.text.includes("ـ") && other.base === item.base))) continue;
        board.push(item);
      }
      if (board.length >= 3) out.push(board);
    }
    return out;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [shake, setShake] = useState<string | null>(null);
  const missed = useRef(new Set<string>());
  const details = useRef<NouraniaDetail[]>([]);
  const board = boards[at] ?? [];
  const rightSide = useMemo(() => shuffle(board), [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const forms = board.every((item) => item.text.includes("ـ") && item.base);
  if (!board.length) return <p className="py-20 text-center text-sm text-[#7c877f]">This lesson does not have enough items for this game.</p>;

  function tapRight(item: Item) {
    if (!selected) { void play(item); return; }
    if (item.text !== selected) { missed.current.add(selected); setShake(item.text); window.setTimeout(() => setShake(null), 400); return; }
    void play(item);
    const now = [...matched, item.text];
    setMatched(now); setSelected(null);
    if (now.length === board.length) window.setTimeout(() => {
      details.current.push(...board.map((entry) => detail(entry, !missed.current.has(entry.text))));
      if (at + 1 >= boards.length) return onFinish(details.current);
      setAt(at + 1); setMatched([]);
    }, 800);
  }
  return <div><p className="mb-4 text-center text-sm font-semibold text-[#7d5a1c]">{t("q.match")}</p>
    <div className="grid grid-cols-2 gap-4">
      <div className="space-y-3">{board.map((item) => <button key={item.text} disabled={matched.includes(item.text)} onClick={() => setSelected(item.text)} className={cn("flex h-20 w-full items-center justify-center rounded-2xl border-2 bg-white transition", matched.includes(item.text) ? "border-[#2f8a57] bg-[#e9f6ec] opacity-70" : selected === item.text ? "border-forest-700 ring-4 ring-[#cfe3d3]" : "border-[#e2e6de]")}><Ar size={42}>{item.text}</Ar></button>)}</div>
      <div className="space-y-3">{rightSide.map((item) => <div key={item.text} className={cn("flex h-20 items-stretch overflow-hidden rounded-2xl border-2 bg-white", matched.includes(item.text) ? "border-[#2f8a57] bg-[#e9f6ec] opacity-70" : "border-[#e2e6de]", shake === item.text && "nr-shake border-[#c9543f]")}>
        <button disabled={matched.includes(item.text)} onClick={() => tapRight(item)} className="flex flex-1 items-center justify-center gap-2 hover:bg-[#f1f6f0]">{forms ? <Ar size={42}>{item.base}</Ar> : <><Volume2 size={22} className="text-forest-700" />{showTranslit && <span dir="ltr" className="text-sm text-[#66776d]">{item.translit}</span>}</>}</button>
        {!forms && <button aria-label={t("listen")} onClick={() => void play(item)} className="grid w-12 place-items-center border-s border-[#e2e6de] text-forest-700 hover:bg-[#f1f6f0]">▶</button>}
      </div>)}</div>
    </div>
  </div>;
}

// ───────────────────────── Drag & drop ─────────────────────────
function DragDropGame({ config, onFinish }: GameProps) {
  const { t, play } = useNr();
  const setup = useMemo(() => {
    const groups = [...new Set(config.pool.map((item) => item.group).filter((group): group is string => Boolean(group)))];
    if (groups.length >= 2) {
      const bins = shuffle(groups).slice(0, 4);
      const tiles = shuffle(bins.flatMap((group) => shuffle(config.pool.filter((item) => item.group === group)).slice(0, Math.ceil(8 / bins.length)))).slice(0, 8);
      return { twin: false, bins: bins.map((group) => ({ id: group, sample: config.pool.find((item) => item.group === group)?.text ?? "" })), tiles: tiles.map((item) => ({ item, bin: item.group as string })) };
    }
    const seed = choose(config, 1)[0];
    const family = [seed, ...distractors(seed, config.pool, 3, 3)];
    return { twin: true, bins: shuffle(family).map((item) => ({ id: item.text, sample: item.text })), tiles: shuffle([...family, ...family]).map((item) => ({ item, bin: item.text })) };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [placed, setPlaced] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [shake, setShake] = useState<string | null>(null);
  const missed = useRef(new Set<number>());

  function drop(tile: number | null, bin: string) {
    if (tile === null || placed.includes(tile)) return;
    if (setup.tiles[tile].bin !== bin) { missed.current.add(tile); setShake(bin); window.setTimeout(() => setShake(null), 400); return; }
    void play(setup.tiles[tile].item);
    const now = [...placed, tile];
    setPlaced(now); setSelected(null);
    if (now.length === setup.tiles.length) window.setTimeout(() => onFinish(setup.tiles.map((entry, n) => detail(entry.item, !missed.current.has(n)))), 800);
  }
  return <div><p className="mb-4 text-center text-sm font-semibold text-[#7d5a1c]">{t(setup.twin ? "q.twin" : "q.sort")}</p>
    <div className="mb-6 flex min-h-[96px] flex-wrap justify-center gap-3">{setup.tiles.map((tile, n) => placed.includes(n) ? null : <button key={n} draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", String(n)); setSelected(n); }} onClick={() => { setSelected(n); void play(tile.item); }} className={cn("grid h-20 min-w-20 cursor-grab place-items-center rounded-2xl border-2 bg-white px-3 shadow-sm transition active:cursor-grabbing", selected === n ? "border-forest-700 ring-4 ring-[#cfe3d3]" : "border-[#e2e6de]")}><Ar size={40}>{tile.item.text}</Ar></button>)}</div>
    <div className={cn("grid gap-3", setup.bins.length > 3 ? "grid-cols-2 sm:grid-cols-4" : setup.bins.length === 3 ? "grid-cols-3" : "grid-cols-2")}>{setup.bins.map((bin) => <button key={bin.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); drop(Number(event.dataTransfer.getData("text/plain")), bin.id); }} onClick={() => drop(selected, bin.id)} className={cn("min-h-[130px] rounded-3xl border-2 border-dashed border-[#bfae84] bg-[#fbf6e9] p-3 text-center transition hover:bg-[#f6eed7]", shake === bin.id && "nr-shake border-[#c9543f]")}>
      <span className="text-2xl">🧺</span>
      {setup.twin ? <span className="block"><Ar size={44}>{bin.sample}</Ar></span> : <><span className="block text-xs font-bold text-[#7d5a1c]">{t(`grp.${bin.id}`)}</span><span className="block opacity-60"><Ar size={30}>{bin.sample}</Ar></span></>}
      <span className="mt-1 flex flex-wrap justify-center gap-1">{setup.tiles.map((tile, n) => (placed.includes(n) && tile.bin === bin.id ? <span key={n} className="nr-pop rounded-lg bg-white px-1.5"><Ar size={22}>{tile.item.text}</Ar></span> : null))}</span>
    </button>)}</div>
  </div>;
}

// ───────────────────────── Puzzle ─────────────────────────
function PuzzleGame({ config, onFinish }: GameProps) {
  const { t, play } = useNr();
  const rounds = useMemo(() => choose(config, Math.min(6, config.count)).map((item) => {
    const units = splitUnits(item.text).filter((unit) => unit !== "ـ");
    if (units.length >= 2 && !item.text.includes("ـ")) return { items: [item], target: units, word: true };
    const sequence = shuffle([item, ...distractors(item, config.pool, config.difficulty === 3 ? 3 : 2, 1)]);
    return { items: sequence, target: sequence.map((entry) => entry.text), word: false };
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0);
  const [built, setBuilt] = useState<number[]>([]);
  const [shake, setShake] = useState<number | null>(null);
  const missed = useRef(false);
  const details = useRef<NouraniaDetail[]>([]);
  const current = rounds[at];
  const pieces = useMemo(() => { const order = shuffle(current.target.map((text, n) => ({ text, n }))); return order.every((piece, n) => piece.n === n) && order.length > 1 ? order.reverse() : order; }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  async function say() { for (const item of current.items) { await play(item); await new Promise((resolve) => setTimeout(resolve, 350)); } }
  useEffect(() => { void say(); }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  function tap(position: number) {
    if (built.includes(position)) return;
    if (pieces[position].text !== current.target[built.length]) { missed.current = true; setShake(position); window.setTimeout(() => setShake(null), 400); return; }
    const now = [...built, position];
    setBuilt(now);
    if (now.length === current.target.length) window.setTimeout(() => {
      details.current.push(...current.items.map((item) => detail(item, !missed.current)));
      if (at + 1 >= rounds.length) return onFinish(details.current);
      missed.current = false; setAt(at + 1); setBuilt([]);
    }, 900);
  }
  const assembled = built.map((position) => pieces[position].text);
  return <div className="text-center">
    <p className="mb-3 text-sm font-semibold text-[#7d5a1c]">{t(current.word ? "q.order" : "q.orderHear")} · {at + 1}/{rounds.length}</p>
    <button onClick={() => void say()} className="nr-pulse mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-forest-900 text-white"><Volume2 size={28} /></button>
    <div dir="rtl" className="mx-auto mb-6 flex min-h-[110px] max-w-xl items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-[#bfae84] bg-[#fbf6e9] p-4">
      {current.word ? <Ar size={64}>{assembled.join("") || "﹏"}</Ar> : current.target.map((_, n) => <span key={n} className="grid h-20 min-w-16 place-items-center rounded-2xl bg-white px-2 ring-1 ring-[#e2e6de]">{assembled[n] ? <Ar size={38}>{assembled[n]}</Ar> : <span className="text-[#c9c3ae]">{n + 1}</span>}</span>)}
    </div>
    <div dir="rtl" className="flex flex-wrap justify-center gap-3">{pieces.map((piece, position) => <button key={position} disabled={built.includes(position)} onClick={() => tap(position)} className={cn("grid h-20 min-w-20 place-items-center rounded-2xl border-2 border-[#e2e6de] bg-white px-3 shadow-sm transition hover:-translate-y-0.5 disabled:opacity-25", shake === position && "nr-shake border-[#c9543f]")}><Ar size={42}>{piece.text}</Ar></button>)}</div>
  </div>;
}

// ───────────────────────── Flashcards ─────────────────────────
function FlashcardsGame({ config, onFinish }: GameProps) {
  const { t, play, showTranslit, voiceOf } = useNr();
  const deck = useMemo(() => choose(config, config.count), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const details = useRef<NouraniaDetail[]>([]);
  const item = deck[at];
  function rate(known: boolean) {
    details.current.push(detail(item, known));
    if (at + 1 >= deck.length) return onFinish(details.current);
    setAt(at + 1); setFlipped(false);
  }
  return <div className="mx-auto w-full max-w-md text-center">
    <p className="mb-3 text-xs font-semibold text-[#66776d]">{at + 1}/{deck.length}</p>
    <button onClick={() => { setFlipped(true); void play(item); }} className="nr-rise flex min-h-[280px] w-full flex-col items-center justify-center rounded-[32px] border border-[#e6e2d6] bg-white p-6 shadow-md">
      <Ar size={item.text.length > 6 ? 72 : 110}>{item.text}</Ar>
      {flipped ? <span className="nr-pop mt-2 space-y-1">{showTranslit && <span dir="ltr" className="block text-lg font-semibold text-forest-800">{item.translit}</span>}{item.meaning && <span className="block text-sm text-[#66776d]">{item.meaning}</span>}<span className="block text-[10px] text-[#9aa29b]">🔊 {t(`voice.${voiceOf(item)}`)}{item.ref ? ` · ${t("fromQuran")} ${item.ref}` : ""}</span></span> : <span className="mt-3 text-xs text-[#9aa29b]">{t("flip")} · {t("listen")}</span>}
    </button>
    <div className="mt-4 flex justify-center gap-2"><ListenButton item={item} label /><button onClick={() => void play(item, { slow: true, times: 3 })} className="rounded-full bg-white px-3 py-2 text-xs font-semibold text-forest-800 ring-1 ring-[#dfe5dc]">🐢 {t("repeat")}</button></div>
    {flipped && <div className="mt-5 flex justify-center gap-3"><button className={softButton} onClick={() => rate(false)}>{t("stillLearning")}</button><button className={bigButton} onClick={() => rate(true)}><Check size={16} />{t("iKnow")}</button></div>}
  </div>;
}

// ───────────────────────── Voice ─────────────────────────
/** One item to say aloud: a model to listen to, a microphone, and feedback on what was heard. */
export function SpeakCard({ item, onDone }: { item: Item; onDone: (ok: boolean, heard: string, confusedWith?: string) => void }) {
  const { t, play, showTranslit } = useNr();
  const listener = useListener();
  const [heard, setHeard] = useState<Heard | null>(null);
  const [problem, setProblem] = useState<"denied" | "unsupported" | null>(null);
  const [tries, setTries] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const done = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const finish = (ok: boolean, text: string, confused?: string) => { if (!done.current) { done.current = true; onDone(ok, text, confused); } };

  async function end() {
    window.clearTimeout(timer.current);
    const result = await listener.stop(item);
    setHeard(result); setTries((count) => count + 1);
    if (result.verdict.verdict === "correct") window.setTimeout(() => finish(true, result.verdict.heard), 1200);
  }
  async function begin() {
    setHeard(null); setProblem(null);
    const started = await listener.start();
    if (started !== "ok") { setProblem(started); return; }
    timer.current = window.setTimeout(() => void end(), item.say.length > 8 ? 5500 : 3800);
  }
  const verdict = heard?.verdict;
  const rival = verdict?.confusedWith ? LESSONS.flatMap((lesson) => (lesson.id === item.lesson ? lesson.items : [])).find((other) => other.base === verdict.confusedWith && other.group === item.group) ?? findItem(verdict.confusedWith) : undefined;
  const heavy = HEAVY_LETTERS.includes(item.base ?? item.text);
  return <div className="mx-auto w-full max-w-md text-center">
    <p className="text-xs font-semibold uppercase tracking-wide text-[#9a7b43]">{t("q.say")}</p>
    <div className="mt-2 rounded-[32px] border border-[#e6e2d6] bg-white p-6 shadow-sm"><Ar size={item.text.length > 6 ? 70 : 104}>{item.text}</Ar>{showTranslit && <p dir="ltr" className="text-sm font-semibold text-forest-800">{item.translit}</p>}
      <div className="mt-3 flex justify-center gap-2"><ListenButton item={item} label /><button onClick={() => void play(item, { slow: true, times: 2 })} className="rounded-full bg-white px-3 py-2 text-xs font-semibold text-forest-800 ring-1 ring-[#dfe5dc]">🐢 {t("slow")}</button></div></div>
    <button onClick={() => (listener.state === "listening" ? void end() : void begin())} disabled={listener.state === "checking"} className={cn("mx-auto mt-5 grid h-24 w-24 place-items-center rounded-full text-white shadow-lg transition disabled:opacity-60", listener.state === "listening" ? "nr-pulse bg-[#c9543f]" : "bg-forest-900 hover:scale-105")}>{listener.state === "listening" ? <Square size={30} /> : <Mic size={34} />}</button>
    <p className="mt-2 text-xs text-[#66776d]">{listener.state === "listening" ? t("mic.listening") : listener.state === "checking" ? t("mic.checking") : t("mic.start")}</p>
    {problem && <p className="mt-3 rounded-xl bg-[#fbeae6] px-3 py-2 text-xs text-[#a74c3e]">{t(`mic.${problem}`)}</p>}
    {verdict && <div className={cn("nr-pop mt-4 rounded-2xl p-4 text-sm", verdict.verdict === "correct" ? "bg-[#e9f6ec] text-[#256b45]" : verdict.verdict === "unclear" ? "bg-[#eef0eb] text-[#5f6d64]" : "bg-[#f8efd9] text-[#7d5a1c]")}>
      <p className="font-semibold">{verdict.verdict === "confused" ? t("mic.confused", { x: verdict.confusedWith ?? "" }) : t(`mic.${verdict.verdict}`)}</p>
      {verdict.heard && <p className="mt-1 text-xs opacity-80">{t("mic.heard")}: <span dir="rtl" className="nr-ar text-base">{verdict.heard}</span></p>}
      {verdict.verdict === "confused" && rival && <button onClick={async () => { await play(item, { slow: true }); await new Promise((resolve) => setTimeout(resolve, 400)); await play(rival, { slow: true }); }} className="mt-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-[#ead9ae]">🔊 {t("mic.compare")}: <span className="nr-ar text-base">{item.text} / {rival.text}</span></button>}
      {verdict.verdict !== "correct" && heavy && <p className="mt-2 text-xs">{t("mic.heavy")}</p>}
      {heard?.clipUrl && <button onClick={() => void new Audio(heard.clipUrl).play()} className="ms-2 mt-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-[#dfe5dc]">▶ {t("mic.playMine")}</button>}
    </div>}
    {(tries > 0 || problem) && verdict?.verdict !== "correct" && <div className="mt-4 flex justify-center gap-2"><button className={softButton} onClick={() => finish(false, verdict?.heard ?? "", verdict?.confusedWith)}>{t("mic.notYet")}</button><button className={softButton} onClick={() => finish(true, verdict?.heard ?? "")}><Check size={15} />{t("mic.iSaidIt")}</button></div>}
    <p className="mt-4 text-[10px] leading-4 text-[#9aa29b]">{t("mic.limit")} {t("mic.privacy")}</p>
  </div>;
}

function SpeakGame({ config, onFinish }: GameProps) {
  const deck = useMemo(() => choose(config, Math.min(config.count, 6)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0);
  const details = useRef<NouraniaDetail[]>([]);
  return <div><p className="mb-3 text-center text-xs font-semibold text-[#66776d]">{at + 1}/{deck.length}</p>
    <SpeakCard key={at} item={deck[at]} onDone={(ok, heard) => { details.current.push(detail(deck[at], ok, heard)); if (at + 1 >= deck.length) onFinish(details.current); else setAt(at + 1); }} />
  </div>;
}
