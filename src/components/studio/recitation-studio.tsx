"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileAudio,
  Headphones,
  HelpCircle,
  LoaderCircle,
  Mic,
  Pause,
  Play,
  RefreshCcw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  XCircle,
} from "lucide-react";
import type { TajweedModel, TajweedSession } from "@quran-lab/tajweedformer";
import type { StudioAnalysisPayload, TeacherOverridePayload } from "@/db/schema";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { authFetch } from "@/lib/client-session";
import { surahs as bundledSurahs, type Surah } from "@/lib/quran";
import { ALL_SURAHS } from "@/lib/surah-index";
import { DEFAULT_RECITER, RECITERS, getReciter, reciterAudioUrl } from "@/lib/reciters";
import { analyzeStudioRecitation } from "@/lib/tajweedformer/analyzer";
import {
  finishTajweedFormerSession,
  getConfiguredQuranLabKey,
  loadTajweedFormerModel,
  startTajweedFormerSession,
} from "@/lib/tajweedformer/engine";
import { aqFormatDate } from "@/lib/ahl-alquran/i18n";
import { st, type StudioLang } from "@/lib/tajweedformer/i18n";
import { AssessmentPanel } from "./assessment-panel";
import { cn, formatNumber } from "@/lib/utils";

export type StudioSchool = "otrojah" | "ahl";
export type StudioRole = "admin" | "teacher" | "parent" | "student";

export type StudioTake = {
  id: number;
  studentId: number;
  halaqaId?: number | null;
  halaqaName?: string | null;
  mode: string;
  surahNumber: number;
  surahName: string;
  fromAyah: number;
  toAyah: number;
  reciterId: string;
  audioData: string | null;
  durationSec: number;
  transcript: string;
  engineUsed: string;
  consentGiven: boolean;
  analysis: StudioAnalysisPayload | null;
  status: string;
  teacherComment: string | null;
  teacherAudio: string | null;
  teacherOverrides: TeacherOverridePayload;
  createdAt: string;
};

export type StudioSettings = {
  enabled: boolean;
  recordingAllowed: boolean;
  consentRequired: boolean;
  retentionDays: number;
  approvedReciters: string[];
  quranLabKey: string | null;
  hasQuranLabKey: boolean;
  clientWebKey: string | null;
  privacyNotice: string;
};

export type StudioRevisionTarget = {
  id: number;
  title: string;
  surahNumber?: number;
  fromAyah?: number;
  toAyah?: number;
  reason?: string;
};

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
};

export function RecitationStudio({
  school,
  role,
  lang,
  studentId,
  studentName,
  studentPreferredReciter,
  reciterLocked = false,
  classDefaultReciter,
  lastListenedSurah,
  lastListenedAyah,
  halaqaId,
  halaqaName,
  studentsLookup,
  revisionTargets = [],
  onXpEarned,
  onReciterSaved,
  onTakeSaved,
}: {
  school: StudioSchool;
  role: StudioRole;
  lang: StudioLang;
  studentId: number;
  studentName: string;
  studentPreferredReciter?: string | null;
  reciterLocked?: boolean;
  classDefaultReciter?: string | null;
  lastListenedSurah?: number | null;
  lastListenedAyah?: number | null;
  halaqaId?: number | null;
  halaqaName?: string | null;
  studentsLookup?: { id: number; name: string }[];
  revisionTargets?: StudioRevisionTarget[];
  onXpEarned?: (xp: number) => void;
  onReciterSaved?: (reciterId: string) => void;
  onTakeSaved?: () => void;
}) {
  const t = useCallback((k: string) => st(lang, k), [lang]);
  const isRtl = lang === "ar";
  const isYouth = school === "otrojah";
  const isStaff = role === "admin" || role === "teacher";
  const isAdmin = role === "admin";
  const fetcher = school === "ahl" ? aqFetch : authFetch;

  const [subTab, setSubTab] = useState<"workspace" | "library" | "teacher" | "admin">("workspace");
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [takes, setTakes] = useState<StudioTake[]>([]);
  const [opErrors, setOpErrors] = useState<{ id: number; source: string; code: string; message: string; createdAt: string }[]>([]);
  const [loadingStudio, setLoadingStudio] = useState(true);
  const [banner, setBanner] = useState<{ text: string; tone?: "ok" | "err" | "warn" } | null>(null);

  // Surah & Ayah Range & Mode
  const [surahNumber, setSurahNumber] = useState<number>(lastListenedSurah && lastListenedSurah >= 1 ? lastListenedSurah : 112);
  const [activeSurah, setActiveSurah] = useState<Surah>(() => bundledSurahs.find((s) => s.number === (lastListenedSurah && lastListenedSurah >= 1 ? lastListenedSurah : 112)) ?? bundledSurahs[0]);
  const [loadingSurah, setLoadingSurah] = useState(false);
  const [fromAyah, setFromAyah] = useState<number>(lastListenedAyah ?? 1);
  const [toAyah, setToAyah] = useState<number>(Math.min(4, activeSurah.ayahs.length));
  const [mode, setMode] = useState<"reading" | "memorization" | "revision">("reading");
  const [showTranslation, setShowTranslation] = useState(!isRtl);
  const [revealedInHifz, setRevealedInHifz] = useState(false);

  // Reciter & Playback
  const [reciterId, setReciterId] = useState<string>(getReciter(studentPreferredReciter ?? classDefaultReciter ?? DEFAULT_RECITER).id);
  const [speed, setSpeed] = useState<number>(1);
  const [repeatCount, setRepeatCount] = useState<number>(1);
  const [playingAyah, setPlayingAyah] = useState<number | null>(null);
  /**
   * Le numéro de verset en cours, doublé d'une référence.
   *
   * Pourquoi : l'élément audio est caché, donc la seule « pause » qui arrive est
   * celle que provoque le changement de `src` au verset suivant. Avec
   * `onPause={() => setPlayingAyah(null)}`, cet événement arrivait APRÈS le
   * début du verset suivant et remettait l'état à zéro : la file s'arrêtait donc
   * au premier verset — exactement le symptôme signalé (« toute la sourate » ne
   * joue qu'un verset). La lecture enchaînée se fie maintenant à la référence et
   * seule `stopPlayback` remet l'état à zéro.
   */
  const playingAyahRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<number[]>([]);
  const repeatsLeftRef = useRef(1);

  // Recording + TajweedFormer SDK + Speech Fallback
  const [consentGiven, setConsentGiven] = useState(true);
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioData, setAudioData] = useState<string | null>(null);
  const [transcript, setTranscript] = useState("");
  const [engineUsed, setEngineUsed] = useState<"tajweedformer" | "browser-speech" | "manual-transcript">("browser-speech");
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [analysis, setAnalysis] = useState<StudioAnalysisPayload | null>(null);
  const [savingTake, setSavingTake] = useState(false);
  const [tfModelVersion, setTfModelVersion] = useState<string | null>(null);

  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const speechRecRef = useRef<Recognition | null>(null);
  const tfModelRef = useRef<TajweedModel | null>(null);
  const tfSessionRef = useRef<TajweedSession | null>(null);
  const studentReplayRef = useRef<HTMLAudioElement | null>(null);

  // Teacher Review State
  const [reviewingTake, setReviewingTake] = useState<StudioTake | null>(null);
  // V5-6: id of the take saved during this session, so the assessment panel has
  // something to read. It stays null until a take exists — the panel hides itself.
  const [assessmentTakeId, setAssessmentTakeId] = useState<number | null>(null);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewAudio, setReviewAudio] = useState<string | null>(null);
  const [recordingTeacherAudio, setRecordingTeacherAudio] = useState(false);
  const teacherAudioRecRef = useRef<MediaRecorder | null>(null);

  // Admin Settings Draft
  const [adminDraft, setAdminDraft] = useState<Partial<StudioSettings>>({});
  const [qlKeyInput, setQlKeyInput] = useState("");

  function showBanner(text: string, tone: "ok" | "err" | "warn" = "ok") {
    setBanner({ text, tone });
    window.setTimeout(() => setBanner((cur) => (cur?.text === text ? null : cur)), 4500);
  }

  const logOperationalError = useCallback(
    (source: string, code: string, message: string) => {
      void fetcher("/api/studio", {
        method: "POST",
        body: JSON.stringify({ school, action: "log-error", source, code, message }),
      }).catch(() => undefined);
    },
    [fetcher, school],
  );

  const loadStudio = useCallback(async () => {
    setLoadingStudio(true);
    try {
      const res = await fetcher(`/api/studio?school=${school}`);
      const json = await res.json();
      if (res.ok) {
        setSettings(json.settings as StudioSettings);
        setTakes((json.takes as StudioTake[]) ?? []);
        setOpErrors((json.errors as typeof opErrors) ?? []);
        setAdminDraft(json.settings as StudioSettings);
        setQlKeyInput((json.settings as StudioSettings).quranLabKey ?? "");
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingStudio(false);
    }
  }, [fetcher, school]);

  useEffect(() => {
    // Defer the network request until after the effect setup.
    void Promise.resolve().then(loadStudio);
  }, [loadStudio]);

  function changeSurah(value: number, range?: { from?: number; to?: number }) {
    const bundled = bundledSurahs.find((item) => item.number === value);
    setSurahNumber(value);
    if (bundled) {
      setActiveSurah(bundled);
      setLoadingSurah(false);
    }
    setFromAyah(range?.from ?? 1);
    setToAyah(range?.to ?? Math.min(7, bundled?.ayahs.length ?? 7));
  }

  // Load any Surah 1..114 on demand from verified source
  useEffect(() => {
    let cancelled = false;
    const bundled = bundledSurahs.find((s) => s.number === surahNumber);
    if (bundled) return;
    queueMicrotask(() => {
      if (!cancelled) setLoadingSurah(true);
    });
    fetch(`/api/quran/surah?n=${surahNumber}`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json.surah) {
          setActiveSurah(json.surah as Surah);
          setFromAyah(1);
          setToAyah(Math.min(7, (json.surah as Surah).ayahs.length));
        }
      })
      .catch(() => {
        if (!cancelled) showBanner("Offline: switched to bundled Surah.", "warn");
      })
      .finally(() => {
        if (!cancelled) setLoadingSurah(false);
      });
    return () => {
      cancelled = true;
    };
  }, [surahNumber]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      try { speechRecRef.current?.stop(); } catch { /* ignore */ }
    };
  }, []);

  const approvedReciters = useMemo(() => {
    const allowed = settings?.approvedReciters;
    if (!allowed?.length) return RECITERS;
    const filtered = RECITERS.filter((r) => allowed.includes(r.id));
    return filtered.length ? filtered : RECITERS;
  }, [settings]);

  const selectedAyahs = useMemo(() => {
    const lo = Math.max(1, Math.min(fromAyah, toAyah));
    const hi = Math.min(activeSurah.ayahs.length, Math.max(fromAyah, toAyah));
    return activeSurah.ayahs.filter((a) => a.number >= lo && a.number <= hi);
  }, [activeSurah, fromAyah, toAyah]);

  // ── Reciter Playback & Last Listening Position ──
  async function saveListeningPosition(surahNum: number, ayahNum: number) {
    if (school !== "otrojah") return;
    await authFetch("/api/quran/reciter", {
      method: "POST",
      body: JSON.stringify({ action: "position", studentId, surah: surahNum, ayah: ayahNum }),
    }).catch(() => undefined);
  }

  function playAyah(ayahNum: number, reps = repeatCount) {
    const target = activeSurah.ayahs.find((a) => a.number === ayahNum);
    if (!target || !audioRef.current) return;
    repeatsLeftRef.current = reps;
    audioRef.current.src = reciterAudioUrl(reciterId, target.globalNumber);
    audioRef.current.playbackRate = speed;
    playingAyahRef.current = ayahNum;
    audioRef.current
      .play()
      .then(() => {
        setPlayingAyah(ayahNum);
        void saveListeningPosition(activeSurah.number, ayahNum);
      })
      .catch(() => {
        playingAyahRef.current = null;
        setPlayingAyah(null);
        showBanner("Audio unavailable — check connection.", "warn");
      });
  }

  function playRange() {
    queueRef.current = selectedAyahs.map((a) => a.number);
    if (queueRef.current.length) playAyah(queueRef.current[0], 1);
  }

  function playWholeSurah() {
    queueRef.current = activeSurah.ayahs.map((a) => a.number);
    if (queueRef.current.length) playAyah(queueRef.current[0], 1);
  }

  function stopPlayback() {
    audioRef.current?.pause();
    queueRef.current = [];
    playingAyahRef.current = null;
    setPlayingAyah(null);
  }

  function onAudioEnded() {
    const current = playingAyahRef.current;
    if (repeatsLeftRef.current > 1 && current !== null) {
      repeatsLeftRef.current -= 1;
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        void audioRef.current.play();
      }
      return;
    }
    const q = queueRef.current;
    if (q.length && current !== null) {
      const idx = q.indexOf(current);
      if (idx >= 0 && idx + 1 < q.length) {
        // Le verset suivant reprend la file : c'est ce qui fait jouer la sourate
        // entière, et pas seulement le premier verset.
        playAyah(q[idx + 1], 1);
        return;
      }
    }
    queueRef.current = [];
    playingAyahRef.current = null;
    setPlayingAyah(null);
  }

  async function selectReciter(id: string) {
    if (reciterLocked && !isStaff) {
      showBanner("Your teacher has assigned your required reciter.", "warn");
      return;
    }
    setReciterId(id);
    if (school === "otrojah") {
      await authFetch("/api/quran/reciter", {
        method: "POST",
        body: JSON.stringify({ action: "choose", studentId, reciterId: id }),
      }).catch(() => undefined);
    }
    onReciterSaved?.(id);
  }

  // ── Recording + TajweedFormer Streaming + Speech Recognition ──
  async function startRecitation() {
    setTranscript("");
    setAnalysis(null);
    setAudioData(null);
    setElapsedSec(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = () => setAudioData(typeof reader.result === "string" ? reader.result : null);
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((tr) => tr.stop());
      };
      recorder.start();
      setRecording(true);

      // 1. Attempt Quran-Lab TajweedFormer WebAssembly SDK if key is configured
      const qlKey = getConfiguredQuranLabKey(settings?.clientWebKey);
      if (qlKey) {
        const loaded = await loadTajweedFormerModel(
          qlKey,
          school === "otrojah" ? "children" : "general",
          (pct) => setModelProgress(pct < 100 ? pct : null),
        );
        if (loaded.model) {
          tfModelRef.current = loaded.model;
          setTfModelVersion(loaded.model.version);
          try {
            const sess = await startTajweedFormerSession(loaded.model, (decoded) => {
              setTranscript(decoded.text);
            });
            tfSessionRef.current = sess;
            setEngineUsed("tajweedformer");
            return;
          } catch (err) {
            logOperationalError("tajweedformer", "session_failed", err instanceof Error ? err.message : "Session error");
          }
        } else if (loaded.errorCode) {
          logOperationalError("tajweedformer", loaded.errorCode, loaded.errorMessage ?? "Load failed");
        }
      }

      // 2. Graceful fallback: Browser Arabic Speech Recognition (offline/manual transcript always works too)
      const w = window as unknown as {
        SpeechRecognition?: new () => Recognition;
        webkitSpeechRecognition?: new () => Recognition;
      };
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (Ctor) {
        const rec = new Ctor();
        rec.lang = "ar-SA";
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (ev) => {
          let txt = "";
          for (let i = 0; i < ev.results.length; i++) txt += `${ev.results[i][0]?.transcript ?? ""} `;
          setTranscript(txt.trim());
        };
        rec.onerror = (ev) => {
          if (ev.error && ev.error !== "aborted") {
            logOperationalError("browser-speech", ev.error, "Browser speech recognition error");
          }
        };
        speechRecRef.current = rec;
        rec.start();
        setEngineUsed("browser-speech");
      } else {
        setEngineUsed("manual-transcript");
      }
    } catch (err) {
      setRecording(false);
      logOperationalError("microphone", "microphone_denied", err instanceof Error ? err.message : "Permission denied");
      showBanner("Microphone permission was not granted. You can still type/adjust transcript or play reciters.", "warn");
    }
  }

  async function stopRecitation() {
    setRecording(false);
    if (mediaRecRef.current?.state === "recording") mediaRecRef.current.stop();
    try { speechRecRef.current?.stop(); } catch { /* ignore */ }

    if (tfSessionRef.current && tfModelRef.current) {
      try {
        const tfRes = await finishTajweedFormerSession(
          tfSessionRef.current,
          tfModelRef.current,
          activeSurah.number,
          selectedAyahs[0]?.number ?? 1,
          selectedAyahs[selectedAyahs.length - 1]?.number ?? 1,
        );
        tfSessionRef.current = null;
        const result = analyzeStudioRecitation({
          ayahs: selectedAyahs,
          transcript: tfRes.decodedText || transcript,
          durationSec: elapsedSec,
          engine: "tajweedformer",
          modelVersion: tfRes.modelVersion,
          wordTimings: tfRes.words,
          headSummary: tfRes.headSummary,
        });
        setTranscript(tfRes.decodedText || transcript);
        setAnalysis(result);
        return;
      } catch (err) {
        logOperationalError("tajweedformer", "finish_failed", err instanceof Error ? err.message : "Finish error");
        tfSessionRef.current = null;
      }
    }

    // Run local alignment automatically if transcript was captured
    if (transcript.trim()) {
      setAnalysis(
        analyzeStudioRecitation({
          ayahs: selectedAyahs,
          transcript,
          durationSec: elapsedSec,
          engine: engineUsed,
        }),
      );
    }
  }

  function runManualAnalysis() {
    const result = analyzeStudioRecitation({
      ayahs: selectedAyahs,
      transcript,
      durationSec: elapsedSec,
      engine: transcript.trim() && engineUsed === "tajweedformer" ? "tajweedformer" : engineUsed === "browser-speech" ? "browser-speech" : "manual-transcript",
      modelVersion: tfModelVersion,
    });
    setAnalysis(result);
  }

  async function saveOrSubmitTake(submitToTeacher: boolean) {
    if (!settings?.recordingAllowed && audioData) {
      showBanner("Audio storage is disabled by administrator settings.", "err");
      return;
    }
    if (settings?.consentRequired && !consentGiven) {
      showBanner(t("rec.consent"), "err");
      return;
    }
    const finalAnalysis =
      analysis ??
      analyzeStudioRecitation({
        ayahs: selectedAyahs,
        transcript,
        durationSec: elapsedSec,
        engine: engineUsed,
      });

    setSavingTake(true);
    try {
      const res = await fetcher("/api/studio", {
        method: "POST",
        body: JSON.stringify({
          school,
          action: "save-take",
          studentId,
          halaqaId: halaqaId ?? null,
          halaqaName: halaqaName ?? null,
          mode,
          surahNumber: activeSurah.number,
          surahName: isRtl ? activeSurah.arabicName : activeSurah.name,
          fromAyah: selectedAyahs[0]?.number ?? 1,
          toAyah: selectedAyahs[selectedAyahs.length - 1]?.number ?? 1,
          reciterId,
          audioData,
          durationSec: elapsedSec,
          transcript,
          engineUsed,
          consentGiven,
          analysis: finalAnalysis,
          submitToTeacher,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not save take.");
      setTakes((cur) => [json.take as StudioTake, ...cur]);
      setAssessmentTakeId((json.take as StudioTake).id);
      if (json.earnedXp && onXpEarned) onXpEarned(Number(json.earnedXp));
      onTakeSaved?.();
      showBanner(
        submitToTeacher
          ? `Submitted to teacher!${json.earnedXp ? ` +${json.earnedXp} XP` : ""}`
          : `Saved to Recording Library.${json.earnedXp ? ` +${json.earnedXp} XP` : ""}`,
      );
    } catch (err) {
      showBanner(err instanceof Error ? err.message : "Could not save take.", "err");
    } finally {
      setSavingTake(false);
    }
  }

  function replaySegment(startMs?: number, endMs?: number) {
    const el = studentReplayRef.current;
    if (!el || !audioData) return;
    el.currentTime = (startMs ?? 0) / 1000;
    void el.play();
    if (endMs && endMs > (startMs ?? 0)) {
      const ms = endMs - (startMs ?? 0) + 250;
      window.setTimeout(() => {
        if (!el.paused) el.pause();
      }, ms);
    }
  }

  // ── Teacher Review Handlers ──
  function toggleAiFlag(take: StudioTake, wordIndex: number, modeAction: "dismiss" | "confirm") {
    const cur = take.teacherOverrides ?? { dismissedIndices: [], confirmedIndices: [] };
    const dismissed = new Set(cur.dismissedIndices);
    const confirmed = new Set(cur.confirmedIndices);
    if (modeAction === "dismiss") {
      if (dismissed.has(wordIndex)) dismissed.delete(wordIndex);
      else { dismissed.add(wordIndex); confirmed.delete(wordIndex); }
    } else {
      if (confirmed.has(wordIndex)) confirmed.delete(wordIndex);
      else { confirmed.add(wordIndex); dismissed.delete(wordIndex); }
    }
    const updated: StudioTake = {
      ...take,
      teacherOverrides: { dismissedIndices: [...dismissed], confirmedIndices: [...confirmed] },
    };
    setReviewingTake(updated);
  }

  async function toggleTeacherVoiceNote() {
    if (recordingTeacherAudio && teacherAudioRecRef.current) {
      teacherAudioRecRef.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setRecordingTeacherAudio(false);
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === "string") setReviewAudio(reader.result);
        };
        reader.readAsDataURL(blob);
      };
      mr.start();
      teacherAudioRecRef.current = mr;
      setRecordingTeacherAudio(true);
    } catch {
      showBanner("Microphone permission required for voice feedback.", "warn");
    }
  }

  async function saveTeacherReview(status: "reviewed" | "needs_revision") {
    if (!reviewingTake) return;
    const res = await fetcher("/api/studio", {
      method: "POST",
      body: JSON.stringify({
        school,
        action: "teacher-review",
        id: reviewingTake.id,
        status,
        teacherComment: reviewComment,
        teacherAudio: reviewAudio,
        teacherOverrides: reviewingTake.teacherOverrides,
        recordToHalaqa: school === "ahl",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showBanner(json.error || "Could not save review.", "err");
      return;
    }
    const saved = json.take as StudioTake;
    setTakes((cur) => cur.map((tk) => (tk.id === saved.id ? saved : tk)));
    setAssessmentTakeId(saved.id);
    setReviewingTake(null);
    setReviewComment("");
    setReviewAudio(null);
    showBanner("Teacher evaluation saved.");
  }

  async function saveAdminSettings() {
    const res = await fetcher("/api/studio", {
      method: "POST",
      body: JSON.stringify({
        school,
        action: "admin-settings",
        ...adminDraft,
        quranLabKey: qlKeyInput,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showBanner(json.error || "Failed to save settings.", "err");
      return;
    }
    await loadStudio();
    showBanner("Studio settings updated.");
  }

  const lookupName = (id: number) => studentsLookup?.find((s) => s.id === id)?.name ?? studentName;

  if (loadingStudio) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-24 rounded-2xl" />
        <div className="skeleton h-72 rounded-2xl" />
      </div>
    );
  }

  if (settings && !settings.enabled && !isAdmin) {
    return (
      <div className="rounded-2xl border border-[#e3dcd0] bg-[#fcf9f2] p-8 text-center">
        <AlertTriangle className="mx-auto text-[#b47c32]" size={28} />
        <p className="mt-3 text-sm font-semibold text-[#11352a]">{t("adm.disabledNotice")}</p>
      </div>
    );
  }

  const subTabs = [
    { id: "workspace" as const, label: t("tab.workspace"), count: undefined },
    { id: "library" as const, label: t("tab.library"), count: takes.filter((tk) => tk.studentId === studentId).length },
    ...(isStaff ? [{ id: "teacher" as const, label: t("tab.teacher"), count: takes.filter((tk) => tk.status === "submitted").length }] : []),
    ...(isAdmin ? [{ id: "admin" as const, label: t("tab.admin"), count: undefined }] : []),
  ];

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className={cn("space-y-5", isRtl && "lang-ar")}>
      <audio ref={audioRef} onEnded={onAudioEnded} className="hidden" />

      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#11352a] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#e7d3a0]">
              <Sparkles size={13} />
              {settings?.hasQuranLabKey ? "Quran-Lab TajweedFormer V4" : "TajweedFormer SDK Ready · Fallback Active"}
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-semibold sm:text-3xl">{t("studio.title")}</h2>
            <p className="mt-1 text-xs text-white/75">{isYouth ? t("studio.subtitle.youth") : t("studio.subtitle.adult")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-[#f3e3bb]">
              {studentName}{halaqaName ? ` · ${halaqaName}` : ""}
            </span>
          </div>
        </div>
      </section>

      {banner && (
        <div
          role="status"
          className={cn(
            "rounded-xl px-4 py-3 text-xs font-semibold",
            banner.tone === "err"
              ? "bg-red-50 text-red-800 ring-1 ring-red-200"
              : banner.tone === "warn"
                ? "bg-[#fef7e6] text-[#8a601b] ring-1 ring-[#f2dfb3]"
                : "bg-[#eaf4ec] text-[#1d5e3c] ring-1 ring-[#c3e2ca]",
          )}
        >
          {banner.text}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="scroll-thin flex gap-1.5 overflow-x-auto border-b border-[#dfe5dd] pb-px">
        {subTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id)}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition",
              subTab === item.id ? "border-[#11352a] text-[#11352a]" : "border-transparent text-[#738077] hover:text-[#11352a]",
            )}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="rounded-full bg-[#edf1eb] px-2 py-0.5 text-[10px]">{formatNumber(item.count)}</span>
            )}
          </button>
        ))}
      </div>

      {/* ════════════════════ 1. RECITATION WORKSPACE ════════════════════ */}
      {subTab === "workspace" && (
        <div className="space-y-5">
          {/* TOP SECTION: Surah, Ayah Range, Recitation Mode, Reciter */}
          <section className="rounded-2xl border border-[#dfe5dd] bg-white p-4 shadow-sm sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="lg:col-span-2">
                <span className="label">{t("top.surah")} ({formatNumber(ALL_SURAHS.length)})</span>
                <select
                  className="input"
                  value={surahNumber}
                  onChange={(e) => {
                    stopPlayback();
                    changeSurah(Number(e.target.value));
                  }}
                >
                  {ALL_SURAHS.map((s) => (
                    <option key={s.number} value={s.number}>
                      {formatNumber(s.number)}. {s.arabicName} — {s.name} ({formatNumber(s.ayahCount)})
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <span className="label">{t("top.fromAyah")} / {t("top.toAyah")}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={activeSurah.ayahs.length}
                    className="input text-center"
                    value={fromAyah}
                    onChange={(e) => setFromAyah(Math.max(1, Math.min(activeSurah.ayahs.length, Number(e.target.value) || 1)))}
                  />
                  <input
                    type="number"
                    min={1}
                    max={activeSurah.ayahs.length}
                    className="input text-center"
                    value={toAyah}
                    onChange={(e) => setToAyah(Math.max(1, Math.min(activeSurah.ayahs.length, Number(e.target.value) || 1)))}
                  />
                </div>
              </div>

              <label>
                <span className="label">{t("top.mode")}</span>
                <select
                  className="input"
                  value={mode}
                  onChange={(e) => {
                    const next = e.target.value as "reading" | "memorization" | "revision";
                    setMode(next);
                    setRevealedInHifz(false);
                  }}
                >
                  <option value="reading">{t("mode.reading")}</option>
                  <option value="memorization">{t("mode.memorization")}</option>
                  <option value="revision">{t("mode.revision")}</option>
                </select>
              </label>

              <label>
                <span className="label">{t("top.reciter")}</span>
                <select
                  className="input"
                  value={reciterId}
                  disabled={reciterLocked && !isStaff}
                  onChange={(e) => void selectReciter(e.target.value)}
                >
                  {approvedReciters.map((r) => (
                    <option key={r.id} value={r.id}>
                      {isRtl ? r.nameAr : r.nameEn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Revision Mode Targets Bar */}
            {mode === "revision" && (
              <div className="mt-4 rounded-xl border border-[#ebdec1] bg-[#fcf8ee] p-3.5">
                <p className="text-xs font-bold text-[#8a6420]">{t("mushaf.revisionTargets")}</p>
                {revisionTargets.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {revisionTargets.slice(0, 6).map((rt) => (
                      <button
                        key={rt.id}
                        type="button"
                        onClick={() => {
                          if (rt.surahNumber) changeSurah(rt.surahNumber, { from: rt.fromAyah, to: rt.toAyah });
                          else {
                            if (rt.fromAyah) setFromAyah(rt.fromAyah);
                            if (rt.toAyah) setToAyah(rt.toAyah);
                          }
                        }}
                        className="rounded-lg border border-[#dfd1ae] bg-white px-3 py-1.5 text-xs font-semibold text-[#11352a] hover:bg-[#f7f1e1]"
                      >
                        {rt.title}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-[#7d6e4c]">{t("mushaf.noRevision")}</p>
                )}
              </div>
            )}
          </section>

          {/* MAIN SECTION: Digital Mushaf + Microphone & Comparison Controls */}
          <div className="grid gap-5 lg:grid-cols-[1.25fr_.75fr]">
            {/* Digital Mushaf */}
            <section className="rounded-2xl border border-[#dfe5dd] bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eaece6] px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <BookOpen size={16} className="text-[#11352a]" />
                  <h3 className="font-display text-lg font-semibold text-[#11352a]">
                    {t("mushaf.title")} · {isRtl ? activeSurah.arabicName : activeSurah.name}
                  </h3>
                  {loadingSurah && <LoaderCircle size={14} className="animate-spin text-[#11352a]" />}
                </div>
                <div className="flex items-center gap-2">
                  {mode === "memorization" && (
                    <button
                      type="button"
                      onClick={() => setRevealedInHifz(!revealedInHifz)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#f4eee2] px-3 py-1.5 text-xs font-semibold text-[#8c6423]"
                    >
                      {revealedInHifz ? <EyeOff size={13} /> : <Eye size={13} />}
                      {revealedInHifz ? t("mushaf.hide") : t("mushaf.reveal")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowTranslation(!showTranslation)}
                    className="rounded-lg border border-[#dfe5dd] px-3 py-1.5 text-xs font-semibold text-[#53645a] hover:bg-[#f4f7f2]"
                  >
                    {t("mushaf.translation")}
                  </button>
                </div>
              </div>

              <div className="max-h-[470px] divide-y divide-[#f1ece0] overflow-y-auto px-5 py-2">
                {mode === "memorization" && !revealedInHifz ? (
                  <div className="py-12 text-center">
                    <HelpCircle size={32} className="mx-auto text-[#9e7430]" />
                    <p className="mx-auto mt-3 max-w-md text-xs leading-6 text-[#647369]">{t("mushaf.hiddenMsg")}</p>
                    <p className="mt-2 font-display text-lg text-[#11352a]">
                      {activeSurah.arabicName} ({formatNumber(selectedAyahs[0]?.number ?? 1)}–{formatNumber(selectedAyahs[selectedAyahs.length - 1]?.number ?? 1)})
                    </p>
                  </div>
                ) : (
                  selectedAyahs.map((ayah) => {
                    const isPlaying = playingAyah === ayah.number;
                    const checksForAyah = analysis?.wordChecks.filter((w) => w.ayahNumber === ayah.number) ?? [];
                    return (
                      <article
                        key={ayah.number}
                        className={cn(
                          "py-4 transition",
                          isPlaying && "rounded-xl bg-[#f7f4e8] px-3",
                        )}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className={cn("grid h-7 w-7 place-items-center rounded-full text-xs font-bold", isPlaying ? "bg-[#11352a] text-white" : "bg-[#eef2ec] text-[#11352a]")}>
                            {formatNumber(ayah.number)}
                          </span>
                          <button
                            type="button"
                            onClick={() => (isPlaying ? stopPlayback() : playAyah(ayah.number, repeatCount))}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#edf3ed] px-2.5 py-1 text-[11px] font-semibold text-[#11352a] hover:bg-[#dce8dc]"
                          >
                            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                            {t("rec.listen")}
                          </button>
                        </div>

                        {checksForAyah.length > 0 ? (
                          <p dir="rtl" lang="ar" className={cn("nr-ar flex flex-wrap gap-x-2 gap-y-1 text-right leading-[2.2]", isYouth ? "text-[30px]" : "text-[26px]")}>
                            {checksForAyah.map((wc, idx) => (
                              <button
                                key={`${ayah.number}-${idx}`}
                                type="button"
                                onClick={() => replaySegment(wc.startMs, wc.endMs)}
                                title={`Confidence: ${Math.round(wc.confidence * 100)}%`}
                                className={cn(
                                  "rounded-lg px-1.5 transition",
                                  wc.status === "ok" && "bg-[#e7f4ea] text-[#14532d]",
                                  wc.status === "review" && "bg-[#fef3c7] text-[#92400e] underline decoration-dotted",
                                  wc.status === "error" && "bg-[#fee2e2] text-[#991b1b] underline",
                                )}
                              >
                                {wc.expected || wc.received}
                              </button>
                            ))}
                          </p>
                        ) : (
                          <p dir="rtl" lang="ar" className={cn("nr-ar text-right leading-[2.2] text-[#11352a]", isYouth ? "text-[30px]" : "text-[26px]")}>
                            {ayah.arabic}
                          </p>
                        )}

                        {showTranslation && (
                          <p className="mt-2 text-xs leading-6 text-[#68766d]" dir="ltr">{ayah.translation}</p>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </section>

            {/* Recorder, Repeater & Comparison Column */}
            <div className="space-y-4">
              {/* Microphone Recording Card */}
              <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 text-center shadow-sm">
                {isYouth && <p className="mb-3 rounded-xl bg-[#f1f6f1] px-3 py-2 text-xs text-[#284b3d]">{t("rec.youthGuide")}</p>}

                <div className="flex flex-col items-center">
                  <button
                    type="button"
                    disabled={modelProgress !== null}
                    onClick={() => (recording ? void stopRecitation() : void startRecitation())}
                    className={cn(
                      "relative grid place-items-center rounded-full text-white shadow-lg transition",
                      isYouth ? "h-24 w-24" : "h-20 w-20",
                      recording ? "bg-red-700 hover:bg-red-800" : "bg-[#11352a] hover:scale-105 hover:bg-[#194a3b]",
                    )}
                  >
                    {recording ? <Square size={isYouth ? 28 : 22} fill="currentColor" /> : <Mic size={isYouth ? 34 : 26} />}
                  </button>

                  <p className="mt-3 text-sm font-bold text-[#11352a]">
                    {modelProgress !== null
                      ? `TajweedFormer (${modelProgress}%)…`
                      : recording
                        ? `${t("rec.stop")} · ${formatNumber(Math.floor(elapsedSec / 60))}:${String(elapsedSec % 60).padStart(2, "0")}`
                        : t("rec.start")}
                  </p>
                </div>

                {/* Consent checkbox */}
                {settings?.consentRequired && (
                  <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-xl bg-[#f8faf7] p-3 text-start text-[11px] text-[#55655b]">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[#11352a]"
                      checked={consentGiven}
                      onChange={(e) => setConsentGiven(e.target.checked)}
                    />
                    <span>{t("rec.consent")}</span>
                  </label>
                )}

                {/* Editable Transcript & Manual Analyze */}
                <div className="mt-4 text-start">
                  <label className="label">{t("rec.transcriptLabel")}</label>
                  <textarea
                    dir="rtl"
                    lang="ar"
                    className="input nr-ar min-h-[76px] text-lg leading-8"
                    value={transcript}
                    onChange={(e) => { setTranscript(e.target.value); setAnalysis(null); }}
                    placeholder="تلاوتك المسموعة تظهر هنا…"
                  />
                  <button
                    type="button"
                    onClick={runManualAnalysis}
                    disabled={!transcript.trim()}
                    className="mt-2 w-full rounded-xl border border-[#d6e0d5] bg-[#f4f7f2] py-2 text-xs font-semibold text-[#11352a] hover:bg-[#e6efe5] disabled:opacity-45"
                  >
                    {t("rec.analyze")}
                  </button>
                </div>
              </section>

              {/* Ayah Repeater & Comparison Player */}
              <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 shadow-sm">
                <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9e7430]">
                  <Headphones size={14} /> {t("player.comparison")}
                </h4>

                {audioData && (
                  <div className="mt-3 rounded-xl bg-[#f4f7f2] p-3">
                    <p className="mb-1.5 text-[11px] font-semibold text-[#11352a]">{t("player.myTake")}</p>
                    <audio ref={studentReplayRef} controls src={audioData} className="h-9 w-full" />
                  </div>
                )}

                <div className="mt-3 space-y-2.5 text-xs">
                  <p className="font-semibold text-[#11352a]">
                    {t("player.reference")}: {isRtl ? getReciter(reciterId).nameAr : getReciter(reciterId).nameEn}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => (playingAyah ? stopPlayback() : playRange())}
                      className="rounded-lg bg-[#11352a] px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      {playingAyah ? t("rec.stop") : t("player.playRange")}
                    </button>
                    <button
                      type="button"
                      onClick={() => (playingAyah ? stopPlayback() : playWholeSurah())}
                      className="rounded-lg bg-[#eaf1ea] px-3 py-1.5 text-[11px] font-semibold text-[#11352a]"
                    >
                      {t("player.playSurah")}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[#66746b]">{t("player.repeat")}:</span>
                    <div className="flex gap-1">
                      {[1, 3, 5, 10].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setRepeatCount(n)}
                          className={cn("rounded-lg px-2 py-1 text-[11px] font-bold", repeatCount === n ? "bg-[#11352a] text-white" : "bg-[#f1f4ef] text-[#55655b]")}
                        >
                          {formatNumber(n)}×
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#66746b]">{t("player.speed")}:</span>
                    <select
                      className="h-8 rounded-lg border border-[#dfe5dd] bg-white px-2 text-[11px]"
                      value={speed}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setSpeed(next);
                        if (audioRef.current) audioRef.current.playbackRate = next;
                      }}
                    >
                      {[0.5, 0.75, 1, 1.25, 1.5].map((s) => (
                        <option key={s} value={s}>{s}×</option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* ANALYSIS SECTION */}
          {analysis && (
            <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#11352a]">{t("an.title")}</h3>
                  <p className="text-[11px] text-[#6e7b72]">{analysis.engineLabel}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-xl bg-[#eaf4ec] px-3 py-1.5 font-bold text-[#1d5e3c]">
                    {t("an.accuracy")}: {formatNumber(analysis.accuracy)}%
                  </span>
                  <span className="rounded-xl bg-[#eef3f8] px-3 py-1.5 font-bold text-[#2b5778]">
                    {t("an.confidence")}: {formatNumber(Math.round(analysis.confidenceAvg * 100))}%
                  </span>
                  <span className="rounded-xl bg-[#f8f1e1] px-3 py-1.5 font-bold text-[#8a6420]">
                    {t("an.continuity")}: {formatNumber(analysis.continuityScore)}%
                  </span>
                </div>
              </div>

              {/* Green / Amber / Red Legend */}
              <div className="mt-3 flex flex-wrap gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#14532d]"><span className="h-2.5 w-2.5 rounded-full bg-[#16a34a]" />{t("an.green")}</span>
                <span className="inline-flex items-center gap-1.5 text-[#92400e]"><span className="h-2.5 w-2.5 rounded-full bg-[#d97706]" />{t("an.amber")}</span>
                <span className="inline-flex items-center gap-1.5 text-[#991b1b]"><span className="h-2.5 w-2.5 rounded-full bg-[#dc2626]" />{t("an.red")}</span>
              </div>

              <div className="mt-5 grid gap-5 md:grid-cols-2">
                {/* Tajweed Indicators */}
                <div>
                  <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#11352a]">{t("an.tajweed")}</h4>
                  <div className="space-y-2">
                    {analysis.tajweedIndicators.map((ind) => (
                      <div
                        key={ind.rule}
                        className={cn(
                          "rounded-xl border p-3 text-xs",
                          ind.status === "ok"
                            ? "border-[#cce7d3] bg-[#f4fbf6] text-[#14532d]"
                            : ind.status === "review"
                              ? "border-[#fde68a] bg-[#fffbeb] text-[#92400e]"
                              : "border-[#fecaca] bg-[#fef2f2] text-[#991b1b]",
                        )}
                      >
                        <p className="font-bold uppercase">{ind.rule} · {formatNumber(Math.round(ind.confidence * 100))}%</p>
                        <p className="mt-1">{lang === "ar" ? ind.detailAr : lang === "fr" ? ind.detailFr : ind.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Suggestions + NPL-1.2 Disclaimer */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#11352a]">{t("an.suggestions")}</h4>
                  <ul className="space-y-2">
                    {(lang === "ar" ? analysis.suggestionsAr : lang === "fr" ? analysis.suggestionsFr : analysis.suggestions).map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2 rounded-xl bg-[#f8faf7] p-3 text-xs text-[#3b5245]">
                        <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#1d5e3c]" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="rounded-xl border border-[#e7dcc7] bg-[#fcf8f0] p-3 text-[11px] leading-5 text-[#7a643d]">
                    {t("an.nplNotice")}
                  </p>
                </div>
              </div>

              {/* V5-6: assessment layer — expectations to listen to vs findings to review */}
              <div className="mt-5">
                <AssessmentPanel
                  school={school}
                  takeId={assessmentTakeId}
                  lang={lang}
                  canReview={isStaff}
                />
              </div>
            </section>
          )}

          {/* BOTTOM ACTIONS: Record Again, Listen, Save, Submit to Teacher */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dfe5dd] bg-white p-4 shadow-sm">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void startRecitation()}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#d8e0d6] bg-white px-4 text-xs font-semibold text-[#11352a] hover:bg-[#f2f6f1]"
              >
                <RefreshCcw size={14} /> {t("rec.again")}
              </button>
              <button
                type="button"
                onClick={() => (playingAyah ? stopPlayback() : playRange())}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#d8e0d6] bg-white px-4 text-xs font-semibold text-[#11352a] hover:bg-[#f2f6f1]"
              >
                <Volume2 size={14} /> {t("rec.listen")}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingTake || (!audioData && !transcript.trim())}
                onClick={() => void saveOrSubmitTake(false)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#11352a] bg-white px-4 text-xs font-semibold text-[#11352a] hover:bg-[#f2f6f1] disabled:opacity-45"
              >
                <Save size={14} /> {t("rec.save")}
              </button>
              <button
                type="button"
                disabled={savingTake || (!audioData && !transcript.trim())}
                onClick={() => void saveOrSubmitTake(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white shadow hover:bg-[#194a3b] disabled:opacity-45"
              >
                <Send size={14} /> {t("rec.submit")}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ════════════════════ 2. RECORDING LIBRARY ════════════════════ */}
      {subTab === "library" && (
        <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 shadow-sm sm:p-6">
          <h3 className="mb-4 font-display text-xl font-semibold text-[#11352a]">{t("tab.library")}</h3>
          {takes.filter((tk) => tk.studentId === studentId).length === 0 ? (
            <p className="py-10 text-center text-xs text-[#738077]">{t("lib.empty")}</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {takes
                .filter((tk) => tk.studentId === studentId)
                .map((tk) => (
                  <article key={tk.id} className="rounded-2xl border border-[#e3e8df] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#11352a]">
                          {tk.surahName} ({formatNumber(tk.fromAyah)}–{formatNumber(tk.toAyah)})
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#738077]">
                          {t(`mode.${tk.mode}`)} · {aqFormatDate(lang, tk.createdAt)} · {tk.status}
                        </p>
                      </div>
                      {tk.analysis && (
                        <span className="rounded-xl bg-[#eaf4ec] px-2.5 py-1 font-display text-lg font-bold text-[#11352a]">
                          {formatNumber(tk.analysis.accuracy)}%
                        </span>
                      )}
                    </div>

                    {tk.audioData ? (
                      <audio controls preload="none" src={tk.audioData} className="mt-3 h-9 w-full" />
                    ) : (
                      <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-[#f4f6f2] px-3 py-2 text-[11px] text-[#78847b]">
                        <FileAudio size={13} /> {tk.engineUsed}
                      </p>
                    )}

                    {tk.transcript && (
                      <p dir="rtl" lang="ar" className="nr-ar mt-3 rounded-xl bg-[#fcf9f0] p-3 text-right text-lg">
                        {tk.transcript}
                      </p>
                    )}

                    {tk.teacherComment && (
                      <div className="mt-3 rounded-xl bg-[#eaf4ec] p-3 text-xs text-[#1d5e3c]">
                        <strong>{t("lib.teacherNote")}:</strong> {tk.teacherComment}
                        {tk.teacherAudio && <audio controls src={tk.teacherAudio} className="mt-2 h-8 w-full" />}
                      </div>
                    )}

                    <div className="mt-3 flex justify-end gap-2">
                      {tk.status === "saved" && (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await fetcher("/api/studio", {
                              method: "POST",
                              body: JSON.stringify({ school, action: "submit-take", id: tk.id }),
                            });
                            if (r.ok) {
                              await loadStudio();
                              showBanner("Submitted to teacher!");
                            }
                          }}
                          className="rounded-lg bg-[#11352a] px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          {t("rec.submit")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await fetcher("/api/studio", {
                            method: "POST",
                            body: JSON.stringify({ school, action: "delete-take", id: tk.id }),
                          });
                          if (r.ok) {
                            setTakes((cur) => cur.filter((x) => x.id !== tk.id));
                            showBanner("Recording deleted.");
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 size={12} /> {t("lib.delete")}
                      </button>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </section>
      )}

      {/* ════════════════════ 3. TEACHER REVIEW DASHBOARD ════════════════════ */}
      {subTab === "teacher" && isStaff && (
        <section className="space-y-4 rounded-2xl border border-[#dfe5dd] bg-white p-5 shadow-sm sm:p-6">
          <h3 className="font-display text-xl font-semibold text-[#11352a]">{t("teach.queue")}</h3>
          {takes.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#738077]">{t("lib.empty")}</p>
          ) : (
            <div className="space-y-3">
              {takes.map((tk) => (
                <div key={tk.id} className="rounded-2xl border border-[#e3e8df] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#11352a]">
                        {lookupName(tk.studentId)} · {tk.surahName} ({formatNumber(tk.fromAyah)}–{formatNumber(tk.toAyah)})
                      </p>
                      <p className="text-[11px] text-[#738077]">
                        {t(`mode.${tk.mode}`)} · {tk.status} · {aqFormatDate(lang, tk.createdAt)}
                        {tk.analysis ? ` · AI ${formatNumber(tk.analysis.accuracy)}%` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewingTake(tk);
                        setReviewComment(tk.teacherComment ?? "");
                        setReviewAudio(tk.teacherAudio ?? null);
                      }}
                      className="rounded-xl bg-[#11352a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#194a3b]"
                    >
                      Review & Evaluate
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {reviewingTake && (
            <div className="mt-5 rounded-2xl border-2 border-[#11352a]/20 bg-[#f9faf8] p-5">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-lg font-semibold text-[#11352a]">
                  {lookupName(reviewingTake.studentId)} — {reviewingTake.surahName} ({formatNumber(reviewingTake.fromAyah)}–{formatNumber(reviewingTake.toAyah)})
                </h4>
                <button type="button" onClick={() => setReviewingTake(null)} className="text-xs font-semibold text-[#6e7b72]">Close</button>
              </div>
              {reviewingTake.audioData && <audio controls src={reviewingTake.audioData} className="mt-3 h-9 w-full" />}

              {/* V5-6: teacher-facing assessment (confirm / dismiss each finding) */}
              <div className="mt-4">
                <AssessmentPanel
                  school={school}
                  takeId={reviewingTake.id}
                  lang={lang}
                  canReview={true}
                />
              </div>

              {/* Dismiss / Confirm individual AI word flags */}
              {reviewingTake.analysis?.wordChecks && (
                <div className="mt-4 space-y-1.5">
                  <p className="text-[11px] font-bold text-[#6e7b72]">AI Observations (Teacher can dismiss or confirm):</p>
                  <div className="flex flex-wrap gap-2">
                    {reviewingTake.analysis.wordChecks
                      .filter((w) => w.status !== "ok")
                      .map((w) => {
                        const isDismissed = reviewingTake.teacherOverrides?.dismissedIndices?.includes(w.index);
                        const isConfirmed = reviewingTake.teacherOverrides?.confirmedIndices?.includes(w.index);
                        return (
                          <div key={w.index} className={cn("flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs", isDismissed ? "border-[#d8e0d6] bg-white opacity-55" : isConfirmed ? "border-red-300 bg-red-50" : "border-amber-200 bg-amber-50")}>
                            <span dir="rtl" className="nr-ar text-lg">{w.expected || w.received}</span>
                            <button type="button" onClick={() => toggleAiFlag(reviewingTake, w.index, "dismiss")} title={t("teach.dismiss")} className="text-green-700"><Check size={14} /></button>
                            <button type="button" onClick={() => toggleAiFlag(reviewingTake, w.index, "confirm")} title={t("teach.confirm")} className="text-red-700"><XCircle size={14} /></button>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="mt-4 space-y-3">
                <textarea
                  className="input min-h-[84px]"
                  placeholder={t("teach.commentPh")}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleTeacherVoiceNote()}
                    className={cn("inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold", recordingTeacherAudio ? "bg-red-700 text-white" : "border border-[#d8e0d6] bg-white text-[#11352a]")}
                  >
                    <Mic size={13} /> {recordingTeacherAudio ? t("rec.stop") : t("teach.recordVoice")}
                  </button>
                  {reviewAudio && <audio controls src={reviewAudio} className="h-8" />}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => void saveTeacherReview("needs_revision")} className="rounded-xl bg-[#fef3c7] px-4 py-2 text-xs font-bold text-[#92400e]">
                    {t("teach.needsRevision")}
                  </button>
                  <button type="button" onClick={() => void saveTeacherReview("reviewed")} className="rounded-xl bg-[#11352a] px-5 py-2 text-xs font-bold text-white">
                    {t("teach.markReviewed")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ════════════════════ 4. ADMINISTRATOR CONTROLS ════════════════════ */}
      {subTab === "admin" && isAdmin && settings && (
        <section className="space-y-5 rounded-2xl border border-[#dfe5dd] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2">
            <Settings2 size={18} className="text-[#11352a]" />
            <h3 className="font-display text-xl font-semibold text-[#11352a]">{t("tab.admin")}</h3>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#dfe5dd] p-3.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={adminDraft.enabled ?? true}
                onChange={(e) => setAdminDraft({ ...adminDraft, enabled: e.target.checked })}
                className="h-4 w-4 accent-[#11352a]"
              />
              {t("adm.enabled")}
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#dfe5dd] p-3.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={adminDraft.recordingAllowed ?? true}
                onChange={(e) => setAdminDraft({ ...adminDraft, recordingAllowed: e.target.checked })}
                className="h-4 w-4 accent-[#11352a]"
              />
              {t("adm.recAllowed")}
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#dfe5dd] p-3.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={adminDraft.consentRequired ?? true}
                onChange={(e) => setAdminDraft({ ...adminDraft, consentRequired: e.target.checked })}
                className="h-4 w-4 accent-[#11352a]"
              />
              {t("adm.consentReq")}
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className="label">{t("adm.retention")}</span>
              <input
                type="number"
                min={1}
                max={3650}
                className="input"
                value={adminDraft.retentionDays ?? 90}
                onChange={(e) => setAdminDraft({ ...adminDraft, retentionDays: Number(e.target.value) })}
              />
            </label>
            <label>
              <span className="label">{t("adm.qlKey")}</span>
              <input
                className="input"
                dir="ltr"
                placeholder="qlk_v1_..."
                value={qlKeyInput}
                onChange={(e) => setQlKeyInput(e.target.value)}
              />
            </label>
          </div>

          <div>
            <p className="label">{t("adm.approvedReciters")}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {RECITERS.map((r) => {
                const list = adminDraft.approvedReciters ?? RECITERS.map((x) => x.id);
                const checked = list.includes(r.id);
                return (
                  <label key={r.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#e3e8df] p-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked ? [...new Set([...list, r.id])] : list.filter((x) => x !== r.id);
                        if (next.length) setAdminDraft({ ...adminDraft, approvedReciters: next });
                      }}
                      className="h-4 w-4 accent-[#11352a]"
                    />
                    <span>{isRtl ? r.nameAr : r.nameEn}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => void saveAdminSettings()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white hover:bg-[#194a3b]"
            >
              <ShieldCheck size={14} /> {t("adm.save")}
            </button>
          </div>

          {/* Operational Errors */}
          <div className="border-t border-[#eaeee8] pt-4">
            <h4 className="mb-2 text-xs font-bold text-[#11352a]">{t("adm.errors")} ({formatNumber(opErrors.length)})</h4>
            {opErrors.length === 0 ? (
              <p className="text-xs text-[#738077]">No operational studio errors recorded.</p>
            ) : (
              <div className="max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
                {opErrors.map((er) => (
                  <div key={er.id} className="flex items-center justify-between rounded-lg bg-[#fcf8f2] px-3 py-2 text-[#7c5c28]">
                    <span><strong>{er.source}</strong> · {er.code} — {er.message}</span>
                    <span>{aqFormatDate(lang, er.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

void Award;
