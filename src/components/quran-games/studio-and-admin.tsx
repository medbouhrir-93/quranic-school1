"use client";

import { useMemo, useRef, useState } from "react";
import {
  Archive, Award, BarChart3, Bell, BookOpen, Check, Copy, Download, FileText, Globe, Image as ImageIcon, Layers, Mic, Pencil, Play, Plus, Printer, RefreshCcw,
  Save, ShieldCheck, Sliders, Sparkles, Square, Trash2, Users, Volume2,
} from "lucide-react";
import { useSchool } from "@/components/school-context";
import { Modal, Progress } from "@/components/ui";
import { cn, downloadCsv, formatDate } from "@/lib/utils";
import { QG_CATEGORIES, QG_GAMES, getGameDef } from "@/lib/qg-curriculum";
import { surahs } from "@/lib/quran";
import type { QgAssignment, QgCustomGame, QgQuestion, QgSettings, QgStudioQ, QgTopic, Student } from "@/lib/types";
import { GeometricPattern, useQg } from "./art";
import type { LaunchGameConfig } from "./game-engine";

// ═══════════════════════════════════════════════════════════════════════════
// 1. AI GAME STUDIO (Templates + Manual Builder + Natural-Language AI)
// ═══════════════════════════════════════════════════════════════════════════

type StudioDraft = {
  id?: number;
  title: string;
  description: string;
  templateId: string;
  category: string;
  topicSlugs: string[];
  ageGroup: string;
  durationMin: number;
  rewardXp: number;
  difficulty: number;
  maxParticipants: number;
  teamMode: boolean;
  language: "en" | "fr" | "ar";
  instructions: string;
  scoringRules: string;
  aiPrompt: string;
  source: "template" | "manual" | "ai";
  isTemplate: boolean;
  questions: QgStudioQ[];
};

const EXAMPLE_PROMPT =
  "Create a 15-minute classroom competition for students aged 9-12 about Madd, Ghunnah, and Qalqalah. Include 10 questions, three difficulty levels, Quranic examples, and explanations for incorrect answers. Use a team competition format.";

function emptyQuestion(topicSlug = "noon-sakinah"): QgStudioQ {
  return {
    id: `q-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    topicSlug,
    difficulty: 1,
    prompt: "",
    quranicText: "",
    surahRef: "",
    globalAyah: null,
    options: ["", "", "", ""],
    correctIndex: 0,
    explanation: "",
  };
}

export function StudioTab({ onPreview }: { onPreview: (cfg: LaunchGameConfig) => void }) {
  const { data, setData, toast } = useSchool();
  const { t, lang, admin, topicName, gameTitle, api } = useQg();
  const [mode, setMode] = useState<"ai" | "template" | "manual">("ai");
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [aiNotice, setAiNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [recordingQIdx, setRecordingQIdx] = useState<number | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);

  async function toggleQuestionAudio(qIdx: number) {
    if (recordingQIdx === qIdx && mediaRecRef.current) {
      mediaRecRef.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setRecordingQIdx(null);
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = () => {
          const url = typeof reader.result === "string" ? reader.result : null;
          if (url && url.length < 1_500_000) {
            setDraft((cur) => ({ ...cur, questions: cur.questions.map((x, i) => (i === qIdx ? { ...x, audioData: url } : x)) }));
            toast("Audio attached!", "Teacher voice recording saved on this question.");
          } else {
            toast("Recording too large", "Please keep clips under 15 seconds.", "error");
          }
        };
        reader.readAsDataURL(blob);
      };
      mr.start();
      mediaRecRef.current = mr;
      setRecordingQIdx(qIdx);
      window.setTimeout(() => { if (mr.state === "recording") mr.stop(); }, 12000);
    } catch {
      toast("Microphone unavailable", "Allow microphone access to record teacher audio.", "error");
    }
  }

  function handleQuestionImage(qIdx: number, file: File | undefined) {
    if (!file) return;
    if (file.size > 500_000) {
      toast("Image too large", "Please pick an image under 500 KB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const url = typeof reader.result === "string" ? reader.result : null;
      if (url) {
        setDraft((cur) => ({ ...cur, questions: cur.questions.map((x, i) => (i === qIdx ? { ...x, imageUrl: url } : x)) }));
        toast("Visual attached!", "Image added to question.");
      }
    };
    reader.readAsDataURL(file);
  }

  const [draft, setDraft] = useState<StudioDraft>({
    title: "",
    description: "",
    templateId: "quick-fire",
    category: "tajweed",
    topicSlugs: ["noon-sakinah", "madd"],
    ageGroup: "9-12",
    durationMin: 10,
    rewardXp: 60,
    difficulty: 2,
    maxParticipants: 30,
    teamMode: false,
    language: lang,
    instructions: "Listen to the verified Quranic example and select the accurate Tajweed rule.",
    scoringRules: "10 pts per accurate answer + 20 XP bonus at 80%+ accuracy.",
    aiPrompt: "",
    source: "manual",
    isTemplate: false,
    questions: [emptyQuestion()],
  });

  async function runAiGenerate() {
    if (prompt.trim().length < 4) return;
    setGenerating(true);
    setAiNotice("");
    const { ok, data: res } = await api({ action: "ai-generate", prompt, language: draft.language });
    setGenerating(false);
    if (!ok || !res.draft) return;
    const d = res.draft as Omit<StudioDraft, "aiPrompt" | "source" | "isTemplate" | "maxParticipants">;
    setDraft({
      ...d,
      maxParticipants: d.teamMode ? 30 : 20,
      aiPrompt: prompt,
      source: "ai",
      isTemplate: false,
    });
    setAiNotice(String(res.aiNote ?? "Generated from verified Quran & Tajweed sources."));
    toast("Game generated!", "Review and edit questions below, then submit for approval.");
  }

  async function regenerateQuestion(index: number) {
    const { ok, data: res } = await api({
      action: "ai-regen-question",
      topicSlugs: draft.topicSlugs,
      difficulty: draft.difficulty,
      language: draft.language,
      excludePrompts: draft.questions.map((q) => q.prompt),
    });
    if (!ok || !res.question) return;
    setDraft((cur) => ({
      ...cur,
      questions: cur.questions.map((q, i) => (i === index ? (res.question as QgStudioQ) : q)),
    }));
    toast("Question regenerated", "Replaced with a verified question from the curriculum bank.");
  }

  async function translateGame(targetLang: "en" | "fr" | "ar") {
    const { ok, data: res } = await api({
      action: "ai-translate",
      language: targetLang,
      prompt: draft.aiPrompt || draft.title,
      topicSlugs: draft.topicSlugs,
      templateId: draft.templateId,
      difficulty: draft.difficulty,
      questionCount: draft.questions.length || 8,
      ageGroup: draft.ageGroup,
    });
    if (!ok || !res.draft) return;
    const d = res.draft as StudioDraft;
    setDraft((cur) => ({ ...cur, ...d, id: cur.id, source: cur.source, language: targetLang }));
    toast("Game translated", `Localized to ${targetLang.toUpperCase()} using approved curriculum entries.`);
  }

  function loadTemplate(gameKey: string, existing?: QgCustomGame) {
    if (existing) {
      setDraft({
        id: existing.id, title: existing.title, description: existing.description,
        templateId: existing.templateId, category: existing.category, topicSlugs: existing.topicSlugs,
        ageGroup: existing.ageGroup, durationMin: existing.durationMin, rewardXp: existing.rewardXp,
        difficulty: existing.difficulty, maxParticipants: existing.maxParticipants, teamMode: existing.teamMode,
        language: (existing.language as "en" | "fr" | "ar") || "en", instructions: existing.instructions,
        scoringRules: existing.scoringRules, aiPrompt: existing.aiPrompt ?? "",
        source: existing.source as "template" | "manual" | "ai", isTemplate: existing.isTemplate,
        questions: existing.questions.length ? existing.questions : [emptyQuestion()],
      });
      return;
    }
    const g = QG_GAMES.find((item) => item.key === gameKey) ?? QG_GAMES[0];
    const bankSample = data.qgQuestions.filter((q) => q.verified).slice(0, 6).map((q) => ({
      id: `tpl-${q.id}`, topicSlug: q.topicSlug, difficulty: q.difficulty,
      prompt: lang === "ar" ? q.promptAr : lang === "fr" ? q.promptFr : q.promptEn,
      quranicText: q.quranicText ?? undefined, surahRef: q.surahRef ?? undefined, globalAyah: q.globalAyah ?? null,
      options: q.options.map((o) => (lang === "ar" ? o.ar : lang === "fr" ? o.fr : o.en)),
      correctIndex: q.correctIndex,
      explanation: lang === "ar" ? q.explanationAr : lang === "fr" ? q.explanationFr : q.explanationEn,
    }));
    setDraft({
      title: `${gameTitle(g)} — Custom Edition`,
      description: lang === "ar" ? g.objectiveAr : lang === "fr" ? g.objectiveFr : g.objectiveEn,
      templateId: g.key, category: g.category, topicSlugs: [g.defaultTopic], ageGroup: "9-12",
      durationMin: g.durationMin, rewardXp: g.rewardXp, difficulty: g.difficulty,
      maxParticipants: 30, teamMode: g.category === "classroom", language: lang,
      instructions: "Read or listen to each verified Quranic example and choose the exact Tajweed ruling.",
      scoringRules: "10 pts per correct answer + mastery bonus at 80%+ accuracy.",
      aiPrompt: "", source: "template", isTemplate: true,
      questions: bankSample.length ? bankSample : [emptyQuestion(g.defaultTopic)],
    });
  }

  async function saveGame(status: "draft" | "pending" | "published") {
    setSaving(true);
    const { ok, data: res } = await api({ action: "game-save", ...draft, status });
    setSaving(false);
    if (!ok || !res.game) return;
    const saved = res.game as QgCustomGame;
    setData((cur) => ({
      ...cur,
      qgCustomGames: cur.qgCustomGames.some((g) => g.id === saved.id)
        ? cur.qgCustomGames.map((g) => (g.id === saved.id ? saved : g))
        : [saved, ...cur.qgCustomGames],
    }));
    setDraft((cur) => ({ ...cur, id: saved.id }));
    toast(
      saved.status === "published" ? "Game approved & published!" : saved.status === "pending" ? "Submitted for teacher/admin approval" : "Draft saved",
      saved.title,
    );
  }

  function attachVerseToQ(qIdx: number, surahNum: number, ayahNum: number) {
    const s = surahs.find((x) => x.number === surahNum);
    const a = s?.ayahs.find((x) => x.number === ayahNum);
    if (!s || !a) return;
    setDraft((cur) => ({
      ...cur,
      questions: cur.questions.map((q, i) => (i === qIdx ? { ...q, quranicText: a.arabic, surahRef: `${s.name} ${s.number}:${a.number}`, globalAyah: a.globalNumber } : q)),
    }));
  }

  return (
    <div className="space-y-6">
      {/* Studio Mode Switcher Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F4C3A] via-[#134e4a] to-[#1e3a8a] p-6 text-white shadow-xl">
        <GeometricPattern opacity={0.12} />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E2B54A]/20 px-3 py-1 text-xs font-bold text-[#fef3c7]"><Sparkles size={13} /> {t("studioTitle")}</span>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl">Create, Customize & Validate Quranic Games</h2>
            </div>
            <div className="flex flex-wrap gap-1.5 rounded-2xl bg-white/10 p-1">
              {(["ai", "template", "manual"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={cn("rounded-xl px-3.5 py-2 text-xs font-bold transition", mode === m ? "bg-[#E2B54A] text-[#0F4C3A]" : "text-white/80 hover:bg-white/10")}
                >
                  {m === "ai" ? t("studioModeAi") : m === "template" ? t("studioModeTemplate") : t("studioModeManual")}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-3 rounded-xl bg-white/10 px-3.5 py-2 text-[11px] text-[#fef3c7]">🛡️ {t("studioValidationNotice")}</p>

          {mode === "ai" && (
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#5eead4]">{t("studioPromptLabel")}</span>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={EXAMPLE_PROMPT}
                  className="min-h-24 w-full rounded-2xl border border-white/20 bg-white/10 p-3.5 text-sm text-white placeholder:text-white/45 focus:border-[#E2B54A] focus:outline-none"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  disabled={generating || prompt.trim().length < 4}
                  onClick={() => void runAiGenerate()}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#E2B54A] px-5 py-2.5 text-sm font-extrabold text-[#0F4C3A] shadow hover:bg-[#eab308] disabled:opacity-50"
                >
                  <Sparkles size={15} /> {generating ? "Generating..." : t("studioGenerateBtn")}
                </button>
                <button
                  type="button"
                  onClick={() => setPrompt(EXAMPLE_PROMPT)}
                  className="rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold hover:bg-white/25"
                >
                  Fill Example Prompt
                </button>
              </div>
              {aiNotice && <p className="text-xs text-[#5eead4]">ℹ️ {aiNotice}</p>}
            </div>
          )}

          {mode === "template" && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold text-[#5eead4]">Pick any of the 15 game templates or a saved teacher template to customize:</p>
              <div className="flex flex-wrap gap-2">
                {QG_GAMES.slice(0, 13).map((g) => (
                  <button
                    key={g.key}
                    onClick={() => loadTemplate(g.key)}
                    className="rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold hover:bg-[#E2B54A] hover:text-[#0F4C3A]"
                  >
                    {gameTitle(g)}
                  </button>
                ))}
                {data.qgCustomGames.filter((g) => g.isTemplate).map((cg) => (
                  <button
                    key={cg.id}
                    onClick={() => loadTemplate(cg.templateId, cg)}
                    className="rounded-xl border border-[#E2B54A]/60 bg-[#E2B54A]/20 px-3 py-2 text-xs font-bold text-[#fef3c7]"
                  >
                    ★ Template: {cg.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Editable Game Builder Workspace */}
      <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf1eb] pb-4">
          <h3 className="font-display text-2xl text-[#0F4C3A]">Game Configuration & Questions</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6f7c74]"><Globe size={13} /> {t("studioTranslate")}:</span>
            {(["en", "fr", "ar"] as const).map((l) => (
              <button
                key={l}
                onClick={() => void translateGame(l)}
                className={cn("rounded-lg px-2.5 py-1 text-xs font-bold uppercase", draft.language === l ? "bg-[#0F4C3A] text-white" : "bg-[#eef2ee] text-[#52665c]")}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="sm:col-span-2">
            <span className="label">Game Title</span>
            <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Madd & Qalqalah Mastery Cup" />
          </label>
          <label>
            <span className="label">Game Format / Template</span>
            <select className="input" value={draft.templateId} onChange={(e) => setDraft({ ...draft, templateId: e.target.value })}>
              {QG_GAMES.slice(0, 13).map((g) => <option key={g.key} value={g.key}>{gameTitle(g)}</option>)}
            </select>
          </label>
          <label>
            <span className="label">Category</span>
            <select className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
              {QG_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.en}</option>)}
            </select>
          </label>
          <label className="sm:col-span-2">
            <span className="label">Description & Educational Objective</span>
            <input className="input" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </label>
          <label>
            <span className="label">Age Group</span>
            <select className="input" value={draft.ageGroup} onChange={(e) => setDraft({ ...draft, ageGroup: e.target.value })}>
              <option value="6-8">6–8 years</option>
              <option value="9-12">9–12 years</option>
              <option value="13-15">13–15 years</option>
              <option value="16-18">16–18 years</option>
              <option value="6-18">All ages (6–18)</option>
            </select>
          </label>
          <label>
            <span className="label">Difficulty</span>
            <select className="input" value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: Number(e.target.value) })}>
              <option value={1}>Foundation (1)</option>
              <option value={2}>Intermediate (2)</option>
              <option value={3}>Mastery (3)</option>
            </select>
          </label>
          <label>
            <span className="label">Duration (min)</span>
            <input type="number" min={2} max={60} className="input" value={draft.durationMin} onChange={(e) => setDraft({ ...draft, durationMin: Number(e.target.value) })} />
          </label>
          <label>
            <span className="label">Reward XP</span>
            <input type="number" min={10} max={300} className="input" value={draft.rewardXp} onChange={(e) => setDraft({ ...draft, rewardXp: Number(e.target.value) })} />
          </label>
          <label>
            <span className="label">Max Participants</span>
            <input type="number" min={1} max={200} className="input" value={draft.maxParticipants} onChange={(e) => setDraft({ ...draft, maxParticipants: Number(e.target.value) })} />
          </label>
          <div className="flex flex-col justify-center gap-2 pt-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#0F4C3A]">
              <input type="checkbox" checked={draft.teamMode} onChange={(e) => setDraft({ ...draft, teamMode: e.target.checked })} className="h-4 w-4 accent-[#0F4C3A]" /> Team Competition Format
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#0F4C3A]">
              <input type="checkbox" checked={draft.isTemplate} onChange={(e) => setDraft({ ...draft, isTemplate: e.target.checked })} className="h-4 w-4 accent-[#0F4C3A]" /> Save as Reusable Template
            </label>
          </div>
        </div>

        {/* Editable Questions List */}
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="font-display text-lg text-[#0F4C3A]">Questions ({draft.questions.length})</h4>
            <button
              type="button"
              onClick={() => setDraft((cur) => ({ ...cur, questions: [...cur.questions, emptyQuestion(cur.topicSlugs[0])] }))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#e6f4ef] px-3.5 py-2 text-xs font-bold text-[#0F4C3A] hover:bg-[#d1ece3]"
            >
              <Plus size={14} /> {t("studioAddQ")}
            </button>
          </div>
          <div className="space-y-4">
            {draft.questions.map((q, qi) => (
              <div key={q.id} className="rounded-2xl border border-[#dfe6dd] bg-[#fafbf8] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F4C3A]">Q{qi + 1} · {topicName(q.topicSlug)}</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => void regenerateQuestion(qi)} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D9488] ring-1 ring-[#d6e7e3] hover:bg-[#f0fdfa]"><RefreshCcw size={12} /> {t("studioRegenQ")}</button>
                    {draft.questions.length > 1 && (
                      <button type="button" onClick={() => setDraft((cur) => ({ ...cur, questions: cur.questions.filter((_, i) => i !== qi) }))} className="rounded-lg p-1.5 text-[#b91c1c] hover:bg-[#fee2e2]"><Trash2 size={14} /></button>
                    )}
                  </div>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input
                    className="input sm:col-span-2"
                    placeholder="Question prompt..."
                    value={q.prompt}
                    onChange={(e) => setDraft((cur) => ({ ...cur, questions: cur.questions.map((x, i) => (i === qi ? { ...x, prompt: e.target.value } : x)) }))}
                  />
                  {/* Verified Quranic verse picker */}
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                    <span className="text-[11px] font-semibold text-[#7c877f]">Attach Verified Verse:</span>
                    <select
                      className="input max-w-[200px] py-1.5 text-xs"
                      defaultValue=""
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (num) attachVerseToQ(qi, num, 1);
                      }}
                    >
                      <option value="">Pick Surah (Juz 30 + Al-Fatihah)…</option>
                      {surahs.map((s) => <option key={s.number} value={s.number}>{s.number}. {s.name}</option>)}
                    </select>
                    {q.quranicText && <span dir="rtl" className="nr-ar rounded-lg bg-[#fcf9f0] px-3 py-1 text-lg text-[#0F4C3A]">{q.quranicText} <span dir="ltr" className="font-sans text-[10px] text-[#9a7b43]">({q.surahRef})</span></span>}
                  </div>
                  {/* Audio recording + Image attachment for manual / studio questions */}
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => void toggleQuestionAudio(qi)}
                      className={cn("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition", recordingQIdx === qi ? "nr-pulse bg-[#dc2626] text-white" : "bg-white text-[#0F4C3A] ring-1 ring-[#dfe5dc] hover:bg-[#f2f7f4]")}
                    >
                      {recordingQIdx === qi ? <><Square size={12} /> {t("stopAudio")}</> : <><Mic size={12} /> {t("recordAudio")}</>}
                    </button>
                    {q.audioData && (
                      <button type="button" onClick={() => void new Audio(q.audioData!).play()} className="inline-flex items-center gap-1 rounded-lg bg-[#fef3c7] px-2.5 py-1.5 text-[11px] font-bold text-[#92400e]"><Volume2 size={12} /> Play Clip</button>
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#2563EB] ring-1 ring-[#dbeafe] hover:bg-[#eff6ff]">
                      <ImageIcon size={12} /> {t("attachImage")}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleQuestionImage(qi, e.target.files?.[0])} />
                    </label>
                    {q.imageUrl && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#ecfdf3] px-2 py-1 text-[10px] font-bold text-[#166534]">
                        ✓ Image attached
                        <button type="button" onClick={() => setDraft((cur) => ({ ...cur, questions: cur.questions.map((x, i) => (i === qi ? { ...x, imageUrl: null } : x)) }))} className="text-[#991b1b]">✕</button>
                      </span>
                    )}
                  </div>
                  {q.options.map((opt, oi) => (
                    <div key={oi} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`correct-${q.id}`}
                        checked={q.correctIndex === oi}
                        onChange={() => setDraft((cur) => ({ ...cur, questions: cur.questions.map((x, i) => (i === qi ? { ...x, correctIndex: oi } : x)) }))}
                        className="h-4 w-4 accent-[#0F4C3A]"
                      />
                      <input
                        className="input py-1.5 text-xs"
                        placeholder={`Choice ${oi + 1}`}
                        value={opt}
                        onChange={(e) => setDraft((cur) => ({
                          ...cur,
                          questions: cur.questions.map((x, i) => (i === qi ? { ...x, options: x.options.map((o, j) => (j === oi ? e.target.value : o)) } : x)),
                        }))}
                      />
                    </div>
                  ))}
                  <input
                    className="input py-1.5 text-xs sm:col-span-2"
                    placeholder="Explanation for students (shown after answering)..."
                    value={q.explanation}
                    onChange={(e) => setDraft((cur) => ({ ...cur, questions: cur.questions.map((x, i) => (i === qi ? { ...x, explanation: e.target.value } : x)) }))}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Action Bar: Preview, Draft, Submit, Publish */}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#edf1eb] pt-5">
          <button
            type="button"
            disabled={!draft.questions.some((q) => q.prompt.trim())}
            onClick={() => onPreview({
              gameKey: draft.templateId,
              customGame: {
                id: draft.id ?? 0, title: draft.title || "Studio Preview", description: draft.description,
                templateId: draft.templateId, category: draft.category, topicSlugs: draft.topicSlugs,
                ageGroup: draft.ageGroup, durationMin: draft.durationMin, rewardXp: draft.rewardXp,
                difficulty: draft.difficulty, maxParticipants: draft.maxParticipants, teamMode: draft.teamMode,
                language: draft.language, instructions: draft.instructions, scoringRules: draft.scoringRules,
                aiPrompt: draft.aiPrompt || null, questions: draft.questions, source: draft.source,
                status: "draft", isTemplate: draft.isTemplate, createdBy: null, approvedBy: null, approvedAt: null, createdAt: "",
              },
            })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5dc] bg-white px-4 py-2.5 text-xs font-bold text-[#0F4C3A] hover:bg-[#f4f7f1] disabled:opacity-45"
          >
            <Play size={13} /> {t("studioPreview")}
          </button>
          <button disabled={saving} onClick={() => void saveGame("draft")} className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5dc] bg-white px-4 py-2.5 text-xs font-bold text-[#0F4C3A] hover:bg-[#f4f7f1]">
            <Save size={13} /> {t("studioSaveDraft")}
          </button>
          <button disabled={saving} onClick={() => void saveGame("pending")} className="inline-flex items-center gap-1.5 rounded-xl bg-[#D99B26] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#b47f1d]">
            {t("studioSubmitApproval")}
          </button>
          {admin && (
            <button disabled={saving} onClick={() => void saveGame("published")} className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C3A] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#155e49]">
              <ShieldCheck size={14} /> {t("studioApprovePublish")}
            </button>
          )}
        </div>
      </section>

      {/* Studio Library List */}
      <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
        <h3 className="font-display text-xl text-[#0F4C3A]">Saved & AI-Generated Games ({data.qgCustomGames.length})</h3>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {data.qgCustomGames.map((g) => (
            <div key={g.id} className="rounded-2xl border border-[#e3e8df] bg-[#fafbf8] p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[#0F4C3A]">{g.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#66776d]">
                    {g.templateId} · {g.questions.length} Qs · Ages {g.ageGroup} · {g.source.toUpperCase()} {g.isTemplate ? "· ★ Template" : ""}
                  </p>
                </div>
                <span className={cn(
                  "rounded-full px-2.5 py-1 text-[10px] font-bold uppercase",
                  g.status === "published" && "bg-[#dcfce7] text-[#166534]",
                  g.status === "pending" && "bg-[#fef3c7] text-[#92400e]",
                  g.status === "draft" && "bg-[#e2e8f0] text-[#475569]",
                  g.status === "archived" && "bg-[#fee2e2] text-[#991b1b]",
                )}>
                  {g.status}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button onClick={() => onPreview({ gameKey: g.templateId, customGame: g })} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[#dfe5dc]"><Play size={11} /> Preview</button>
                <button onClick={() => loadTemplate(g.templateId, g)} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[#dfe5dc]"><Pencil size={11} /> Edit</button>
                <button
                  onClick={async () => {
                    const { ok, data: res } = await api({ action: "game-duplicate", id: g.id });
                    if (ok && res.game) setData((cur) => ({ ...cur, qgCustomGames: [res.game as QgCustomGame, ...cur.qgCustomGames] }));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[#dfe5dc]"
                >
                  <Copy size={11} /> Duplicate
                </button>
                {admin && g.status !== "published" && (
                  <button
                    onClick={async () => {
                      const { ok, data: res } = await api({ action: "game-status", id: g.id, status: "published" });
                      if (ok && res.game) {
                        setData((cur) => ({ ...cur, qgCustomGames: cur.qgCustomGames.map((x) => (x.id === g.id ? (res.game as QgCustomGame) : x)) }));
                        toast("Approved & published", g.title);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C3A] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <Check size={11} /> Approve
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. TEACHER DASHBOARD (Assign, Struggling Insights, Special Awards)
// ═══════════════════════════════════════════════════════════════════════════

export function TeacherHubTab({ onLaunchLive }: { onLaunchLive: () => void }) {
  const { data, setData, toast } = useSchool();
  const { t, topics, topicName, gameTitle, api } = useQg();
  const [reportStudent, setReportStudent] = useState<Student | null>(null);

  const [assignForm, setAssignForm] = useState(() => ({
    target: `c:${data.classes[0]?.id ?? ""}`,
    gameKey: "madd-measure",
    customGameId: "",
    topicSlug: "madd",
    difficulty: 2,
    mode: "homework",
    dueDate: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
    note: "",
  }));

  const [awardForm, setAwardForm] = useState({
    studentId: String(data.students[0]?.id ?? ""),
    title: "Tajweed Excellence Star",
    description: "Recognized for careful Qalqalah and consistent daily revision.",
    points: 50,
  });

  // Identify students needing additional Tajweed practice
  const needsPractice = useMemo(() => {
    return data.students.map((s) => {
      const m = data.qgTopicMastery.filter((x) => x.studentId === s.id);
      const total = m.reduce((sum, x) => sum + x.correct + x.wrong, 0);
      const ok = m.reduce((sum, x) => sum + x.correct, 0);
      const acc = total ? Math.round((ok / total) * 100) : null;
      const weak = m.filter((x) => x.wrong > 0 && x.correct / (x.correct + x.wrong) < 0.72).map((x) => x.topicSlug);
      return { student: s, acc, weak, sessions: data.qgSessions.filter((x) => x.studentId === s.id).length };
    }).sort((a, b) => (a.acc ?? 100) - (b.acc ?? 100)).slice(0, 6);
  }, [data.students, data.qgTopicMastery, data.qgSessions]);

  async function submitAssignment() {
    const [kind, rawId] = assignForm.target.split(":");
    if (!rawId) return;
    const { ok, data: res } = await api({
      action: "assign-save",
      [kind === "c" ? "classId" : "studentId"]: Number(rawId),
      gameKey: assignForm.gameKey,
      customGameId: assignForm.customGameId ? Number(assignForm.customGameId) : null,
      topicSlug: assignForm.topicSlug,
      difficulty: assignForm.difficulty,
      mode: assignForm.mode,
      dueDate: assignForm.dueDate,
      note: assignForm.note,
    });
    if (ok && res.assignment) {
      setData((cur) => ({ ...cur, qgAssignments: [res.assignment as QgAssignment, ...cur.qgAssignments] }));
      setAssignForm((f) => ({ ...f, note: "" }));
      toast("Assignment created", "Parents and students have been notified.");
    }
  }

  async function submitAward() {
    const { ok, data: res } = await api({
      action: "award-badge",
      studentId: Number(awardForm.studentId),
      title: awardForm.title,
      description: awardForm.description,
      points: awardForm.points,
    });
    if (ok && res.achievement) {
      setData((cur) => ({
        ...cur,
        achievements: [res.achievement as typeof cur.achievements[number], ...cur.achievements],
        students: res.student ? cur.students.map((s) => (s.id === (res.student as { id: number }).id ? (res.student as typeof s) : s)) : cur.students,
      }));
      toast("Special achievement awarded!", `${awardForm.title} (+${awardForm.points} XP)`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Assign Game / Async Competition */}
        <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-xl text-[#0F4C3A]">📌 {t("teacherAssignTitle")}</h3>
            <button onClick={onLaunchLive} className="rounded-xl bg-[#0D9488] px-3 py-1.5 text-xs font-bold text-white">Launch Live Room →</button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="label">Assign to Class or Student</span>
              <select className="input" value={assignForm.target} onChange={(e) => setAssignForm({ ...assignForm, target: e.target.value })}>
                <optgroup label="Classes">{data.classes.map((c) => <option key={c.id} value={`c:${c.id}`}>Class: {c.name}</option>)}</optgroup>
                <optgroup label="Individual Students">{data.students.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name} ({s.level})</option>)}</optgroup>
              </select>
            </label>
            <label>
              <span className="label">Game</span>
              <select className="input" value={assignForm.gameKey} onChange={(e) => setAssignForm({ ...assignForm, gameKey: e.target.value })}>
                {QG_GAMES.map((g) => <option key={g.key} value={g.key}>{gameTitle(g)}</option>)}
              </select>
            </label>
            <label>
              <span className="label">Topic Focus</span>
              <select className="input" value={assignForm.topicSlug} onChange={(e) => setAssignForm({ ...assignForm, topicSlug: e.target.value })}>
                {topics.map((tp) => <option key={tp.slug} value={tp.slug}>{topicName(tp.slug)}</option>)}
              </select>
            </label>
            <label>
              <span className="label">Assignment Mode</span>
              <select className="input" value={assignForm.mode} onChange={(e) => setAssignForm({ ...assignForm, mode: e.target.value })}>
                <option value="homework">Homework Practice</option>
                <option value="async_competition">Async Homework Competition</option>
              </select>
            </label>
            <label>
              <span className="label">Deadline</span>
              <input type="date" className="input" value={assignForm.dueDate} onChange={(e) => setAssignForm({ ...assignForm, dueDate: e.target.value })} />
            </label>
            <label className="sm:col-span-2">
              <span className="label">Teacher Note</span>
              <input className="input" value={assignForm.note} onChange={(e) => setAssignForm({ ...assignForm, note: e.target.value })} placeholder="Specific Tajweed or Hifz goal for this exercise..." />
            </label>
          </div>
          <button onClick={() => void submitAssignment()} className="mt-4 w-full rounded-2xl bg-[#0F4C3A] py-3 text-sm font-bold text-white hover:bg-[#155e49]">Assign & Notify Families</button>
        </section>

        {/* Award Special Achievement */}
        <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <h3 className="flex items-center gap-2 font-display text-xl text-[#0F4C3A]"><Award size={20} className="text-[#D99B26]" /> {t("awardSpecial")}</h3>
          <p className="mt-1 text-xs text-[#7c877f]">Celebrate accuracy, effort, or steady Tajweed improvement directly on the student & parent profile.</p>
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="label">Student</span>
              <select className="input" value={awardForm.studentId} onChange={(e) => setAwardForm({ ...awardForm, studentId: e.target.value })}>
                {data.students.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.points} XP</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Achievement Title</span>
              <input className="input" value={awardForm.title} onChange={(e) => setAwardForm({ ...awardForm, title: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Reason / Praise</span>
              <input className="input" value={awardForm.description} onChange={(e) => setAwardForm({ ...awardForm, description: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Bonus XP</span>
              <input type="number" min={10} max={500} className="input" value={awardForm.points} onChange={(e) => setAwardForm({ ...awardForm, points: Number(e.target.value) })} />
            </label>
            <button onClick={() => void submitAward()} className="w-full rounded-2xl bg-[#D99B26] py-3 text-sm font-bold text-white hover:bg-[#b47f1d]">🏅 Award Special Achievement</button>
          </div>
        </section>
      </div>

      {/* Students Needing Extra Practice + Active Assignments */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <h3 className="flex items-center gap-2 font-display text-xl text-[#0F4C3A]"><Users size={18} /> Students Needing Extra Tajweed Practice</h3>
          <div className="mt-3 space-y-2.5">
            {needsPractice.map(({ student, acc, weak, sessions }) => (
              <div key={student.id} className="flex items-center justify-between gap-3 rounded-2xl border border-[#e6ebe4] p-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0F4C3A]">{student.name}</p>
                  <p className="text-[11px] text-[#7c877f]">{sessions} games played · {weak.length ? `Weak: ${weak.map(topicName).join(", ")}` : "Steady progress"}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={cn("rounded-full px-3 py-1 text-xs font-bold", acc === null ? "bg-[#eef2ee] text-[#66776d]" : acc < 70 ? "bg-[#fee2e2] text-[#991b1b]" : "bg-[#dcfce7] text-[#166534]")}>
                    {acc === null ? "No data" : `${acc}%`}
                  </span>
                  <button onClick={() => setReportStudent(student)} className="inline-flex items-center gap-1 rounded-xl border border-[#dfe5dc] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F4C3A] hover:bg-[#f2f7f4]">
                    <FileText size={12} /> {t("teacherReport")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <h3 className="font-display text-xl text-[#0F4C3A]">Active Game Assignments ({data.qgAssignments.length})</h3>
          <div className="mt-3 space-y-2">
            {data.qgAssignments.map((a) => {
              const who = a.studentId ? data.students.find((s) => s.id === a.studentId)?.name : `Class: ${data.classes.find((c) => c.id === a.classId)?.name}`;
              return (
                <div key={a.id} className="flex items-center justify-between gap-2 rounded-2xl border border-[#e6ebe4] p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#0F4C3A]">{a.gameKey} · {who}</p>
                    <p className="text-[11px] text-[#7c877f]">{a.mode === "async_competition" ? "🏆 Async Competition" : "📚 Homework"} {a.dueDate ? `· Due ${a.dueDate}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={async () => {
                        const { ok, data: res } = await api({ action: "assign-remind", id: a.id });
                        if (ok) toast("Parent reminder processed", res.reminded ? `Notified ${res.reminded} parent(s) about this assignment.` : String(res.message ?? "Already completed."));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#fef3c7] px-2.5 py-1 text-[11px] font-bold text-[#92400e] hover:bg-[#fde68a]"
                    >
                      <Bell size={11} /> {t("sendReminder")}
                    </button>
                    <button
                      onClick={async () => {
                        const { ok } = await api({ action: "assign-delete", id: a.id });
                        if (ok) setData((cur) => ({ ...cur, qgAssignments: cur.qgAssignments.filter((x) => x.id !== a.id) }));
                      }}
                      className="rounded-lg p-1.5 text-[#b91c1c] hover:bg-[#fee2e2]"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Printable & Exportable Student Learning Report Modal */}
      {reportStudent && (
        <Modal
          open={Boolean(reportStudent)}
          onClose={() => setReportStudent(null)}
          title={`${t("teacherReport")} — ${reportStudent.name}`}
          description={`${reportStudent.admissionNo} · ${reportStudent.level} · ${reportStudent.points} XP`}
          size="lg"
        >
          {(() => {
            const stuSessions = data.qgSessions.filter((s) => s.studentId === reportStudent.id);
            const stuMastery = data.qgTopicMastery.filter((m) => m.studentId === reportStudent.id);
            const stuMems = data.memorizations.filter((m) => m.studentId === reportStudent.id);
            const avgAcc = stuSessions.length ? Math.round(stuSessions.reduce((a, b) => a + b.accuracy, 0) / stuSessions.length) : 0;
            const avgMs = stuSessions.length ? (stuSessions.reduce((a, b) => a + b.avgResponseMs, 0) / stuSessions.length / 1000).toFixed(1) : "—";
            return (
              <div className="print-area space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl bg-[#f1f6f3] p-3.5 text-center"><p className="font-display text-2xl text-[#0F4C3A]">{stuSessions.length}</p><p className="text-[10px] text-[#66776d]">Games Played</p></div>
                  <div className="rounded-2xl bg-[#f1f6f3] p-3.5 text-center"><p className="font-display text-2xl text-[#0D9488]">{avgAcc}%</p><p className="text-[10px] text-[#66776d]">Avg Accuracy</p></div>
                  <div className="rounded-2xl bg-[#f1f6f3] p-3.5 text-center"><p className="font-display text-2xl text-[#D99B26]">{avgMs}s</p><p className="text-[10px] text-[#66776d]">Avg Response</p></div>
                  <div className="rounded-2xl bg-[#f1f6f3] p-3.5 text-center"><p className="font-display text-2xl text-[#7C3AED]">{stuMems.length}</p><p className="text-[10px] text-[#66776d]">Hifz Passages</p></div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#0F4C3A]">Tajweed Topic Mastery</p>
                  <div className="space-y-2.5">
                    {topics.map((tp) => {
                      const m = stuMastery.find((x) => x.topicSlug === tp.slug);
                      const total = m ? m.correct + m.wrong : 0;
                      const pct = total ? Math.round((m!.correct / total) * 100) : null;
                      return (
                        <div key={tp.slug}>
                          <div className="flex justify-between text-xs"><span className="font-semibold">{topicName(tp.slug)}</span><span>{pct === null ? "—" : `${pct}% (${m!.correct}/${total})`}</span></div>
                          <Progress value={pct ?? 0} className="mt-1" color={pct === null ? "#cbd5e1" : pct >= 75 ? "#0F4C3A" : "#D99B26"} />
                        </div>
                      );
                    })}
                  </div>
                </div>
                {stuSessions.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#0F4C3A]">Recent Game Results</p>
                    <div className="space-y-1.5">
                      {stuSessions.slice(0, 6).map((s) => (
                        <div key={s.id} className="flex items-center justify-between rounded-xl border border-[#e6ebe4] px-3 py-2 text-xs">
                          <span className="font-semibold">{gameTitle(getGameDef(s.gameKey))} · {topicName(s.topicSlug)}</span>
                          <span className="text-[#66776d]">{formatDate(s.createdAt, { month: "short", day: "numeric" })} · <strong>{s.accuracy}%</strong> · +{s.xpEarned} XP</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="no-print flex justify-end gap-2 pt-2">
                  <button
                    onClick={() => downloadCsv(`${reportStudent.name.replaceAll(" ", "-")}-quran-games-report.csv`, [
                      ["Student", reportStudent.name], ["Total Games", stuSessions.length], ["Average Accuracy", `${avgAcc}%`], [],
                      ["Date", "Game", "Topic", "Accuracy", "XP"],
                      ...stuSessions.map((s) => [formatDate(s.createdAt), s.gameKey, s.topicSlug, `${s.accuracy}%`, s.xpEarned]),
                    ])}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5dc] bg-white px-4 py-2 text-xs font-bold text-[#0F4C3A]"
                  >
                    <Download size={13} /> Export CSV
                  </button>
                  <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C3A] px-4 py-2 text-xs font-bold text-white"><Printer size={13} /> Print Report</button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. ADMINISTRATOR CONTROL CENTER (Approvals, Topics, Question Bank, Rewards)
// ═══════════════════════════════════════════════════════════════════════════

export function AdminControlTab() {
  const { data, setData, toast } = useSchool();
  const { t, settings, topics, api } = useQg();
  const [subTab, setSubTab] = useState<"approvals" | "topics" | "questions" | "settings">("approvals");

  // Settings form state
  const [cfg, setCfg] = useState<QgSettings>(settings);
  // New Topic form
  const [topicForm, setTopicForm] = useState({ titleEn: "", titleFr: "", titleAr: "", category: "tajweed", summaryEn: "", subtopics: "" });
  // New Question form
  const [qForm, setQForm] = useState({
    topicSlug: topics[0]?.slug ?? "noon-sakinah", difficulty: 1, promptEn: "", promptFr: "", promptAr: "",
    quranicText: "", surahRef: "", opt1: "", opt2: "", opt3: "", opt4: "", correctIndex: 0, explanationEn: "",
  });

  const totalPlays = data.qgSessions.length;
  const avgAcc = totalPlays ? Math.round(data.qgSessions.reduce((a, b) => a + b.accuracy, 0) / totalPlays) : 0;
  const pendingGames = data.qgCustomGames.filter((g) => g.status === "pending");

  async function saveSettings() {
    const { ok, data: res } = await api({ action: "settings-save", ...cfg });
    if (ok && res.settings) {
      setData((cur) => ({ ...cur, qgSettings: [res.settings as QgSettings] }));
      toast("Platform settings updated", "XP rules and teacher permissions saved.");
    }
  }

  async function createTopic() {
    if (!topicForm.titleEn.trim()) return;
    const { ok, data: res } = await api({
      action: "topic-save",
      ...topicForm,
      subtopics: topicForm.subtopics.split(",").map((s) => s.trim()).filter(Boolean),
    });
    if (ok && res.topic) {
      setData((cur) => ({ ...cur, qgTopics: [...cur.qgTopics, res.topic as QgTopic] }));
      setTopicForm({ titleEn: "", titleFr: "", titleAr: "", category: "tajweed", summaryEn: "", subtopics: "" });
      toast("Tajweed topic added", (res.topic as QgTopic).titleEn);
    }
  }

  async function createQuestion() {
    if (!qForm.promptEn.trim() || !qForm.opt1.trim() || !qForm.opt2.trim()) return;
    const opts = [qForm.opt1, qForm.opt2, qForm.opt3, qForm.opt4].filter(Boolean).map((txt) => ({ en: txt, fr: txt, ar: txt }));
    const { ok, data: res } = await api({
      action: "question-save",
      topicSlug: qForm.topicSlug, difficulty: qForm.difficulty,
      promptEn: qForm.promptEn, promptFr: qForm.promptFr || qForm.promptEn, promptAr: qForm.promptAr || qForm.promptEn,
      quranicText: qForm.quranicText || null, surahRef: qForm.surahRef || null,
      options: opts, correctIndex: qForm.correctIndex, explanationEn: qForm.explanationEn, verified: true,
    });
    if (ok && res.question) {
      setData((cur) => ({ ...cur, qgQuestions: [res.question as QgQuestion, ...cur.qgQuestions] }));
      setQForm((f) => ({ ...f, promptEn: "", quranicText: "", opt1: "", opt2: "", opt3: "", opt4: "", explanationEn: "" }));
      toast("Verified question added to Question Bank!");
    }
  }

  return (
    <div className="space-y-6">
      {/* School-Wide Gaming KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total Game Sessions", value: totalPlays, note: "Synced to student profiles", color: "#0F4C3A" },
          { label: "School Avg Accuracy", value: `${avgAcc}%`, note: "Across Tajweed, Hifz & Morajaa", color: "#0D9488" },
          { label: "AI Games Pending Review", value: pendingGames.length, note: "Require teacher/admin sign-off", color: "#D99B26" },
          { label: "Verified Questions", value: data.qgQuestions.length, note: `${topics.length} Tajweed curriculum topics`, color: "#7C3AED" },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
            <p className="text-[11px] font-semibold text-[#7c877f]">{kpi.label}</p>
            <p className="mt-1 font-display text-3xl" style={{ color: kpi.color }}>{kpi.value}</p>
            <p className="mt-1 text-[10px] text-[#9aa29b]">{kpi.note}</p>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {([
          { id: "approvals", label: `Game Approvals (${data.qgCustomGames.length})`, icon: ShieldCheck },
          { id: "topics", label: `${t("adminTopics")} (${topics.length})`, icon: BookOpen },
          { id: "questions", label: `${t("adminQuestions")} (${data.qgQuestions.length})`, icon: Layers },
          { id: "settings", label: t("adminRewards"), icon: Sliders },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSubTab(tab.id)}
            className={cn("inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition", subTab === tab.id ? "bg-[#0F4C3A] text-white shadow" : "bg-white text-[#52665c] ring-1 ring-[#e2e7df]")}
          >
            <tab.icon size={14} /> {tab.label}
          </button>
        ))}
      </div>

      {subTab === "approvals" && (
        <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <h3 className="font-display text-xl text-[#0F4C3A]">Manage & Approve All Games</h3>
          <div className="mt-4 space-y-3">
            {data.qgCustomGames.map((g) => (
              <div key={g.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e6ebe4] p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-[#0F4C3A]">{g.title}</p>
                    <span className="rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#92400e]">{g.status}</span>
                    <span className="rounded-full bg-[#eef2ee] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#52665c]">{g.source}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#66776d]">{g.description || "Custom Tajweed activity"} · {g.questions.length} questions</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {g.status !== "published" && (
                    <button
                      onClick={async () => {
                        const { ok, data: res } = await api({ action: "game-status", id: g.id, status: "published" });
                        if (ok && res.game) setData((cur) => ({ ...cur, qgCustomGames: cur.qgCustomGames.map((x) => (x.id === g.id ? (res.game as QgCustomGame) : x)) }));
                      }}
                      className="rounded-xl bg-[#0F4C3A] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Approve & Publish
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      const { ok, data: res } = await api({ action: "game-status", id: g.id, status: "archived" });
                      if (ok && res.game) setData((cur) => ({ ...cur, qgCustomGames: cur.qgCustomGames.map((x) => (x.id === g.id ? (res.game as QgCustomGame) : x)) }));
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#dfe5dc] px-3 py-1.5 text-xs font-semibold text-[#52665c]"
                  >
                    <Archive size={12} /> Archive
                  </button>
                  <button
                    onClick={async () => {
                      const { ok } = await api({ action: "game-delete", id: g.id });
                      if (ok) setData((cur) => ({ ...cur, qgCustomGames: cur.qgCustomGames.filter((x) => x.id !== g.id) }));
                    }}
                    className="rounded-xl bg-[#fee2e2] px-3 py-1.5 text-xs font-bold text-[#991b1b]"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {subTab === "topics" && (
        <section className="space-y-5 rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <h3 className="font-display text-xl text-[#0F4C3A]">{t("adminTopics")}</h3>
          <div className="grid gap-3 rounded-2xl bg-[#f8faf8] p-4 sm:grid-cols-3">
            <input className="input" placeholder="Topic Title (EN)" value={topicForm.titleEn} onChange={(e) => setTopicForm({ ...topicForm, titleEn: e.target.value })} />
            <input className="input" placeholder="Titre (FR)" value={topicForm.titleFr} onChange={(e) => setTopicForm({ ...topicForm, titleFr: e.target.value })} />
            <input dir="rtl" className="input nr-ar" placeholder="العنوان بالعربية" value={topicForm.titleAr} onChange={(e) => setTopicForm({ ...topicForm, titleAr: e.target.value })} />
            <input className="input sm:col-span-2" placeholder="Summary / Curriculum Ruling" value={topicForm.summaryEn} onChange={(e) => setTopicForm({ ...topicForm, summaryEn: e.target.value })} />
            <input className="input" placeholder="Subtopics (comma separated)" value={topicForm.subtopics} onChange={(e) => setTopicForm({ ...topicForm, subtopics: e.target.value })} />
            <button onClick={() => void createTopic()} className="rounded-xl bg-[#0F4C3A] px-4 py-2.5 text-xs font-bold text-white sm:col-span-3 sm:w-fit"><Plus size={13} className="me-1 inline" /> Add Tajweed Topic</button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {topics.map((tp) => (
              <div key={tp.id} className="flex items-start justify-between gap-2 rounded-2xl border border-[#e6ebe4] p-4">
                <div>
                  <p className="text-sm font-bold text-[#0F4C3A]">{tp.titleEn} · <span className="nr-ar font-normal">{tp.titleAr}</span></p>
                  <p className="mt-1 text-xs leading-5 text-[#66776d]">{tp.summaryEn}</p>
                  <div className="mt-2 flex flex-wrap gap-1">{tp.subtopics.map((st) => <span key={st} className="rounded-full bg-[#e6f4ef] px-2 py-0.5 text-[10px] font-semibold text-[#0F4C3A]">{st}</span>)}</div>
                </div>
                <button
                  onClick={async () => {
                    const { ok } = await api({ action: "topic-delete", id: tp.id });
                    if (ok) setData((cur) => ({ ...cur, qgTopics: cur.qgTopics.filter((x) => x.id !== tp.id) }));
                  }}
                  className="rounded-lg p-1.5 text-[#b91c1c] hover:bg-[#fee2e2]"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {subTab === "questions" && (
        <section className="space-y-5 rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <h3 className="font-display text-xl text-[#0F4C3A]">{t("adminQuestions")}</h3>
          <div className="grid gap-3 rounded-2xl bg-[#f8faf8] p-4 sm:grid-cols-2">
            <select className="input" value={qForm.topicSlug} onChange={(e) => setQForm({ ...qForm, topicSlug: e.target.value })}>
              {topics.map((tp) => <option key={tp.slug} value={tp.slug}>{tp.titleEn}</option>)}
            </select>
            <select className="input" value={qForm.difficulty} onChange={(e) => setQForm({ ...qForm, difficulty: Number(e.target.value) })}>
              <option value={1}>Foundation (1)</option><option value={2}>Intermediate (2)</option><option value={3}>Mastery (3)</option>
            </select>
            <input className="input sm:col-span-2" placeholder="Question prompt (English)" value={qForm.promptEn} onChange={(e) => setQForm({ ...qForm, promptEn: e.target.value })} />
            <input dir="rtl" className="input nr-ar" placeholder="المثال القرآني (اختياري)" value={qForm.quranicText} onChange={(e) => setQForm({ ...qForm, quranicText: e.target.value })} />
            <input className="input" placeholder="Surah reference (e.g. Al-Ikhlas 112:1)" value={qForm.surahRef} onChange={(e) => setQForm({ ...qForm, surahRef: e.target.value })} />
            <input className="input" placeholder="Option 1 (Correct if index 0)" value={qForm.opt1} onChange={(e) => setQForm({ ...qForm, opt1: e.target.value })} />
            <input className="input" placeholder="Option 2" value={qForm.opt2} onChange={(e) => setQForm({ ...qForm, opt2: e.target.value })} />
            <input className="input" placeholder="Option 3" value={qForm.opt3} onChange={(e) => setQForm({ ...qForm, opt3: e.target.value })} />
            <input className="input" placeholder="Option 4" value={qForm.opt4} onChange={(e) => setQForm({ ...qForm, opt4: e.target.value })} />
            <input className="input sm:col-span-2" placeholder="Verified Tajweed Explanation" value={qForm.explanationEn} onChange={(e) => setQForm({ ...qForm, explanationEn: e.target.value })} />
            <button onClick={() => void createQuestion()} className="rounded-xl bg-[#0F4C3A] px-4 py-2.5 text-xs font-bold text-white sm:w-fit"><Plus size={13} className="me-1 inline" /> Add Verified Question</button>
          </div>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {data.qgQuestions.map((q) => (
              <div key={q.id} className="flex items-center justify-between gap-3 rounded-2xl border border-[#e6ebe4] p-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#0F4C3A]">{q.promptEn}</p>
                  <p className="text-[11px] text-[#7c877f]">{q.topicSlug} · Diff {q.difficulty} {q.surahRef ? `· ${q.surahRef}` : ""}</p>
                </div>
                <button
                  onClick={async () => {
                    const { ok } = await api({ action: "question-delete", id: q.id });
                    if (ok) setData((cur) => ({ ...cur, qgQuestions: cur.qgQuestions.filter((x) => x.id !== q.id) }));
                  }}
                  className="rounded-lg p-1.5 text-[#b91c1c] hover:bg-[#fee2e2]"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {subTab === "settings" && (
        <section className="rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
          <h3 className="font-display text-xl text-[#0F4C3A]">{t("adminRewards")}</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label><span className="label">XP per Correct Answer</span><input type="number" className="input" value={cfg.xpPerCorrect} onChange={(e) => setCfg({ ...cfg, xpPerCorrect: Number(e.target.value) })} /></label>
            <label><span className="label">Game Completion Bonus XP</span><input type="number" className="input" value={cfg.xpCompletionBonus} onChange={(e) => setCfg({ ...cfg, xpCompletionBonus: Number(e.target.value) })} /></label>
            <label><span className="label">Daily Consistency Bonus XP</span><input type="number" className="input" value={cfg.xpConsistencyBonus} onChange={(e) => setCfg({ ...cfg, xpConsistencyBonus: Number(e.target.value) })} /></label>
            <label><span className="label">Accuracy Improvement Bonus XP</span><input type="number" className="input" value={cfg.xpImprovementBonus} onChange={(e) => setCfg({ ...cfg, xpImprovementBonus: Number(e.target.value) })} /></label>
            <label><span className="label">Daily Challenge Games Goal</span><input type="number" min={1} max={10} className="input" value={cfg.dailyGoalGames} onChange={(e) => setCfg({ ...cfg, dailyGoalGames: Number(e.target.value) })} /></label>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              { key: "teacherCanCreate" as const, label: "Teachers can create custom games & templates" },
              { key: "teacherCanUseAi" as const, label: "Teachers can use AI Game Generator" },
              { key: "teacherCanPublish" as const, label: "Teachers can publish directly without Admin review" },
              { key: "teacherCanHostLive" as const, label: "Teachers can host Live Classroom Competitions" },
            ].map((perm) => (
              <label key={perm.key} className="flex items-center gap-3 rounded-2xl border border-[#e3e8df] bg-[#fafbf8] p-3.5 text-xs font-semibold text-[#0F4C3A]">
                <input type="checkbox" checked={cfg[perm.key]} onChange={(e) => setCfg({ ...cfg, [perm.key]: e.target.checked })} className="h-4 w-4 accent-[#0F4C3A]" />
                {perm.label}
              </label>
            ))}
          </div>

          {/* Manage Enabled Game Categories */}
          <div className="mt-6 border-t border-[#edf1eb] pt-5">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#0F4C3A]">{t("adminCategories")}</h4>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {QG_CATEGORIES.map((cat) => {
                const enabled = cfg.enabledCategories.includes(cat.id);
                return (
                  <label key={cat.id} className="flex items-center gap-2.5 rounded-2xl border border-[#e3e8df] bg-[#fafbf8] p-3 text-xs font-semibold text-[#0F4C3A]">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...new Set([...cfg.enabledCategories, cat.id])]
                          : cfg.enabledCategories.filter((x) => x !== cat.id);
                        if (next.length) setCfg({ ...cfg, enabledCategories: next });
                      }}
                      className="h-4 w-4 accent-[#0F4C3A]"
                    />
                    <span>{cat.en}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex justify-end">
            <button onClick={() => void saveSettings()} className="rounded-2xl bg-[#0F4C3A] px-6 py-3 text-sm font-bold text-white hover:bg-[#155e49]">Save Platform Rules</button>
          </div>

          {/* School-Wide Usage Breakdown by Category */}
          <div className="mt-6 border-t border-[#edf1eb] pt-5">
            <h4 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0F4C3A]"><BarChart3 size={14} /> {t("adminLeaderboard")}</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              {QG_CATEGORIES.map((cat) => {
                const plays = data.qgSessions.filter((s) => s.category === cat.id);
                const acc = plays.length ? Math.round(plays.reduce((a, b) => a + b.accuracy, 0) / plays.length) : 0;
                return (
                  <div key={cat.id} className="rounded-2xl border border-[#e6ebe4] p-3.5">
                    <p className="text-xs font-bold" style={{ color: cat.color }}>{cat.en}</p>
                    <p className="mt-1 font-display text-2xl text-[#0F4C3A]">{plays.length} <span className="font-sans text-xs font-normal text-[#7c877f]">sessions</span></p>
                    <p className="text-[11px] text-[#7c877f]">Avg accuracy: {plays.length ? `${acc}%` : "—"}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
