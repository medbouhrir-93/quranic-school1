"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Volume2 } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { useSchool } from "@/components/school-context";
import { authFetch } from "@/lib/client-session";
import { cn } from "@/lib/utils";
import { LESSONS, lessonItems, type Item } from "@/lib/nourania";
import { translate, type Lang } from "@/lib/nourania-i18n";
import type { Achievement, NouraniaDetail, NouraniaMastery, NouraniaProgress, NouraniaResult, Student } from "@/lib/types";

// ───────────────────────── Audio ─────────────────────────
export type VoiceKind = "teacher" | "reciter" | "device" | "none";
let currentAudio: HTMLAudioElement | null = null;
const teacherClips = new Map<string, string>();

function stopAudio() {
  currentAudio?.pause();
  currentAudio = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
function playUrl(url: string, rate: number) {
  return new Promise<boolean>((resolve) => {
    const audio = new Audio(url);
    audio.playbackRate = rate;
    currentAudio = audio;
    audio.onended = () => resolve(true);
    audio.onerror = () => resolve(false);
    audio.play().catch(() => resolve(false));
  });
}
function arabicVoice() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return undefined;
  return window.speechSynthesis.getVoices().find((voice) => voice.lang.toLowerCase().startsWith("ar"));
}
/** True when this device can speak Arabic itself (some browsers only list voices after a moment). */
export function deviceCanSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window && (Boolean(arabicVoice()) || window.speechSynthesis.getVoices().length === 0);
}
function speak(text: string, slow: boolean) {
  return new Promise<boolean>((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return resolve(false);
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = arabicVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? "ar-SA";
    utterance.rate = slow ? 0.45 : 0.8;
    const timer = window.setTimeout(() => resolve(false), 6000);
    utterance.onend = () => { window.clearTimeout(timer); resolve(true); };
    utterance.onerror = () => { window.clearTimeout(timer); resolve(false); };
    window.speechSynthesis.speak(utterance);
  });
}

// ───────────────────────── Module context ─────────────────────────
type Submit = { lessonId: number; gameType: string; gameId?: number | null; difficulty: number; mode?: string; details: NouraniaDetail[]; durationSec: number };
export type SubmitOutcome = { saved: boolean; error?: string; result?: NouraniaResult; achievements?: Achievement[]; lessonDone?: boolean };
type Ctx = {
  lang: Lang; setLang: (lang: Lang) => void; t: (key: string, vars?: Record<string, string | number>) => string; rtl: boolean;
  showTranslit: boolean; setShowTranslit: (value: boolean) => void; slow: boolean; setSlow: (value: boolean) => void;
  staff: boolean; student: Student; enrolled: boolean;
  approved: (lessonId: number) => boolean; hidden: (lessonId: number) => string[]; items: (lessonId: number) => Item[];
  statusOf: (lessonId: number, studentId?: number) => string; progressOf: (lessonId: number) => NouraniaProgress | undefined; canPlay: (lessonId: number) => boolean;
  voiceOf: (item: Item) => VoiceKind; play: (item: Item, opts?: { slow?: boolean; times?: number }) => Promise<VoiceKind>;
  submit: (payload: Submit) => Promise<SubmitOutcome>;
  api: (body: Record<string, unknown>) => Promise<{ ok: boolean; data: Record<string, unknown> }>;
};
const NrContext = createContext<Ctx | null>(null);
export function useNr() {
  const value = useContext(NrContext);
  if (!value) throw new Error("useNr must be used inside NouraniaProvider");
  return value;
}

function stored(key: string) { try { return window.localStorage.getItem(key); } catch { return null; } }
function store(key: string, value: string) { try { window.localStorage.setItem(key, value); } catch { /* storage can be blocked in embedded previews */ } }

export function NouraniaProvider({ children }: { children: ReactNode }) {
  const { data, setData, user, activeStudent, toast } = useSchool();
  const { locale: lang, setLocale: setLang } = useI18n();
  const [showTranslit, setTranslitState] = useState(true);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    // Read browser preferences after mount without a synchronous effect state update.
    let active = true;
    queueMicrotask(() => {
      if (active && stored("nourania_translit") === "0") setTranslitState(false);
    });
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.getVoices();
    return () => { active = false; stopAudio(); };
  }, []);
  const setShowTranslit = useCallback((value: boolean) => { setTranslitState(value); store("nourania_translit", value ? "1" : "0"); }, []);
  const t = useCallback((key: string, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);

  const staff = user.role === "admin" || user.role === "teacher";
  const reviews = data.nouraniaReviews;
  const recorded = useMemo(() => new Set(data.nouraniaAudio.map((row) => row.item)), [data.nouraniaAudio]);
  const myProgress = useMemo(() => data.nouraniaProgress.filter((row) => row.studentId === activeStudent.id), [data.nouraniaProgress, activeStudent.id]);

  const approved = useCallback((lessonId: number) => reviews.find((review) => review.lessonId === lessonId)?.status === "approved", [reviews]);
  const hidden = useCallback((lessonId: number) => reviews.find((review) => review.lessonId === lessonId)?.hidden ?? [], [reviews]);
  const items = useCallback((lessonId: number) => lessonItems(lessonId, hidden(lessonId)), [hidden]);
  const statusOf = useCallback((lessonId: number, studentId = activeStudent.id) => data.nouraniaProgress.find((row) => row.studentId === studentId && row.lessonId === lessonId)?.status ?? "none", [data.nouraniaProgress, activeStudent.id]);
  const progressOf = useCallback((lessonId: number) => myProgress.find((row) => row.lessonId === lessonId), [myProgress]);
  const canPlay = useCallback((lessonId: number) => staff || (approved(lessonId) && ["open", "done"].includes(statusOf(lessonId))), [staff, approved, statusOf]);

  const voiceOf = useCallback((item: Item): VoiceKind => (recorded.has(item.text) ? "teacher" : item.audio ? "reciter" : deviceCanSpeak() ? "device" : "none"), [recorded]);
  const slowRef = useRef(slow);
  useEffect(() => { slowRef.current = slow; }, [slow]);
  const play = useCallback(async (item: Item, opts: { slow?: boolean; times?: number } = {}) => {
    stopAudio();
    const beSlow = opts.slow ?? slowRef.current;
    let kind: VoiceKind = "none";
    for (let round = 0; round < (opts.times ?? 1); round++) {
      let done = false;
      if (recorded.has(item.text)) {
        let url = teacherClips.get(item.text);
        if (!url) {
          const response = await authFetch(`/api/nourania?audio=${encodeURIComponent(item.text)}`).catch(() => null);
          if (response?.ok) { url = URL.createObjectURL(await response.blob()); teacherClips.set(item.text, url); }
        }
        if (url) { done = await playUrl(url, beSlow ? 0.75 : 1); if (done) kind = "teacher"; }
      }
      if (!done && item.audio) { done = await playUrl(`https://audio.qurancdn.com/${item.audio}`, beSlow ? 0.7 : 1); if (done) kind = "reciter"; }
      if (!done) { done = await speak(item.say, beSlow); if (done) kind = "device"; }
      if (!done) break;
      if (round < (opts.times ?? 1) - 1) await new Promise((resolve) => setTimeout(resolve, 450));
    }
    return kind;
  }, [recorded]);

  const api = useCallback(async (body: Record<string, unknown>) => {
    try {
      const response = await authFetch("/api/nourania", { method: "POST", body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) toast("Could not save", String(result.error ?? "Please try again."), "error");
      return { ok: response.ok, data: result };
    } catch {
      toast("Could not save", "Check your connection and try again.", "error");
      return { ok: false, data: {} };
    }
  }, [toast]);

  const submit = useCallback(async (payload: Submit): Promise<SubmitOutcome> => {
    if (staff) return { saved: false };
    const { ok, data: result } = await api({ action: "result", studentId: activeStudent.id, ...payload });
    if (!ok) return { saved: false, error: String(result.error ?? "") };
    const saved = result as { result: NouraniaResult; progress: NouraniaProgress[]; mastery: NouraniaMastery[]; achievements: Achievement[]; student: Student; lessonDone: boolean };
    setData((current) => ({
      ...current,
      nouraniaResults: [...current.nouraniaResults, saved.result],
      nouraniaProgress: current.nouraniaProgress.map((row) => saved.progress.find((item) => item.id === row.id) ?? row),
      nouraniaMastery: [...current.nouraniaMastery.filter((row) => !saved.mastery.some((item) => item.id === row.id)), ...saved.mastery],
      achievements: [...current.achievements, ...saved.achievements],
      students: current.students.map((row) => (row.id === saved.student.id ? saved.student : row)),
    }));
    return { saved: true, result: saved.result, achievements: saved.achievements, lessonDone: saved.lessonDone };
  }, [staff, api, activeStudent.id, setData]);

  const value: Ctx = { lang, setLang, t, rtl: lang === "ar", showTranslit, setShowTranslit, slow, setSlow, staff, student: activeStudent, enrolled: myProgress.length > 0, approved, hidden, items, statusOf, progressOf, canPlay, voiceOf, play, submit, api };
  return <NrContext.Provider value={value}><div dir={lang === "ar" ? "rtl" : "ltr"} className={cn(lang === "ar" && "nr-ui-ar")}>{children}</div></NrContext.Provider>;
}

// ───────────────────────── Small pieces ─────────────────────────
/** Arabic shown large. Always end-to-left, whatever the interface language. */
export function Ar({ children, size = 44, className }: { children: ReactNode; size?: number; className?: string }) {
  return <span dir="rtl" lang="ar" className={cn("nr-ar inline-block leading-[1.7] text-forest-950", className)} style={{ fontSize: size }}>{children}</span>;
}

export function ListenButton({ item, label, className, times }: { item: Item; label?: boolean; className?: string; times?: number }) {
  const { play, t } = useNr();
  const [busy, setBusy] = useState(false);
  return <button type="button" aria-label={t("listen")} onClick={async (event) => { event.stopPropagation(); setBusy(true); await play(item, { times }); setBusy(false); }} className={cn("inline-flex items-center justify-center gap-2 rounded-full bg-[#e7f0e4] px-3 py-2 text-xs font-semibold text-forest-800 transition hover:bg-[#d8e7d5]", busy && "nr-pulse", className)}><Volume2 size={16} />{label && t("listen")}</button>;
}

/** A card showing one item: large Arabic, optional Latin letters, tap to hear. */
export function ItemCard({ item, size = 40, active, onClick, className }: { item: Item; size?: number; active?: boolean; onClick?: () => void; className?: string }) {
  const { play, showTranslit } = useNr();
  return <button type="button" onClick={() => { void play(item); onClick?.(); }} className={cn("flex min-h-[92px] flex-col items-center justify-center rounded-2xl border bg-white px-2 py-2 transition hover:-translate-y-0.5 hover:shadow-md", active ? "border-forest-700 ring-2 ring-[#cfe3d3]" : "border-[#e2e6de]", className)}>
    <Ar size={size}>{item.text}</Ar>
    {showTranslit && item.translit && <span dir="ltr" className="mt-0.5 text-[10px] text-[#879189]">{item.translit}</span>}
  </button>;
}

export const LESSON_IDS = LESSONS.map((lesson) => lesson.id);
export const timeOf = (value: string | Date) => new Date(value).getTime();
export const DIFFICULTIES = [1, 2, 3];
