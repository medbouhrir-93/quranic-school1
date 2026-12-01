"use client";

import { audioUrl } from "@/lib/quran";

// Lightweight Web Audio API sound effects + verse audio helper.
// Works offline with zero external audio assets and respects mute preference.

let audioCtx: AudioContext | null = null;
let verseEl: HTMLAudioElement | null = null;
let mutedState = false;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined" || mutedState) return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  if (audioCtx?.state === "suspended") void audioCtx.resume();
  return audioCtx;
}

export function setGameMuted(muted: boolean) {
  mutedState = muted;
  if (muted) stopVerseAudio();
}

export function isGameMuted() {
  return mutedState;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gainVal = 0.08) {
  const ctx = getCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + dur + 0.02);
}

export const gameSfx = {
  correct() {
    tone(523.25, 0, 0.14, "triangle", 0.09);
    tone(659.25, 0.09, 0.18, "triangle", 0.09);
    tone(783.99, 0.18, 0.28, "sine", 0.08);
  },
  wrong() {
    tone(260, 0, 0.16, "sawtooth", 0.045);
    tone(210, 0.12, 0.22, "sawtooth", 0.04);
  },
  tick() {
    tone(880, 0, 0.04, "sine", 0.04);
  },
  bounce() {
    tone(420, 0, 0.07, "triangle", 0.06);
  },
  brick() {
    tone(620, 0, 0.09, "triangle", 0.07);
    tone(920, 0.05, 0.12, "sine", 0.06);
  },
  step() {
    tone(360, 0, 0.05, "sine", 0.035);
  },
  unlock() {
    tone(440, 0, 0.12, "triangle", 0.07);
    tone(587.33, 0.1, 0.15, "triangle", 0.07);
    tone(880, 0.2, 0.3, "sine", 0.08);
  },
  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => tone(freq, idx * 0.1, 0.35, "triangle", 0.08));
  },
};

export function stopVerseAudio() {
  if (verseEl) {
    verseEl.pause();
    verseEl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export async function playQuranAudio(globalAyah?: number | null, fallbackArabic?: string, slow = false): Promise<boolean> {
  if (typeof window === "undefined") return false;
  stopVerseAudio();
  if (globalAyah && globalAyah >= 1 && globalAyah <= 6236) {
    const ok = await new Promise<boolean>((resolve) => {
      const el = new Audio(audioUrl(globalAyah));
      el.playbackRate = slow ? 0.72 : 1;
      verseEl = el;
      el.onended = () => resolve(true);
      el.onerror = () => resolve(false);
      el.play().catch(() => resolve(false));
    });
    if (ok) return true;
  }
  if (fallbackArabic && "speechSynthesis" in window) {
    return new Promise<boolean>((resolve) => {
      const u = new SpeechSynthesisUtterance(fallbackArabic);
      const arVoice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("ar"));
      if (arVoice) u.voice = arVoice;
      u.lang = arVoice?.lang ?? "ar-SA";
      u.rate = slow ? 0.55 : 0.85;
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      window.speechSynthesis.speak(u);
    });
  }
  return false;
}
