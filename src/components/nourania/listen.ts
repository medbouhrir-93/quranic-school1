"use client";

import { useCallback, useRef, useState } from "react";
import { authFetch } from "@/lib/client-session";
import { judgeSpeech, type Item, type SpeechVerdict } from "@/lib/nourania";

export type Heard = { verdict: SpeechVerdict; engine: "ai" | "browser" | "none"; clipUrl?: string; problem?: "denied" | "unsupported" };

// Whether the server-side speech service works is learnt once per session.
let aiSpeech: "unknown" | "ok" | "failed" | "off" = "unknown";

type Recognition = { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start: () => void; stop: () => void; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
function recognitionClass(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const scope = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}
export const browserCanListen = () => Boolean(recognitionClass());
export const canRecord = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";

const RANK = { correct: 3, close: 2, confused: 1, unclear: 0 } as const;

/**
 * Records the student and works out what was said. The clip goes to the server's speech
 * service when one is available; otherwise the browser's own recognition is used. Both
 * run together, so nothing is lost if the service turns out to be unavailable.
 */
export function useListener() {
  const [state, setState] = useState<"idle" | "listening" | "checking">("idle");
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const chunks = useRef<Blob[]>([]);
  const alternatives = useRef<string[]>([]);
  const recognitionDone = useRef<Promise<void>>(Promise.resolve());

  const start = useCallback(async (): Promise<"ok" | "denied" | "unsupported"> => {
    if (!canRecord() && !browserCanListen()) return "unsupported";
    chunks.current = [];
    alternatives.current = [];
    if (canRecord()) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const media = new MediaRecorder(stream);
        media.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
        media.start();
        recorder.current = media;
      } catch { return "denied"; }
    }
    const Recognizer = recognitionClass();
    if (Recognizer) {
      const instance = new Recognizer();
      instance.lang = "ar-SA"; instance.interimResults = false; instance.maxAlternatives = 3; instance.continuous = false;
      recognitionDone.current = new Promise((resolve) => { instance.onend = () => resolve(); instance.onerror = () => resolve(); });
      instance.onresult = (event) => { for (let i = 0; i < event.results.length; i++) for (let j = 0; j < event.results[i].length; j++) alternatives.current.push(event.results[i][j].transcript); };
      try { instance.start(); recognition.current = instance; } catch { recognition.current = null; }
    }
    setState("listening");
    return "ok";
  }, []);

  const stop = useCallback(async (item: Item): Promise<Heard> => {
    setState("checking");
    const media = recorder.current;
    recorder.current = null;
    let clip: Blob | null = null;
    if (media && media.state !== "inactive") {
      clip = await new Promise<Blob>((resolve) => { media.onstop = () => resolve(new Blob(chunks.current, { type: media.mimeType || "audio/webm" })); media.stop(); });
      media.stream.getTracks().forEach((track) => track.stop());
    }
    try { recognition.current?.stop(); } catch { /* already stopped */ }
    await Promise.race([recognitionDone.current, new Promise((resolve) => setTimeout(resolve, 1500))]);
    recognition.current = null;

    let texts: string[] = [];
    let engine: Heard["engine"] = "none";
    if (clip && clip.size > 200 && aiSpeech !== "failed" && aiSpeech !== "off") {
      try {
        if (aiSpeech === "unknown") {
          const probe = await authFetch("/api/nourania/speech").then((response) => response.json()).catch(() => ({ configured: false }));
          if (!probe.configured) aiSpeech = "off";
        }
        if (aiSpeech !== "off") {
          const form = new FormData();
          form.append("audio", clip, "clip.webm");
          const response = await authFetch("/api/nourania/speech", { method: "POST", body: form });
          const data = await response.json().catch(() => ({}));
          if (response.ok && typeof data.text === "string") { aiSpeech = "ok"; texts = [data.text]; engine = "ai"; }
          else aiSpeech = "failed";
        }
      } catch { aiSpeech = "failed"; }
    }
    if (engine === "none" && alternatives.current.length) { texts = alternatives.current; engine = "browser"; }
    if (engine === "none" && browserCanListen()) engine = "browser";

    const verdict = texts.map((text) => judgeSpeech(item, text)).sort((a, b) => RANK[b.verdict] - RANK[a.verdict])[0] ?? { verdict: "unclear" as const, heard: "" };
    setState("idle");
    return { verdict, engine, clipUrl: clip && clip.size > 200 ? URL.createObjectURL(clip) : undefined };
  }, []);

  return { state, start, stop };
}
export const speechEngine = () => (aiSpeech === "ok" ? "ai" : browserCanListen() ? "browser" : "self");
