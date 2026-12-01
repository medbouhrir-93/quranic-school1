"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, AudioLines, BookOpen, Brain, Check, ChevronLeft, ChevronRight, Ear, Eye, EyeOff, FileAudio, Lightbulb, Mic, Pause, Play, RefreshCcw, Save, Square, Volume2, WandSparkles } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { useI18n } from "@/i18n/provider";
import { DEFAULT_RECITER, RECITERS, getReciter, reciterAudioUrl } from "@/lib/reciters";
import { authFetch } from "@/lib/client-session";
import { analyzeRecitation, normalizeArabic, type RecitationAnalysis } from "@/lib/recitation";
import { getSurah, surahs } from "@/lib/quran";
import { Badge, Button, EmptyState, Progress, SectionHeading, StatusBadge, Tabs } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { Recording } from "@/lib/types";
import { RecordingHistory } from "@/components/recording-history";
import { RecitationStudio } from "@/components/studio/recitation-studio";
import { buildRevisionQueue } from "@/lib/planner";

type RecognitionResult = { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> };
type Recognition = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((event: RecognitionResult) => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };
type RecognitionConstructor = new () => Recognition;

export function QuranStudio() {
  const { t } = useI18n();
  const { data, activeStudent, setData, toast, user } = useSchool();
  const { locale } = useI18n();
  const classDefault = data.classes.find((group) => group.id === activeStudent.classId)?.defaultReciter ?? null;
  const reciterId = getReciter(activeStudent.preferredReciter ?? classDefault ?? DEFAULT_RECITER).id;
  const reciter = getReciter(reciterId);
  const [tab, setTab] = useState("studio");
  const revisionTargets = useMemo(() => {
    const ownMems = data.memorizations.filter((m) => m.studentId === activeStudent.id);
    return buildRevisionQueue(ownMems).slice(0, 5).map((r) => ({
      id: r.id,
      title: `${r.surahName} (${r.fromAyah}–${r.toAyah})`,
      surahNumber: surahs.find((s) => s.name === r.surahName)?.number,
      fromAyah: r.fromAyah,
      toAyah: r.toAyah,
      reason: r.reason,
    }));
  }, [data.memorizations, activeStudent.id]);
  const [surahNumber, setSurahNumber] = useState(112);
  const [selectedAyah, setSelectedAyah] = useState(1);
  const surah = getSurah(surahNumber);
  const ayah = surah.ayahs.find((item) => item.number === Math.min(selectedAyah, surah.ayahs.length)) ?? surah.ayahs[0];
  const [showTranslation, setShowTranslation] = useState(true);
  const [fontSize, setFontSize] = useState(32);
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [repeatCount, setRepeatCount] = useState(1);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [playMode, setPlayMode] = useState<"single" | "surah" | "range">("single");
  const [rangeTo, setRangeTo] = useState(3);
  const [speed, setSpeed] = useState(1);
  const [savingReciter, setSavingReciter] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const queueRef = useRef<number[]>([]);
  const savedPosition = useRef("");
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const repeatsLeft = useRef(1);
  const currentAudioAyah = useRef(1);
  const [transcript, setTranscript] = useState("");
  const [analysis, setAnalysis] = useState<RecitationAnalysis | null>(null);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioData, setAudioData] = useState<string | null>(null);
  const [speechAvailable] = useState(() => typeof window === "undefined" || Boolean(
    (window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }).SpeechRecognition ||
    (window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }).webkitSpeechRecognition
  ));
  const [speechMessage, setSpeechMessage] = useState("Browser Arabic speech recognition is used when available; transcript editing is always available.");
  const [saving, setSaving] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [repetitions, setRepetitions] = useState(0);
  const [hideForRepetition, setHideForRepetition] = useState(false);
  const [testAnswer, setTestAnswer] = useState("");
  const [testAnalysis, setTestAnalysis] = useState<RecitationAnalysis | null>(null);
  const [testAyah, setTestAyah] = useState(1);
  const recordings = data.recordings.filter((item) => item.studentId === activeStudent.id).sort((a,b) => b.id-a.id);
  const weakMemories = data.memorizations.filter((item) => item.studentId === activeStudent.id).sort((a,b) => (a.mastery + a.lapses * -8) - (b.mastery + b.lapses * -8));

  useEffect(() => {
    return () => { streamRef.current?.getTracks().forEach((track) => track.stop()); recognitionRef.current?.stop(); };
  }, []);
  function changeAyah(value: number) {
    setSelectedAyah(value);
    setTranscript("");
    setAnalysis(null);
    setTestAnswer("");
    setTestAnalysis(null);
    setRepetitions(0);
    setAudioData(null);
  }
  function changeSurah(value: number) {
    setSurahNumber(value);
    changeAyah(1);
    setTestAyah(1);
  }
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  function playAyah(number: number, repetitions = repeatCount) {
    const target = surah.ayahs.find((item) => item.number === number);
    if (!target || !audioRef.current) return;
    setAudioError(""); currentAudioAyah.current = number; repeatsLeft.current = repetitions;
    // The reciter's own bitrate is part of the URL, so every edition streams correctly.
    audioRef.current.src = reciterAudioUrl(reciterId, target.globalNumber);
    audioRef.current.playbackRate = speed;
    audioRef.current.play().then(() => { setPlaying(true); void savePosition(surah.number, number); }).catch(() => { setPlaying(false); setAudioError(t("quran.audioError")); });
  }
  const isStaff = user.role === "admin" || user.role === "teacher";
  const isPlayingQueue = playing && playMode !== "single";
  /** Plays a short sample of a reciter without changing the saved choice. */
  function preview(id: string) {
    previewRef.current?.pause();
    const audio = new Audio(reciterAudioUrl(id, 1));
    previewRef.current = audio;
    setPreviewing(id);
    audio.onended = () => setPreviewing(null);
    audio.onerror = () => { setPreviewing(null); toast(t("quran.audioError"), "", "error"); };
    void audio.play().catch(() => { setPreviewing(null); toast(t("quran.audioError"), "", "error"); });
  }
  /** Saves the student's own choice. Refused by the server when a teacher locked it. */
  async function chooseReciter(id: string) {
    setSavingReciter(true);
    const response = await authFetch("/api/quran/reciter", { method: "POST", body: JSON.stringify({ action: "choose", studentId: activeStudent.id, reciterId: id }) }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    setSavingReciter(false);
    if (!response?.ok) { toast(t("quran.locked"), String(result?.error ?? ""), "error"); return; }
    if (result?.student) setData((current) => ({ ...current, students: current.students.map((row) => (row.id === result.student.id ? result.student : row)) }));
    toast(t("quran.saved"), t("quran.savedHint", { name: getReciter(id).nameEn }));
  }
  /** Staff only: set the reciter for the whole class, require it for one student, or release the choice. */
  async function assignReciter(options: { studentId?: number | null; classId?: number | null; lock?: boolean; release?: boolean }) {
    setSavingReciter(true);
    const payload: Record<string, unknown> = { action: "assign", reciterId: options.release ? null : reciterId };
    if (options.studentId) payload.studentId = options.studentId;
    if (options.classId) payload.classId = options.classId;
    if (options.lock) payload.lock = true;
    const response = await authFetch("/api/quran/reciter", { method: "POST", body: JSON.stringify(payload) }).catch(() => null);
    const result = await response?.json().catch(() => ({}));
    setSavingReciter(false);
    if (!response?.ok) { toast(t("common.error"), String(result?.error ?? ""), "error"); return; }
    if (result?.student) setData((current) => ({ ...current, students: current.students.map((row) => (row.id === result.student.id ? result.student : row)) }));
    if (result?.klass) setData((current) => ({ ...current, classes: current.classes.map((row) => (row.id === result.klass.id ? result.klass : row)) }));
    toast(t("quran.assigned"));
  }
  /** Remembers where the student stopped, so they can resume on any device. */
  async function savePosition(surahNum: number, ayahNum: number) {
    const key = `${surahNum}:${ayahNum}`;
    if (savedPosition.current === key) return;
    savedPosition.current = key;
    await authFetch("/api/quran/reciter", { method: "POST", body: JSON.stringify({ action: "position", studentId: activeStudent.id, surah: surahNum, ayah: ayahNum }) }).catch(() => undefined);
  }
  function playSequence(ayahs: number[], mode: "surah" | "range") {
    if (!ayahs.length) return;
    queueRef.current = ayahs;
    setPlayMode(mode);
    changeAyah(ayahs[0]);
    playAyah(ayahs[0], 1);
  }
  function playWholeSurah() { playSequence(surah.ayahs.map((item) => item.number), "surah"); }
  function playRange() { const from = Math.min(selectedAyah, rangeTo); const to = Math.max(selectedAyah, rangeTo); playSequence(Array.from({ length: to - from + 1 }, (_, i) => from + i), "range"); }
  function stopAudio() { audioRef.current?.pause(); queueRef.current = []; setPlaying(false); }
  function audioEnded() {
    if (repeatsLeft.current > 1) { repeatsLeft.current -= 1; if (audioRef.current) { audioRef.current.currentTime = 0; void audioRef.current.play(); } return; }
    const queue = queueRef.current;
    if (queue.length) {
      const at = queue.indexOf(currentAudioAyah.current);
      if (at >= 0 && at + 1< queue.length) { const next = queue[at + 1]; changeAyah(next); playAyah(next, 1); return; }
      queueRef.current = []; setPlaying(false); return;
    }
    if (autoAdvance && currentAudioAyah.current < surah.ayahs.length) { playAyah(currentAudioAyah.current + 1, 1); changeAyah(currentAudioAyah.current + 1); }
    else setPlaying(false);
  }

  async function startRecording() {
    setTranscript(""); setAnalysis(null); setAudioData(null); setSeconds(0); setSpeechMessage("Listening… recite the displayed Ayah clearly at a natural pace.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream; chunksRef.current = [];
      const recorder = new MediaRecorder(stream); recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        setProcessing(true);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = () => { setAudioData(typeof reader.result === "string" ? reader.result : null); setProcessing(false); };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((track) => track.stop());
      };
      recorder.start(); setRecording(true);
      const speechWindow = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
      const Constructor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
      if (Constructor) {
        const recognition = new Constructor(); recognitionRef.current = recognition;
        recognition.lang = "ar-SA"; recognition.continuous = true; recognition.interimResults = true;
        recognition.onresult = (event) => {
          let text = "";
          for (let index = 0; index < event.results.length; index++) text += `${event.results[index][0]?.transcript ?? ""} `;
          setTranscript(text.trim());
        };
        recognition.onerror = () => setSpeechMessage("Speech recognition was unavailable for this take. Your audio is safe; type or correct the transcript below.");
        recognition.start();
      } else setSpeechMessage("This browser has no Arabic speech recognition. Record audio, then enter the heard words for local word analysis.");
    } catch {
      setRecording(false); setSpeechMessage("Microphone access was not granted. You can still use audio playback, repetition and typed transcript analysis.");
    }
  }
  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    try { recognitionRef.current?.stop(); } catch { /* recognition may already have ended */ }
    setRecording(false); setSpeechMessage("Take saved locally. Correct the transcript if needed, review the analysis, then save it to the student profile.");
  }
  function runAnalysis() { if (!transcript.trim()) { toast(t("Add a transcript first"), "Speech recognition or a typed teacher transcript is needed for word comparison.", "error"); return; } setAnalysis(analyzeRecitation(ayah.arabic, transcript)); }
  async function saveRecording() {
    if (!transcript.trim()) { toast(t("Transcript required"), "Add the recognised or teacher-heard words before saving.", "error"); return; }
    setSaving(true);
    try {
      const response = await authFetch("/api/recordings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentId: activeStudent.id, surahNumber, ayah: selectedAyah, transcript, audioData, duration: seconds }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Save failed");
      setData((current) => ({
        ...current,
        recordings: [result.row as Recording, ...current.recordings],
        memorizations: result.memory ? current.memorizations.map((item) => item.id === result.memory.id ? result.memory : item) : current.memorizations,
        revisions: result.revision ? (current.revisions.some((item) => item.id === result.revision.id) ? current.revisions.map((item) => item.id === result.revision.id ? result.revision : item) : [result.revision, ...current.revisions]) : current.revisions,
      }));
      setAnalysis(result.analysis as RecitationAnalysis); toast(t("Recitation saved"), `${surah.name} ${selectedAyah} · ${result.analysis.accuracy}% word accuracy.${result.revision ? " Smart Morajaa has prioritised this passage." : " Audio and analysis are on the student profile."}`);
      setAudioData(null); setSeconds(0);
    } catch (error) { toast(t("Could not save recording"), error instanceof Error ? error.message : "Please try again.", "error"); }
    finally { setSaving(false); }
  }

  const testVerse = surah.ayahs.find((item) => item.number === testAyah) ?? surah.ayahs[0];
  const testWords = normalizeArabic(testVerse.arabic).split(" ").filter(Boolean);
  const splitAt = Math.max(1, Math.ceil(testWords.length / 2));
  const prompt = testWords.slice(0, splitAt).join(" ");
  const expectedContinuation = testWords.slice(splitAt).join(" ");
  function checkContinuation() { if (!testAnswer.trim()) return; setTestAnalysis(analyzeRecitation(expectedContinuation, testAnswer)); }
  function nextTest() { setTestAyah(testAyah >= surah.ayahs.length ? 1 : testAyah + 1); setTestAnswer(""); setTestAnalysis(null); }
  function practiseWeak(memorySurah: string, memoryAyah: number) {
    const target = surahs.find((item) => item.name === memorySurah);
    if (!target) { toast(t("Passage not in the offline reader"), "The teacher can still assess it using a typed transcript.", "info"); return; }
    changeSurah(target.number); window.setTimeout(() => { changeAyah(Math.min(memoryAyah, target.ayahs.length)); setTestAyah(Math.min(memoryAyah, target.ayahs.length)); setTab("test"); }, 0);
  }

  return <div className="space-y-6">
    <audio ref={audioRef} onEnded={audioEnded} onPause={() => setPlaying(false)} className="hidden" />
    <div className="relative overflow-hidden rounded-[22px] bg-[#f0eadb] p-5 sm:p-6">
      <div className="absolute end-0 top-0 font-display text-[160px] leading-none text-forest-950/[.035]">﴿</div>
      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center"><div className="flex-1"><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-[#92703b]"><BookOpen size={14}/>{t("Digital Mushaf & recitation lab")}</p><h2 className="mt-2 font-display text-[27px] tracking-[-.025em]">{t("Read with meaning. Practise with purpose.")}</h2><p className="mt-2 max-w-2xl text-[11px] leading-5 text-[#7c7566]">Offline text for {surahs.length} Surahs: Al-Fatihah and all of Juz 30, from An-Naba to An-Nas. Verse audio streams from Islamic Network’s Alafasy recitation; all word analysis runs locally and honestly labels its limits.</p></div><div className="flex items-center gap-3 rounded-2xl border border-[#d9cdb6] bg-white/45 p-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-forest-900 text-[#e5cd99]"><AudioLines size={18}/></span><div><p className="text-[11px] font-semibold">Practising as {activeStudent.name}</p><p className="mt-1 text-[9px] text-[#898173]">{recordings.length} saved recitation{recordings.length === 1 ? "" : "s"}</p></div></div></div>
    </div>
    <Tabs value={tab} onChange={setTab} items={[{ id: "studio", label: locale === "ar" ? "وضع التسميع (TajweedFormer)" : locale === "fr" ? "Studio & Récitation (TajweedFormer)" : "Recitation Mode (TajweedFormer)" },{ id: "read", label: t("Read & listen") },{ id: "assistant", label: t("Recitation checker") },{ id: "test", label: t("Continue the Ayah") },{ id: "history", label: t("My recordings"), count: recordings.length }]} />

    {tab === "studio" && (
      <RecitationStudio
        school="otrojah"
        role={user.role}
        lang={locale}
        studentId={activeStudent.id}
        studentName={activeStudent.name}
        studentPreferredReciter={activeStudent.preferredReciter}
        reciterLocked={activeStudent.reciterLocked}
        classDefaultReciter={classDefault}
        lastListenedSurah={activeStudent.lastListenedSurah}
        lastListenedAyah={activeStudent.lastListenedAyah}
        studentsLookup={data.students.map((s) => ({ id: s.id, name: s.name }))}
        revisionTargets={revisionTargets}
        onXpEarned={(xp) => {
          setData((cur) => ({
            ...cur,
            students: cur.students.map((s) => (s.id === activeStudent.id ? { ...s, points: s.points + xp } : s)),
          }));
        }}
        onReciterSaved={(id) => {
          setData((cur) => ({
            ...cur,
            students: cur.students.map((s) => (s.id === activeStudent.id ? { ...s, preferredReciter: id } : s)),
          }));
        }}
      />
    )}

    {tab === "read" && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="grid gap-6 xl:grid-cols-[1fr_310px]">
      <section className="card overflow-hidden"><div className="flex flex-col gap-3 border-b border-[#e5e8df] p-4 sm:flex-row sm:items-center"><select className="input max-w-xs" value={surahNumber} onChange={(event) => changeSurah(Number(event.target.value))}>{surahs.map((item) => <option key={item.number} value={item.number}>{item.number}. {item.name} — {item.meaning}</option>)}</select><div className="flex flex-1 items-center gap-2 sm:justify-end"><Button size="sm" variant="ghost" onClick={() => setShowTranslation(!showTranslation)}>{showTranslation ? <EyeOff size={13}/> : <Eye size={13}/>}Translation</Button><label className="hidden items-center gap-2 text-[10px] text-[#879189] sm:flex">{t("Text size")}<input type="range" min={24} max={46} value={fontSize} onChange={(event) => setFontSize(Number(event.target.value))} className="w-20 accent-[#276249]"/></label></div></div>
        <div className="bg-[#fffefb] px-5 py-7 text-center sm:px-8"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#9b814e]">{surah.revelation} · {surah.ayahs.length} Ayahs · Page {surah.page}</p><h3 className="arabic mt-3 text-[38px] text-forest-950">{surah.arabicName}</h3><p className="mt-2 font-display text-xl">{surah.name} <span className="text-[#9a9282]">· {surah.meaning}</span></p><p className="mx-auto mt-3 max-w-xl text-[11px] leading-5 text-[#8a867c]">{surah.description}</p></div>
        <div className="divide-y divide-[#eee9de]">{surah.ayahs.map((verse) => <article key={verse.number} className={cn("group px-5 py-6 transition sm:px-8", selectedAyah === verse.number && "bg-[#f8f5ec]")}><div className="mb-4 flex items-center justify-between"><button onClick={() => changeAyah(verse.number)} className={cn("grid h-8 w-8 place-items-center rounded-full border text-[11px] font-semibold", selectedAyah === verse.number ? "border-forest-700 bg-forest-900 text-white" : "border-[#d8d4c9] text-[#8c8678]")}>{verse.number}</button><div className="flex items-center gap-1"><Button size="sm" variant="ghost" onClick={() => { changeAyah(verse.number); playAyah(verse.number); }}><Play size={13}/>{t("Listen")}</Button><Button size="sm" variant="ghost" onClick={() => { changeAyah(verse.number); setTab("assistant"); }}><Mic size={13}/>{t("Recite")}</Button></div></div><button onClick={() => changeAyah(verse.number)} className="block w-full text-end"><p className="arabic leading-[2.15] text-[#213d32]" style={{ fontSize }}>{hideForRepetition && selectedAyah === verse.number ? "••••••••  ••••••••  ••••••••" : verse.arabic}</p></button>{showTranslation && <p className="mt-4 max-w-3xl text-[12px] leading-6 text-[#7a7c72]">{verse.translation}</p>}</article>)}</div>
      </section>
      <aside className="space-y-5"><section className="card p-5"><SectionHeading eyebrow={t("quran.reciter")} title={reciter.nameEn}/>
        <p className="text-[11px] text-[#7c877f]">{activeStudent.reciterLocked ? t("quran.lockedHint") : activeStudent.preferredReciter ? t("quran.savedHint", { name: reciter.nameEn }) : `${t(activeStudent.classId ? "quran.classDefault" : "quran.schoolDefault")} · ${reciter.nameEn}`}</p>
        <div className="mt-3 space-y-2">{RECITERS.map((option) => { const active = option.id === reciterId; return <div key={option.id} className={cn("flex items-center gap-2 rounded-xl border p-2", active ? "border-forest-700 bg-[#f0f7f1]" : "border-[#e2e6de] bg-white")}>
          <button type="button" onClick={() => void preview(option.id)} aria-label={`${t("quran.preview")}: ${option.nameEn}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#e7f0e4] text-forest-800 hover:bg-[#d8e7d5]">{previewing === option.id ? <RefreshCcw size={14} className="animate-spin" /> : <Volume2 size={14} />}</button>
          <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold text-forest-950">{option.nameEn}</span><span className="block text-[9px] text-[#879189]">{option.nameAr} · {option.styleEn} · {option.bitrate} kbps</span></span>
          <button type="button" disabled={active || savingReciter || activeStudent.reciterLocked} onClick={() => void chooseReciter(option.id)} className={cn("rounded-lg px-2 py-1 text-[10px] font-bold", active ? "bg-forest-900 text-white" : "bg-[#f1f4ef] text-forest-800 hover:bg-[#e3eade]")}>{active ? "✓" : t("quran.choose")}</button>
        </div>; })}</div>
        {activeStudent.reciterLocked && <p className="mt-2 rounded-lg bg-[#f8efd9] px-2.5 py-2 text-[10px] font-semibold text-[#8a6420]">{t("quran.locked")}</p>}
        {isStaff && <div className="mt-4 border-t border-[#e8ebe4] pt-3"><p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#9a7b43]">{t("quran.staffAssign")}</p>
          <div className="flex flex-wrap gap-1.5"><button type="button" disabled={savingReciter} onClick={() => void assignReciter({ classId: activeStudent.classId })} className="rounded-lg bg-[#f1f4ef] px-2.5 py-1.5 text-[10px] font-semibold text-forest-800 hover:bg-[#e3eade]">{t("quran.setForClass")}</button>
          <button type="button" disabled={savingReciter} onClick={() => void assignReciter({ studentId: activeStudent.id, lock: true })} className="rounded-lg bg-[#f1f4ef] px-2.5 py-1.5 text-[10px] font-semibold text-forest-800 hover:bg-[#e3eade]">{t("quran.setForStudent")}</button>
          <button type="button" disabled={savingReciter} onClick={() => void assignReciter({ release: true })} className="rounded-lg bg-[#fbeee6] px-2.5 py-1.5 text-[10px] font-semibold text-[#a4583c] hover:bg-[#f6e2d6]">{t("quran.release")}</button></div></div>}
      </section>
      {activeStudent.lastListenedSurah && <section className="card p-4"><p className="text-[11px] text-[#66776d]">{t("quran.resumeAt", { surah: getSurah(activeStudent.lastListenedSurah).name, ayah: activeStudent.lastListenedAyah ?? 1 })}</p><button type="button" onClick={() => { changeSurah(activeStudent.lastListenedSurah!); changeAyah(activeStudent.lastListenedAyah ?? 1); window.setTimeout(() => playAyah(activeStudent.lastListenedAyah ?? 1, 1), 250); }} className="mt-2 w-full rounded-xl bg-forest-900 py-2 text-[11px] font-bold text-white">{t("quran.resume")}</button></section>}
      <section className="card sticky top-24 p-5"><SectionHeading eyebrow={t("Verse player")} title={`Ayah ${selectedAyah}`}/><div className="rounded-2xl bg-forest-950 p-5 text-center text-white"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#e1c78e]/10 text-[#e1c78e]"><Volume2 size={20}/></span><p className="mt-3 font-display text-lg">{surah.name}</p><p className="mt-1 text-[10px] text-white/45">{t("Mishary Rashid Alafasy · 128 kbps")}</p><div className="mt-5 flex items-center justify-center gap-3"><Button size="icon" variant="ghost" className="text-white/60 hover:bg-white/10 hover:text-white" disabled={selectedAyah <= 1} onClick={() => { const next = selectedAyah - 1; changeAyah(next); playAyah(next); }}><ChevronLeft size={18}/></Button><button onClick={() => playing ? stopAudio() : playAyah(selectedAyah)} className="grid h-12 w-12 place-items-center rounded-full bg-[#e1c78e] text-forest-950 transition hover:scale-105">{playing ? <Pause size={19}/> : <Play size={19} className="ms-0.5"/>}</button><Button size="icon" variant="ghost" className="text-white/60 hover:bg-white/10 hover:text-white" disabled={selectedAyah >= surah.ayahs.length} onClick={() => { const next = selectedAyah + 1; changeAyah(next); playAyah(next); }}><ChevronRight size={18}/></Button></div>{audioError && <p className="mt-4 text-[9px] leading-4 text-red-200">{audioError}</p>}</div><div className="mt-5 space-y-2"><label className="label">{t("quran.repeatAyah")}</label><div className="grid grid-cols-4 gap-1.5">{[1,3,5,10].map((count) => <button key={count} onClick={() => { setRepeatCount(count); setPlayMode("single"); queueRef.current = []; }} className={cn("rounded-lg border py-2 text-[11px] font-semibold", repeatCount === count ? "border-forest-700 bg-[#e9f1e6] text-forest-800" : "border-[#e2e6de] text-[#879189]")}>{count}×</button>)}</div></div><div className="mt-4 grid gap-1.5"><button type="button" onClick={() => (isPlayingQueue ? stopAudio() : playWholeSurah())} className="rounded-lg bg-forest-900 py-2 text-[10px] font-bold text-white">{isPlayingQueue ? t("quran.stop") : t("quran.playSurah")}</button>
        <div className="flex items-center gap-1.5"><input type="number" min={1} max={surah.ayahs.length} value={rangeTo} onChange={(event) => setRangeTo(Number(event.target.value))} aria-label={t("quran.rangeTo")} className="h-8 w-14 rounded-lg border border-[#dfe5dc] px-2 text-center text-[11px]" /><button type="button" onClick={() => (isPlayingQueue ? stopAudio() : playRange())} className="flex-1 rounded-lg bg-[#eef3ec] py-2 text-[10px] font-bold text-forest-800">{t("quran.playRange")}</button></div>
        <label className="flex items-center justify-between text-[10px] font-semibold text-[#66776d]"><span>{t("quran.speed")}</span><select value={speed} onChange={(event) => { const next = Number(event.target.value); setSpeed(next); if (audioRef.current) audioRef.current.playbackRate = next; }} className="rounded-lg border border-[#dfe5dc] bg-white px-1.5 py-1 text-[10px]">{[0.5, 0.75, 1, 1.25, 1.5].map((rate) => <option key={rate} value={rate}>{rate}×</option>)}</select></label></div>
        <label className="mt-3 flex cursor-pointer items-center justify-between text-[11px]"><span>{t("Continue to next Ayah")}</span><input type="checkbox" checked={autoAdvance} onChange={(event) => setAutoAdvance(event.target.checked)} className="h-4 w-4 accent-[#276249]"/></label><div className="mt-6 border-t border-[#e8ebe4] pt-5"><div className="mb-3 flex items-center justify-between"><p className="text-[11px] font-semibold">{t("Interactive repetition")}</p><Badge tone="gold">{repetitions}/5</Badge></div><Progress value={repetitions / 5 * 100}/><p className="mt-3 text-[10px] leading-5 text-[#849087]">{t("Listen, repeat aloud, then log each repetition. Hide the words after two confident attempts.")}</p><div className="mt-3 flex gap-2"><Button size="sm" variant="secondary" onClick={() => { playAyah(selectedAyah, 1); setRepetitions((value) => Math.min(5, value + 1)); }}><Ear size={13}/>{t("I repeated")}</Button><Button size="sm" variant="ghost" onClick={() => setHideForRepetition(!hideForRepetition)}>{hideForRepetition ? <Eye size={13}/> : <EyeOff size={13}/>}Words</Button></div>{repetitions >= 5 && <p className="mt-3 flex items-center gap-2 text-[10px] font-semibold text-forest-700"><Check size={13}/>{t("Five repetitions complete")}</p>}</div></section></aside>
    </motion.div>}

    {tab === "assistant" && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="grid gap-6 xl:grid-cols-[1.25fr_.75fr]">
      <section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("AI-assisted, honestly labelled")} title={t("Listen & check recitation")} description="Real microphone capture and browser speech recognition feed a local word-alignment engine. It detects textual omissions, repeats and substitutions; it does not pretend to measure acoustic makhraj."/>
        <div className="grid gap-3 sm:grid-cols-[1fr_100px]"><select className="input" value={surahNumber} onChange={(event) => changeSurah(Number(event.target.value))}>{surahs.map((item) => <option key={item.number} value={item.number}>{item.name}</option>)}</select><select className="input" value={selectedAyah} onChange={(event) => changeAyah(Number(event.target.value))}>{surah.ayahs.map((item) => <option key={item.number} value={item.number}>Ayah {item.number}</option>)}</select></div>
        <div className="relative mt-5 overflow-hidden rounded-2xl border border-[#e3ddcf] bg-[#faf6eb] p-5 text-center"><Badge tone="gold">{surah.name} · Ayah {ayah.number}</Badge><p className="arabic mt-4 text-[29px] leading-[2] text-forest-950">{ayah.arabic}</p><p className="mt-3 text-[10px] leading-5 text-[#8a8375]">{ayah.translation}</p></div>
        <div className="mt-6 flex flex-col items-center"><button disabled={processing} onClick={recording ? stopRecording : startRecording} className={cn("relative grid h-20 w-20 place-items-center rounded-full text-white shadow-lg transition-all", recording ? "bg-red-700 shadow-red-200" : "bg-forest-900 shadow-forest-200 hover:scale-105")}>{recording && <motion.span className="absolute inset-0 rounded-full border-2 border-red-500" animate={{ scale: [1,1.35], opacity: [1,0] }} transition={{ repeat: Infinity, duration: 1.4 }}/>} {processing ? <RefreshCcw className="animate-spin" size={23}/>: recording ?<Square size={21} fill="currentColor"/> : <Mic size={25}/>}</button><p className="mt-3 text-xs font-semibold">{processing ? "Processing audio…" : recording ? `Recording ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,"0")} · tap to stop` : audioData ? "Take ready for review" : "Tap to begin recitation"}</p><p className="mt-2 max-w-md text-center text-[10px] leading-5 text-[#879189]">{speechMessage}</p><div className="mt-2 flex gap-2"><Badge tone={speechAvailable ? "green" : "gold"}>{speechAvailable ? "Speech recognition available" : "Typed transcript fallback"}</Badge>{audioData && <Badge tone="blue"><FileAudio size={10}/>{t("Audio captured")}</Badge>}</div></div>
        <div className="mt-6"><label className="label">{t("Recognised / teacher transcript")}<span className="font-normal text-[#929b93]">{t("(editable Arabic)")}</span></label><textarea dir="rtl" className="input arabic min-h-24 text-xl leading-9" placeholder="الكلمات المسموعة تظهر هنا…" value={transcript} onChange={(event) => { setTranscript(event.target.value); setAnalysis(null); }}/></div>
        <div className="mt-3 flex flex-wrap justify-end gap-2"><Button variant="secondary" onClick={runAnalysis}><WandSparkles size={14}/>{t("Analyse words")}</Button><Button onClick={saveRecording} loading={saving} disabled={processing}><Save size={14}/>{t("Save to profile")}</Button></div>
        <AnimatePresence>{analysis && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden"><AnalysisPanel analysis={analysis} surahName={surah.name} ayah={selectedAyah}/></motion.div>}</AnimatePresence>
      </section>
      <aside className="space-y-5"><section className="card p-5"><SectionHeading eyebrow={t("Personalised practice")} title={t("Generated from weak passages")}/>{weakMemories.length ? <div className="space-y-3">{weakMemories.slice(0,4).map((memory,index) => <button key={memory.id} onClick={() => practiseWeak(memory.surahName, memory.fromAyah)} className="w-full rounded-xl border border-[#e3e7df] p-3 text-start transition hover:border-[#b9caba]"><div className="flex items-center justify-between"><Badge tone={index === 0 ? "red" : "neutral"}>{["Continue the Ayah","Repair omissions","Confident repetition","Fluency chain"][index]}</Badge><span className="text-[10px] font-semibold">{memory.mastery}%</span></div><p className="mt-2 text-xs font-semibold">{memory.surahName} {memory.fromAyah}–{memory.toAyah}</p><p className="mt-1 text-[9px] leading-4 text-[#8a948c]">{memory.lapses} previous lapses · difficulty {memory.difficulty}/5</p></button>)}</div> : <EmptyState icon={Brain} title={t("No personal exercises yet")} description={t("Log Hifz and revision results to generate targeted practice.")}/>}</section><section className="rounded-[20px] border border-[#e4d8bd] bg-[#faf4e6] p-5"><div className="flex gap-3"><Lightbulb size={17} className="mt-0.5 shrink-0 text-[#a37b35]"/><div><p className="text-xs font-semibold">{t("A teacher remains essential")}</p><p className="mt-2 text-[10px] leading-5 text-[#80745d]">{t("Use this studio for deliberate practice and textual feedback. Precise pronunciation, madd timing and Tajweed rulings should be confirmed by a qualified teacher.")}</p></div></div></section></aside>
    </motion.div>}

    {tab === "test" && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-4xl"><section className="card overflow-hidden"><div className="bg-forest-950 p-6 text-white sm:p-8"><div className="flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#dec790]">{t("Active recall exercise")}</p><h2 className="mt-2 font-display text-[28px]">{t("Continue the Ayah")}</h2></div><Brain size={30} className="text-[#dec790]/60"/></div><p className="mt-3 max-w-xl text-[11px] leading-5 text-white/50">{t("Read the beginning, close your eyes if helpful, then type or dictate the continuation. Normalised Arabic spelling is compared word by word.")}</p></div><div className="p-5 sm:p-8"><div className="mb-5 flex flex-wrap items-center gap-3"><select className="input max-w-xs" value={surahNumber} onChange={(event) => { changeSurah(Number(event.target.value)); setTestAyah(1); }}>{surahs.map((item) => <option key={item.number} value={item.number}>{item.name}</option>)}</select><Badge tone="green">Ayah {testVerse.number} of {surah.ayahs.length}</Badge></div><div className="rounded-2xl border border-[#e5dfd0] bg-[#fcf8ee] p-6 text-center"><p className="text-[10px] font-semibold uppercase tracking-wider text-[#9c8a67]">{t("Begin here")}</p><p dir="rtl" className="arabic mt-4 text-[30px] leading-[2] text-forest-950">{prompt} <span className="text-[#c6b998]">…</span></p></div><div className="mt-5"><label className="label">{t("Your continuation")}</label><textarea dir="rtl" className="input arabic min-h-28 text-2xl leading-[2]" value={testAnswer} onChange={(event) => { setTestAnswer(event.target.value); setTestAnalysis(null); }} placeholder="أكمل الآية من هنا…"/></div><div className="mt-4 flex flex-wrap justify-between gap-2"><Button variant="ghost" onClick={() => { setTestAnswer(expectedContinuation); }}>Need a hint? Reveal answer</Button><div className="flex gap-2"><Button variant="secondary" onClick={nextTest}>{t("Next Ayah")}<ChevronRight size={14}/></Button><Button onClick={checkContinuation} disabled={!testAnswer.trim()}><Check size={14}/>{t("Check continuation")}</Button></div></div>{testAnalysis && <div className="mt-5"><AnalysisPanel analysis={testAnalysis} surahName={surah.name} ayah={testVerse.number}/></div>}</div></section></motion.div>}

    {tab === "history" && <RecordingHistory recordings={recordings} onRecord={() => setTab("assistant")} />}
    {/* Legacy history markup disabled during component extraction.
    {false && <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Recitation portfolio")} title={t("Previous recordings & analyses")} description={t("Audio, transcripts and teacher feedback remain attached to the learner’s journey.")}/>{recordings.length ? <div className="grid gap-4 lg:grid-cols-2">{recordings.map((item) => { const itemAnalysis = item.analysis as RecitationAnalysis | null; return (<article key={item.id} className="rounded-2xl border border-[#e2e7de] p-4"><div className="flex items-start justify-between"><div><p className="text-sm font-semibold">{item.surahName} · Ayah {item.ayah}</p><p className="mt-1 text-[10px] text-[#89938b]">{formatDate(item.createdAt)} · {item.duration || "—"} sec</p></div>{itemAnalysis && <span className={cn("font-display text-2xl", itemAnalysis.accuracy >= 85 ? "text-forest-700" : "text-[#a86d37]")}>{itemAnalysis.accuracy}%</span>}</div>
{item.audioData ? <audio controls preload="none" src={item.audioData} className="mt-4 h-9 w-full"/> : <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#f2f4ef] px-3 py-2 text-[10px] text-[#879189]><FileAudio size={13}/>{t("Seeded transcript · no audio attachment")}</div>}
<div className="arabic mt-4 rounded-xl bg-[#faf7ee] p-3 text-end text-lg leading-8">{item.transcript}</div>
{itemAnalysis && <p className="mt-3 text-[10px] leading-5 text-[#7d887f]">{itemAnalysis.correctWords} of {itemAnalysis.totalWords} words correct · {itemAnalysis.issues.length} issues marked</p>}
{item.teacherFeedback ? <div className="mt-3 rounded-xl bg-[#eaf2e6] p-3 text-[10px] leading-5 text-[#5d725f]">Teacher feedback: {item.teacherFeedback}</div> : null}</article>);})}</div> : <EmptyState icon={Mic} title={t("No recordings yet")} description={t("Record an Ayah in the recitation checker. The audio and word analysis will be saved here for reflection and teacher feedback.")} action={<Button onClick={() => setTab("assistant")}><Mic size={14}/>{t("Record first Ayah")}</Button>}/>}</motion.section>}
    */}

    {hideForRepetition && tab === "read" && <div className="fixed inset-x-4 bottom-5 z-40 mx-auto max-w-xl rounded-2xl bg-forest-950 p-4 text-center text-white shadow-2xl"><p className="text-xs font-semibold">Recite Ayah {selectedAyah} from memory</p><p className="mt-1 text-[10px] text-white/50">{t("The verse is hidden during active recall.")}</p><Button size="sm" variant="gold" className="mt-3" onClick={() => setHideForRepetition(false)}><Eye size={13}/>{t("Reveal words")}</Button></div>}
  </div>;
}

function AnalysisPanel({ analysis, surahName, ayah }: { analysis: RecitationAnalysis; surahName: string; ayah: number }) {
  const { t } = useI18n();
  return <div className="mt-6 rounded-2xl border border-[#dfe5dc] bg-[#fbfcf9] p-4 sm:p-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center"><div className={cn("grid h-16 w-16 shrink-0 place-items-center rounded-full border-4", analysis.accuracy >= 85 ? "border-[#bcd7c0] bg-[#e8f2e6] text-forest-700" : "border-[#ead2a9] bg-[#faf0db] text-[#9b6e27]")}><span className="font-display text-xl">{analysis.accuracy}%</span></div><div><p className="text-sm font-semibold">Word match · {surahName}, Ayah {ayah}</p><p className="mt-1 text-[10px] text-[#879189]">{analysis.correctWords} of {analysis.totalWords} expected words aligned · {analysis.issues.length} issues</p><p className="mt-1 text-[9px] text-[#9ba39b]">{analysis.engine}</p></div></div>{analysis.issues.length > 0 && <div className="mt-5"><p className="label">{t("Exact words to revisit")}</p><div className="space-y-2">{analysis.issues.map((issue,index) => <div key={`${issue.position}-${index}`} dir="rtl" className="flex items-center gap-3 rounded-xl bg-white p-3 text-end"><StatusBadge status={issue.type}/><span className="arabic flex-1 text-lg">{issue.type === "incorrect" ? <><span className="text-red-700 line-through">{issue.received}</span><span className="mx-2 text-[#a0a79f]">←</span><span className="text-forest-700">{issue.expected}</span></>: issue.type === "missing" ?<span className="text-red-700">{issue.expected} (مفقودة)</span> : <span className="text-[#a66d31]">{issue.received}</span>}</span><span className="text-[9px] text-[#9ba39b]">position {issue.position}</span></div>)}</div></div>}<div className="mt-5 grid gap-4 md:grid-cols-2"><div><p className="label">{t("What to practise")}</p><ul className="space-y-2">{analysis.feedback.map((item,index) => <li key={index} className="flex gap-2 text-[10px] leading-5 text-[#6f7d73]"><Check size={12} className="mt-1 shrink-0 text-forest-700"/>{item}</li>)}</ul></div><div><p className="label">{t("Pronunciation & Tajweed prompts")}</p><ul className="space-y-2">{analysis.tajweedNotes.map((item,index) => <li key={index} className="flex gap-2 text-[10px] leading-5 text-[#6f7d73]"><AlertCircle size={12} className="mt-1 shrink-0 text-[#ae813a]"/>{item}</li>)}</ul></div></div></div>;
}
