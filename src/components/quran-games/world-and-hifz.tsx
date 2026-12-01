"use client";

// Read wall-clock time only from gameplay callbacks, never during React render.
function readEventTime(): number { return Date.now(); }

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Compass, Lock, Mic, Sparkles, Square, Star, Volume2 } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { cn } from "@/lib/utils";
import { gameSfx, playQuranAudio } from "@/lib/game-sound";
import { analyzeRecitation } from "@/lib/recitation";
import { ADVENTURE_REALMS, EMPIRE_BUILDINGS, EMPIRE_DECORATIONS } from "@/lib/qg-curriculum";
import { buildCompleteSurahQuestions, buildHifzQuestions, buildOrderPuzzles, shuffleArr, studentMemorizedVerses, type PlayableQuestion } from "@/lib/qg-hifz";
import { getSurah, surahs } from "@/lib/quran";
import { localDate } from "@/lib/planner";
import { useQg } from "./art";
import { QuickFireGame, type EngineFinishPayload } from "./core-games";

// ───────────────────────── GAME 14: QURAN EMPIRE ─────────────────────────

export function QuranEmpireGame({ onFinish }: { onFinish: (payload: EngineFinishPayload) => void }) {
  const { data, toast } = useSchool();
  const { t, lang, profile, updateProfile, student } = useQg();
  const [busyId, setBusyId] = useState<string | null>(null);
  const res = profile.empireResources ?? { scrolls: 40, gold: 60, gems: 10 };
  const buildings = profile.empireBuildings ?? {};
  const decorations = profile.empireDecorations ?? [];

  const myMems = data.memorizations.filter((m) => m.studentId === student.id).length;
  const myRevs = data.revisions.filter((r) => r.studentId === student.id && r.completedAt).length;
  const mySessions = data.qgSessions.filter((s) => s.studentId === student.id).length;
  const totalLevel = Object.values(buildings).reduce((a, b) => a + b, 0);

  async function upgrade(id: string) {
    setBusyId(id);
    const ok = await updateProfile("upgrade-building", { buildingId: id });
    setBusyId(null);
    if (ok) {
      gameSfx.unlock();
      toast("Sanctuary upgraded!", "Your learning achievements have expanded your Quran Empire.");
    }
  }

  async function buyDecor(id: string) {
    setBusyId(id);
    const ok = await updateProfile("buy-decoration", { decorId: id });
    setBusyId(null);
    if (ok) {
      gameSfx.win();
      toast("Decoration unlocked!", "Added to your sanctuary courtyard.");
    }
  }

  return (
    <div className="space-y-5">
      {/* Sanctuary Hero + Live Resources */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F4C3A] via-[#0f5c4a] to-[#0D9488] p-6 text-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="rounded-full bg-[#E2B54A]/20 px-3 py-1 text-[11px] font-bold text-[#fef3c7]">🏰 Sanctuary Rank {Math.max(1, Math.floor(totalLevel / 2))}</span>
            <h3 className="mt-2 font-display text-3xl">{student.name}&apos;s Quran Empire</h3>
            <p className="mt-1 text-xs text-white/80">
              Powered by your real learning: {myMems} Hifz passages · {myRevs} Morajaa sessions · {mySessions} games completed
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="rounded-2xl bg-white/15 px-4 py-2 text-center backdrop-blur">
              <p className="text-[10px] uppercase text-[#fef3c7]">{t("empireScrolls")}</p>
              <p className="font-display text-2xl">📜 {res.scrolls}</p>
            </div>
            <div className="rounded-2xl bg-white/15 px-4 py-2 text-center backdrop-blur">
              <p className="text-[10px] uppercase text-[#fef3c7]">{t("empireGold")}</p>
              <p className="font-display text-2xl">🪙 {res.gold}</p>
            </div>
            <div className="rounded-2xl bg-white/15 px-4 py-2 text-center backdrop-blur">
              <p className="text-[10px] uppercase text-[#fef3c7]">{t("empireGems")}</p>
              <p className="font-display text-2xl">💎 {res.gems}</p>
            </div>
          </div>
        </div>

        {/* Visual Isometric Courtyard Preview */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-2xl bg-black/20 p-4 sm:grid-cols-6">
          {EMPIRE_BUILDINGS.map((b) => {
            const lvl = buildings[b.id] ?? 0;
            return (
              <div key={b.id} className={cn("rounded-xl p-2.5 text-center transition", lvl > 0 ? "bg-white/15" : "bg-white/5 opacity-50")}>
                <span className="block text-2xl">{b.id === "library" ? "🏛️" : b.id === "garden" ? "🌿" : b.id === "courtyard" ? "🕌" : b.id === "observatory" ? "🔭" : b.id === "calligraphy" ? "✒️" : "⛲"}</span>
                <span className="mt-1 block truncate text-[10px] font-bold">{lang === "ar" ? b.nameAr : lang === "fr" ? b.nameFr : b.nameEn}</span>
                <span className="text-[10px] text-[#E2B54A]">Lv.{lvl}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Upgradeable Structures Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {EMPIRE_BUILDINGS.map((b) => {
          const lvl = buildings[b.id] ?? 0;
          const mult = lvl + 1;
          const cost = { scrolls: b.baseCost.scrolls * mult, gold: b.baseCost.gold * mult, gems: b.baseCost.gems * mult };
          const canAfford = res.scrolls >= cost.scrolls && res.gold >= cost.gold && res.gems >= cost.gems && lvl < b.maxLevel;
          return (
            <div key={b.id} className="flex flex-col justify-between rounded-3xl border border-[#e3e8df] bg-white p-4 shadow-sm">
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-xl px-2.5 py-1 text-xs font-bold text-white" style={{ background: b.color }}>Lv.{lvl} / {b.maxLevel}</span>
                  <span className="text-xs font-semibold text-[#9a7b43]">📜{cost.scrolls} 🪙{cost.gold}{cost.gems > 0 ? ` 💎${cost.gems}` : ""}</span>
                </div>
                <h4 className="mt-3 font-display text-lg text-[#0F4C3A]">{lang === "ar" ? b.nameAr : lang === "fr" ? b.nameFr : b.nameEn}</h4>
                <p className="mt-1 text-xs leading-5 text-[#66776d]">{lang === "ar" ? b.descAr : lang === "fr" ? b.descFr : b.descEn}</p>
              </div>
              <button
                disabled={!canAfford || busyId === b.id}
                onClick={() => void upgrade(b.id)}
                className="mt-4 w-full rounded-xl bg-[#0F4C3A] py-2.5 text-xs font-bold text-white transition hover:bg-[#155e49] disabled:bg-[#dce3de] disabled:text-[#6f7c74]"
              >
                {lvl >= b.maxLevel ? t("empireMax") : t("empireUpgrade")}
              </button>
            </div>
          );
        })}
      </div>

      {/* Weekly Sanctuary Challenges linked to real Hifz, Morajaa & Tajweed */}
      <div className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
        <h4 className="font-display text-lg text-[#0F4C3A]">🌟 {t("empireWeekly")}</h4>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            { key: "tajweed-2", title: "Complete 2 Tajweed Games", progress: mySessions, target: 2, reward: "📜+25 🪙+40 💎+6" },
            { key: "hifz-track", title: "Track 2+ Memorized Surahs", progress: myMems, target: 2, reward: "📜+25 🪙+40 💎+6" },
            { key: "morajaa-1", title: "Finish a Morajaa Revision", progress: myRevs, target: 1, reward: "📜+25 🪙+40 💎+6" },
          ].map((ch) => {
            const tag = `weekly:${ch.key}:${localDate().slice(0, 7)}`;
            const claimed = decorations.includes(tag);
            const ready = ch.progress >= ch.target && !claimed;
            return (
              <div key={ch.key} className={cn("rounded-2xl border p-3.5", claimed ? "border-[#86efac] bg-[#ecfdf3]" : "border-[#e6ebe4] bg-[#fafcf9]")}>
                <p className="text-xs font-bold text-[#0F4C3A]">{ch.title}</p>
                <p className="mt-1 text-[11px] text-[#66776d]">{Math.min(ch.progress, ch.target)} / {ch.target} · {ch.reward}</p>
                <button
                  disabled={!ready || busyId === ch.key}
                  onClick={async () => {
                    setBusyId(ch.key);
                    const ok = await updateProfile("claim-weekly-empire", { challengeKey: ch.key });
                    setBusyId(null);
                    if (ok) { gameSfx.win(); toast("Weekly challenge claimed!", "Resources added to your Quran Empire."); }
                  }}
                  className={cn(
                    "mt-2.5 w-full rounded-xl py-1.5 text-[11px] font-bold transition",
                    claimed ? "bg-[#dcfce7] text-[#166534]" : ready ? "bg-[#D99B26] text-white hover:bg-[#b47f1d]" : "bg-[#e5e9e4] text-[#88948b]",
                  )}
                >
                  {claimed ? `✓ ${t("empireClaimed")}` : ready ? t("empireClaim") : "In Progress"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Decorations & Weekly Claim */}
      <div className="rounded-3xl border border-[#e3e8df] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display text-lg text-[#0F4C3A]">✨ {t("empireDecor")}</h4>
          <button
            onClick={() => onFinish({ questionsTotal: 4, correctCount: 4, avgResponseMs: 2500, details: [{ topicSlug: "knowledge", ok: true }] })}
            className="rounded-xl bg-[#D99B26] px-4 py-2 text-xs font-bold text-white hover:bg-[#b47f1d]"
          >
            <Sparkles size={13} className="me-1 inline" /> Claim Visit Reward & Exit
          </button>
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-4">
          {EMPIRE_DECORATIONS.map((d) => {
            const owned = decorations.includes(d.id);
            return (
              <button
                key={d.id}
                disabled={owned || res.gems < d.costGems || busyId === d.id}
                onClick={() => void buyDecor(d.id)}
                className={cn(
                  "rounded-2xl border p-3 text-center transition",
                  owned ? "border-[#16a34a] bg-[#ecfdf3] text-[#14532d]" : "border-[#e2e7df] bg-[#fafbf8] hover:border-[#D99B26] disabled:opacity-55",
                )}
              >
                <span className="block text-xs font-bold">{lang === "ar" ? d.nameAr : lang === "fr" ? d.nameFr : d.nameEn}</span>
                <span className="mt-1 block text-[11px] font-semibold text-[#9a7b43]">{owned ? `✓ ${t("unlocked")}` : `💎 ${d.costGems}`}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── GAME 15: QURAN ADVENTURE (6 STORY REALMS) ─────────────────────────

export function QuranAdventureGame({
  allQuestions,
  onFinish,
}: {
  allQuestions: PlayableQuestion[];
  onFinish: (payload: EngineFinishPayload & { adventureStage?: number }) => void;
}) {
  const { data } = useSchool();
  const { t, lang, profile, student } = useQg();
  const [activeStage, setActiveStage] = useState<number | null>(null);
  const myMems = data.memorizations.filter((m) => m.studentId === student.id);
  const myRevs = data.revisions.filter((r) => r.studentId === student.id);

  if (activeStage !== null) {
    const realm = ADVENTURE_REALMS.find((r) => r.stage === activeStage) ?? ADVENTURE_REALMS[0];
    const missionQuestions = realm.mode === "hifz"
      ? buildHifzQuestions("hifz-missing", myMems, myRevs, lang, 5)
      : realm.mode === "morajaa"
      ? buildHifzQuestions("morajaa-challenge", myMems, myRevs, lang, 5)
      : shuffleArr(allQuestions.filter((q) => q.topicSlug === realm.topicSlug || realm.stage === 1)).slice(0, 5);
    const ready = missionQuestions.length >= 3 ? missionQuestions : shuffleArr(allQuestions).slice(0, 5);
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-white shadow" style={{ background: realm.color }}>
          <div>
            <span className="text-xs font-bold">🗺️ {t("stage")} {realm.stage}: {lang === "ar" ? realm.titleAr : lang === "fr" ? realm.titleFr : realm.titleEn}</span>
            <p className="text-[11px] text-white/85">🧭 {t("adventureGuide")}: {lang === "ar" ? realm.missionAr : lang === "fr" ? realm.missionFr : realm.missionEn}</p>
          </div>
          <button onClick={() => setActiveStage(null)} className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">{t("back")}</button>
        </div>
        <QuickFireGame questions={ready} difficulty={realm.stage > 4 ? 2 : 1} onFinish={(payload) => onFinish({ ...payload, adventureStage: realm.stage })} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-gradient-to-r from-[#0F4C3A] to-[#0D9488] p-6 text-white shadow-lg">
        <div className="flex items-center gap-3">
          <Compass size={28} className="text-[#E2B54A]" />
          <div>
            <h3 className="font-display text-2xl">Quran Adventure Map</h3>
            <p className="text-xs text-white/80">6 progressive learning realms uniting Tajweed, Hifz, and Morajaa · Unlocked: Stage {profile.adventureStage} / 6</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ADVENTURE_REALMS.map((realm) => {
          const unlocked = realm.stage <= (profile.adventureStage ?? 1);
          const stars = profile.adventureStars?.[String(realm.stage)] ?? 0;
          return (
            <div
              key={realm.stage}
              className={cn(
                "flex flex-col justify-between rounded-3xl border-2 bg-white p-5 shadow-sm transition",
                unlocked ? "border-[#e3e8df] hover:-translate-y-0.5 hover:shadow-md" : "border-dashed border-[#d9dfd8] opacity-65",
              )}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid h-9 w-9 place-items-center rounded-xl text-sm font-extrabold text-white" style={{ background: unlocked ? realm.color : "#94a3b8" }}>
                    {unlocked ? realm.stage : <Lock size={15} />}
                  </span>
                  <div className="flex gap-0.5">
                    {[1, 2, 3].map((s) => <Star key={s} size={16} className={s <= stars ? "fill-[#E2B54A] text-[#E2B54A]" : "text-[#d9dfd8]"} />)}
                  </div>
                </div>
                <h4 className="mt-3 font-display text-xl text-[#0F4C3A]">{lang === "ar" ? realm.titleAr : lang === "fr" ? realm.titleFr : realm.titleEn}</h4>
                <p className="mt-1 text-xs leading-5 text-[#66776d]">{lang === "ar" ? realm.missionAr : lang === "fr" ? realm.missionFr : realm.missionEn}</p>
              </div>
              <button
                disabled={!unlocked}
                onClick={() => setActiveStage(realm.stage)}
                className="mt-4 w-full rounded-xl py-2.5 text-xs font-bold text-white transition disabled:bg-[#e5e9e4] disabled:text-[#88948b]"
                style={unlocked ? { background: realm.color } : undefined}
              >
                {unlocked ? t("adventureBegin") : t("adventureLocked")}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ───────────────────────── HIFZ GAME: SURAH & AYAH ORDER ─────────────────────────

export function SurahOrderGame({ onFinish }: { onFinish: (payload: EngineFinishPayload) => void }) {
  const { data } = useSchool();
  const { t, student } = useQg();
  const puzzles = useMemo(() => buildOrderPuzzles(data.memorizations.filter((m) => m.studentId === student.id)), [data.memorizations, student.id]);
  const [roundIdx, setRoundIdx] = useState(0);
  const puzzle = puzzles[roundIdx];
  const scrambled = useMemo(() => (puzzle ? shuffleArr(puzzle.items) : []), [puzzle]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [shakeId, setShakeId] = useState<string | null>(null);
  const hadMistake = useRef(false);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const startRef = useRef(0);
  useEffect(() => { startRef.current = Date.now(); }, []);

  if (!puzzle) return null;

  function tap(id: string, globalAyah: number) {
    if (selectedIds.includes(id)) return;
    const expected = puzzle.items[selectedIds.length];
    if (expected.id !== id) {
      hadMistake.current = true;
      setShakeId(id);
      gameSfx.wrong();
      window.setTimeout(() => setShakeId(null), 450);
      return;
    }
    gameSfx.correct();
    void playQuranAudio(globalAyah);
    const nextSel = [...selectedIds, id];
    setSelectedIds(nextSel);
    if (nextSel.length === puzzle.items.length) {
      details.current.push({ topicSlug: "hifz-retention", ok: !hadMistake.current, responseMs: readEventTime() - startRef.current });
      window.setTimeout(() => {
        if (roundIdx + 1 >= puzzles.length) {
          const det = details.current;
          onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: 4500, details: det });
          return;
        }
        hadMistake.current = false;
        startRef.current = Date.now();
        setSelectedIds([]);
        setRoundIdx((r) => r + 1);
      }, 900);
    }
  }

  return (
    <div className="space-y-5 rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-[#eff6ff] px-3 py-1 text-xs font-bold text-[#1d4ed8]">📚 {puzzle.title}</span>
        <span className="text-xs font-semibold text-[#6f7c74]">{roundIdx + 1} / {puzzles.length}</span>
      </div>
      <p className="text-center text-sm font-bold text-[#0F4C3A]">{t("orderPrompt")}</p>

      {/* Ordered Slots */}
      <div className="space-y-2 rounded-2xl border-2 border-dashed border-[#D99B26]/60 bg-[#fcf9f0] p-4">
        {puzzle.items.map((item, idx) => {
          const placed = selectedIds[idx];
          return (
            <div key={item.id} className={cn("flex items-center justify-between rounded-xl px-4 py-2.5", placed ? "bg-[#ecfdf3] ring-1 ring-[#86efac]" : "bg-white/70")}>
              <span className="grid h-6 w-6 place-items-center rounded-full bg-[#0F4C3A] text-[11px] font-bold text-white">{idx + 1}</span>
              <span dir="rtl" lang="ar" className="nr-ar flex-1 px-3 text-end text-xl text-[#0F4C3A]">
                {placed ? item.label : "⋯"}
              </span>
              {placed && <Check size={16} className="text-[#16a34a]" />}
            </div>
          );
        })}
      </div>

      {/* Scrambled Pool */}
      <div className="space-y-2">
        {scrambled.map((item) => {
          const done = selectedIds.includes(item.id);
          return (
            <button
              key={item.id}
              disabled={done}
              onClick={() => tap(item.id, item.globalAyah)}
              className={cn(
                "flex w-full items-center justify-between rounded-2xl border-2 bg-white px-4 py-3 text-end transition hover:border-[#2563EB]",
                done && "opacity-30",
                shakeId === item.id && "nr-shake border-[#dc2626] bg-[#fef2f2]",
              )}
            >
              <span className="text-[11px] font-semibold text-[#7c877f]">Tap to place</span>
              <span dir="rtl" lang="ar" className="nr-ar text-2xl text-[#0F4C3A]">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ───────────────────────── MORAJAA GAME: RECITATION CHALLENGE (AI WORD ANALYSIS) ─────────────────────────

type SpeechRec = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };

export function RecitationChallengeGame({ onFinish }: { onFinish: (payload: EngineFinishPayload) => void }) {
  const { data } = useSchool();
  const { t, student } = useQg();
  const verses = useMemo(() => shuffleArr(studentMemorizedVerses(data.memorizations.filter((m) => m.studentId === student.id))).slice(0, 4), [data.memorizations, student.id]);
  const [idx, setIdx] = useState(0);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [checked, setChecked] = useState<ReturnType<typeof analyzeRecitation> | null>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const details = useRef<{ topicSlug: string; ok: boolean; responseMs: number }[]>([]);
  const verse = verses[idx];

  if (!verse) return null;

  function toggleMic() {
    if (listening) {
      try { recRef.current?.stop(); } catch { /* ignore */ }
      setListening(false);
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = "ar-SA";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let txt = "";
      for (let i = 0; i < e.results.length; i++) txt += `${e.results[i][0]?.transcript ?? ""} `;
      setTranscript(txt.trim());
    };
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  function evaluate() {
    if (listening) toggleMic();
    const res = analyzeRecitation(verse.arabic, transcript);
    setChecked(res);
    const ok = res.accuracy >= 75;
    details.current.push({ topicSlug: "morajaa-fluency", ok, responseMs: 6000 });
    if (ok) gameSfx.correct();
    else gameSfx.wrong();
  }

  function next() {
    if (idx + 1 >= verses.length) {
      const det = details.current;
      onFinish({ questionsTotal: det.length, correctCount: det.filter((d) => d.ok).length, avgResponseMs: 6000, details: det });
      return;
    }
    setIdx(idx + 1);
    setTranscript("");
    setChecked(null);
  }

  return (
    <div className="space-y-5 rounded-3xl border border-[#e3e8df] bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-[#fef3c7] px-3 py-1 text-xs font-bold text-[#92400e]">🎙️ {verse.surahName} · Ayah {verse.ayahNumber}</span>
        <span className="text-xs font-semibold text-[#6f7c74]">{idx + 1} / {verses.length}</span>
      </div>
      <p className="text-center text-xs font-semibold text-[#52665c]">{t("recitePrompt")}</p>
      <div className="rounded-2xl border border-[#e8dfc8] bg-[#fcf9f0] p-5 text-center">
        <p dir="rtl" lang="ar" className="nr-ar text-3xl leading-[2] text-[#0F4C3A]">{verse.arabic}</p>
        <p className="mt-1 text-xs text-[#7c877f]">{verse.translation}</p>
        <button onClick={() => void playQuranAudio(verse.globalNumber, verse.arabic)} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#0F4C3A] px-4 py-1.5 text-xs font-semibold text-white"><Volume2 size={13} /> {t("listen")}</button>
      </div>

      <div className="flex flex-col items-center gap-3">
        <button
          onClick={toggleMic}
          className={cn("grid h-20 w-20 place-items-center rounded-full text-white shadow-lg transition", listening ? "nr-pulse bg-[#dc2626]" : "bg-[#0F4C3A] hover:scale-105")}
        >
          {listening ? <Square size={24} /> : <Mic size={28} />}
        </button>
        <textarea
          dir="rtl"
          lang="ar"
          value={transcript}
          onChange={(e) => { setTranscript(e.target.value); setChecked(null); }}
          placeholder="اضغط على الميكروفون واتلُ الآية، أو اكتب/عدّل النص المسموع هنا…"
          className="input nr-ar min-h-20 text-end text-xl"
        />
        <div className="flex gap-2">
          <button onClick={() => setTranscript(verse.arabic)} className="rounded-xl border border-[#dfe5dc] bg-white px-3.5 py-2 text-xs font-semibold text-[#52665c]">Fill Sample Verse</button>
          <button disabled={!transcript.trim() || checked !== null} onClick={evaluate} className="rounded-xl bg-[#0D9488] px-5 py-2 text-xs font-bold text-white disabled:opacity-45">Analyze Recitation</button>
        </div>
      </div>

      {checked && (
        <div className="nr-pop rounded-2xl bg-[#f4faf7] p-4">
          <div className="flex items-center justify-between">
            <span className="font-display text-2xl text-[#0F4C3A]">{checked.accuracy}% Word Match</span>
            <span className="text-xs font-semibold text-[#52665c]">{checked.correctWords}/{checked.totalWords} words</span>
          </div>
          <p className="mt-1 text-xs text-[#4d6259]">{checked.feedback[0]}</p>
          {checked.tajweedNotes[0] && <p className="mt-1 text-[11px] text-[#9a7b43]">💡 {checked.tajweedNotes[0]}</p>}
          <div className="mt-3 flex justify-end">
            <button onClick={next} className="rounded-xl bg-[#0F4C3A] px-5 py-2 text-xs font-bold text-white">{t("next")} →</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── HIFZ GAME: COMPLETE THE SURAH (PICK MEMORIZED SURAH) ─────────────────────────

export function CompleteTheSurahGame({ difficulty, onFinish }: { difficulty: number; onFinish: (payload: EngineFinishPayload) => void }) {
  const { data } = useSchool();
  const { t, lang, student } = useQg();
  const myMems = data.memorizations.filter((m) => m.studentId === student.id);
  const memorizedNums = [...new Set(myMems.map((m) => m.surahNumber))].filter((n) => surahs.some((s) => s.number === n));
  const choices = memorizedNums.length ? memorizedNums : [1, 112, 113, 114, 108];
  const [selectedSurah, setSelectedSurah] = useState<number>(choices[0]);
  const questions = useMemo(() => buildCompleteSurahQuestions(selectedSurah, lang), [selectedSurah, lang]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-[#e2e7df]">
        <span className="text-xs font-bold text-[#0F4C3A]">📖 {t("chooseSurah")}:</span>
        <select
          value={selectedSurah}
          onChange={(e) => setSelectedSurah(Number(e.target.value))}
          className="input max-w-xs py-1.5 text-xs font-semibold"
        >
          {choices.map((n) => {
            const s = getSurah(n);
            return <option key={n} value={n}>{s.number}. {s.name} ({s.arabicName}) · {s.ayahs.length} Ayahs</option>;
          })}
          {surahs.filter((s) => !choices.includes(s.number)).slice(0, 10).map((s) => (
            <option key={s.number} value={s.number}>{s.number}. {s.name} ({s.arabicName})</option>
          ))}
        </select>
      </div>
      <QuickFireGame key={selectedSurah} questions={questions} difficulty={difficulty} onFinish={onFinish} />
    </div>
  );
}

// ───────────────────────── HIFZ GAME: CONTINUE THE AYAH (TAP OR VOICE) ─────────────────────────

export function ContinueAyahGame({ questions, difficulty, onFinish }: { questions: PlayableQuestion[]; difficulty: number; onFinish: (payload: EngineFinishPayload) => void }) {
  const { t } = useQg();
  const [inputMode, setInputMode] = useState<"tap" | "voice">("tap");
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-center gap-2">
        <button
          onClick={() => setInputMode("tap")}
          className={cn("rounded-full px-4 py-1.5 text-xs font-bold transition", inputMode === "tap" ? "bg-[#0F4C3A] text-white shadow" : "bg-white text-[#52665c] ring-1 ring-[#dfe5dc]")}
        >
          👆 {t("modeTap")}
        </button>
        <button
          onClick={() => setInputMode("voice")}
          className={cn("rounded-full px-4 py-1.5 text-xs font-bold transition", inputMode === "voice" ? "bg-[#0D9488] text-white shadow" : "bg-white text-[#52665c] ring-1 ring-[#dfe5dc]")}
        >
          🎙️ {t("modeVoice")}
        </button>
      </div>
      {inputMode === "voice"
        ? <RecitationChallengeGame onFinish={onFinish} />
        : <QuickFireGame questions={questions} difficulty={difficulty} onFinish={onFinish} />}
    </div>
  );
}
