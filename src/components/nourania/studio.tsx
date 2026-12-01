"use client";

import { useState } from "react";
import { Copy, Pencil, Play as PlayIcon, Sparkles, Trash2, X } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { cn } from "@/lib/utils";
import { GAME_TYPES, LESSONS, type GamePlan, type GameType } from "@/lib/nourania";
import { gameIcon, gameName, lessonTitle } from "@/lib/nourania-i18n";
import type { NouraniaGame } from "@/lib/types";
import { Ar, DIFFICULTIES, timeOf, useNr } from "./shared";
import type { GameConfig } from "./games";

type Play = (config: GameConfig) => void;
type Draft = { id?: number; title: string; description: string; gameType: GameType; lessonIds: number[]; items: string[]; difficulty: number; questionCount: number; objective: string; source: string; shared: boolean };
const card = "rounded-3xl border border-[#e4e8e0] bg-white p-5 shadow-sm";
const primary = "inline-flex items-center justify-center gap-2 rounded-2xl bg-forest-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-800 disabled:opacity-50";
const soft = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#dfe5dc] bg-white px-3 py-2 text-xs font-semibold text-forest-900 hover:bg-[#f4f7f1] disabled:opacity-50";
const blank = (gameType: GameType = "quiz"): Draft => ({ title: "", description: "", gameType, lessonIds: [1], items: [], difficulty: 1, questionCount: 10, objective: "", source: "manual", shared: false });

function Editor({ draft: initial, notice, onClose, onPlay }: { draft: Draft; notice?: string; onClose: () => void; onPlay: Play }) {
  const { setData } = useSchool();
  const { t, lang, items, api } = useNr();
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const bank = draft.lessonIds.flatMap((id) => items(id));
  const chosen = draft.items.filter((text) => bank.some((item) => item.text === text));
  const toggleLesson = (id: number) => setDraft({ ...draft, lessonIds: draft.lessonIds.includes(id) ? draft.lessonIds.filter((value) => value !== id) : [...draft.lessonIds, id].sort((a, b) => a - b) });
  const toggleItem = (text: string) => setDraft({ ...draft, items: chosen.includes(text) ? chosen.filter((value) => value !== text) : [...chosen, text] });
  const pool = chosen.length ? bank.filter((item) => chosen.includes(item.text)) : bank;

  async function save(submit: boolean) {
    setBusy(true);
    const { ok, data } = await api({ action: "game-save", ...draft, items: chosen, submit });
    setBusy(false);
    if (!ok) return;
    const saved = data.game as NouraniaGame;
    setData((current) => ({ ...current, nouraniaGames: [...current.nouraniaGames.filter((row) => row.id !== saved.id), saved] }));
    onClose();
  }
  return <div className="fixed inset-0 z-[65] overflow-y-auto bg-[#f7f5ee]"><div className="mx-auto max-w-4xl px-4 py-5">
    <div className="flex items-center gap-3"><button onClick={onClose} aria-label={t("close")} className="grid h-10 w-10 place-items-center rounded-full bg-white ring-1 ring-[#dfe5dc]"><X size={18} /></button><h2 className="flex-1 font-display text-2xl text-forest-950">{gameIcon(draft.gameType)} {draft.id ? t("edit") : t("studio.manual")}</h2><span className="rounded-full bg-[#eef0eb] px-3 py-1.5 text-[11px] font-semibold text-[#68746b]">{t(`studio.by.${draft.source}`)}</span></div>
    {notice && <p className="mt-4 rounded-2xl bg-[#f8efd9] px-4 py-3 text-xs text-[#7d5a1c]">{notice}</p>}
    <p className="mt-4 rounded-2xl bg-[#eef3ec] px-4 py-3 text-xs text-forest-800">{t("studio.review")} — {t("studio.intro")}</p>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <label><span className="label">{t("studio.name")}</span><input className="input" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <label><span className="label">{t("studio.type")}</span><select className="input" value={draft.gameType} onChange={(event) => setDraft({ ...draft, gameType: event.target.value as GameType })}>{GAME_TYPES.map((type) => <option key={type} value={type}>{gameIcon(type)} {gameName(lang, type)}</option>)}</select></label>
      <label className="sm:col-span-2"><span className="label">{t("studio.desc")}</span><textarea className="input min-h-16" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
      <label><span className="label">{t("difficulty")}</span><select className="input" value={draft.difficulty} onChange={(event) => setDraft({ ...draft, difficulty: Number(event.target.value) })}>{DIFFICULTIES.map((level) => <option key={level} value={level}>{t(`d${level}`)}</option>)}</select></label>
      <label><span className="label">{t("studio.count")}</span><input type="number" min={4} max={20} className="input" value={draft.questionCount} onChange={(event) => setDraft({ ...draft, questionCount: Number(event.target.value) })} /></label>
    </div>
    <p className="label mt-5">{t("studio.lessons")}</p>
    <div className="flex flex-wrap gap-1.5">{LESSONS.map((lesson) => <button key={lesson.id} title={lessonTitle(lang, lesson.id)} onClick={() => toggleLesson(lesson.id)} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", draft.lessonIds.includes(lesson.id) ? "bg-forest-900 text-white" : "bg-white text-[#66776d] ring-1 ring-[#dfe5dc]")}>{lesson.id}. {lessonTitle(lang, lesson.id)}</button>)}</div>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><p className="label !mb-0">{t("studio.pick")} · {chosen.length || bank.length} {chosen.length ? t("studio.selected") : t("items")}</p>{chosen.length > 0 && <button className={soft} onClick={() => setDraft({ ...draft, items: [] })}>{t("cancel")}</button>}</div>
    <p className="mb-2 text-[11px] text-[#7c877f]">{t("studio.pickHint")}</p>
    <div dir="rtl" className="flex max-h-72 flex-wrap gap-2 overflow-y-auto rounded-2xl border border-[#e4e8e0] bg-white p-3">{bank.map((item) => <button key={`${item.lesson}-${item.text}`} onClick={() => toggleItem(item.text)} className={cn("rounded-xl border-2 px-2.5 py-1 transition", chosen.includes(item.text) ? "border-forest-700 bg-[#e7f0e4]" : "border-transparent bg-[#f6f7f3] hover:border-[#cfd8cc]")}><Ar size={item.text.length > 5 ? 22 : 28}>{item.text}</Ar></button>)}</div>
    <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#1c4c3a]" checked={draft.shared} onChange={(event) => setDraft({ ...draft, shared: event.target.checked })} />{t("share")}</label>
    <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 border-t border-[#e6e2d6] bg-[#f7f5ee] py-4">
      <button className={soft} disabled={pool.length < 4} onClick={() => onPlay({ gameType: draft.gameType, lessonId: draft.lessonIds[0] ?? 1, pool, difficulty: draft.difficulty, count: draft.questionCount, title: draft.title || t("studio.tryIt") })}><PlayIcon size={13} />{t("studio.tryIt")}</button>
      <button className={soft} disabled={busy || !draft.title.trim() || !draft.lessonIds.length} onClick={() => save(false)}>{t("save")} · {t("st.draft")}</button>
      <button className={primary} disabled={busy || !draft.title.trim() || !draft.lessonIds.length} onClick={() => save(true)}>{t("studio.submit")}</button>
    </div>
  </div></div>;
}

export function StudioTab({ onPlay }: { onPlay: Play }) {
  const { data, setData, user } = useSchool();
  const { t, lang, items, api } = useNr();
  const [objective, setObjective] = useState("");
  const [thinking, setThinking] = useState(false);
  const [editing, setEditing] = useState<{ draft: Draft; notice?: string } | null>(null);
  const games = data.nouraniaGames.filter((game) => user.role === "admin" || game.createdBy === user.id || game.shared || game.status !== "draft").sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
  const author = (id: number | null) => data.staff.find((row) => row.userId === id)?.name ?? (id === user.id ? user.name : "—");

  async function generate() {
    setThinking(true);
    const { ok, data: result } = await api({ action: "ai-plan", objective });
    setThinking(false);
    if (!ok) return;
    const plan = result.plan as GamePlan;
    const engine = String(result.engine);
    setEditing({ draft: { ...plan, objective, source: engine === "ai" ? "ai" : "generator", shared: false }, notice: engine === "ai" ? undefined : `${t("studio.aiFallback")}${result.aiError ? ` (${String(result.aiError)})` : ""}` });
  }
  async function setStatus(game: NouraniaGame, status: string) {
    const { ok, data: result } = await api({ action: "game-status", id: game.id, status });
    if (ok) setData((current) => ({ ...current, nouraniaGames: current.nouraniaGames.map((row) => (row.id === game.id ? (result.game as NouraniaGame) : row)) }));
  }
  async function remove(game: NouraniaGame) {
    if (!window.confirm(`${t("del")}: ${game.title}?`)) return;
    const { ok } = await api({ action: "game-delete", id: game.id });
    if (ok) setData((current) => ({ ...current, nouraniaGames: current.nouraniaGames.filter((row) => row.id !== game.id) }));
  }
  const toDraft = (game: NouraniaGame, copy: boolean): Draft => ({ id: copy ? undefined : game.id, title: copy ? `${game.title} (2)` : game.title, description: game.description ?? "", gameType: game.gameType as GameType, lessonIds: game.lessonIds, items: game.items, difficulty: game.difficulty, questionCount: game.questionCount, objective: game.objective ?? "", source: copy ? "copy" : game.source, shared: copy ? false : game.shared });
  const statusTone: Record<string, string> = { draft: "bg-[#eef0eb] text-[#68746b]", pending: "bg-[#f8efd9] text-[#7d5a1c]", published: "bg-[#dff0e3] text-[#256b45]" };

  return <div className="space-y-5">
    <section className="rounded-3xl bg-forest-950 p-6 text-white">
      <h2 className="font-display text-2xl">✨ {t("tab.studio")}</h2><p className="mt-1 max-w-2xl text-sm text-white/70">{t("studio.intro")}</p>
      <label className="mt-4 block"><span className="mb-1.5 block text-xs font-semibold text-[#dec790]">{t("studio.ask")}</span><textarea value={objective} onChange={(event) => setObjective(event.target.value)} placeholder={t("studio.askPlaceholder")} className="min-h-20 w-full rounded-2xl border border-white/15 bg-white/10 p-3 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[#dec790]" /></label>
      <div className="mt-3 flex flex-wrap gap-2"><button disabled={thinking || objective.trim().length < 3} onClick={generate} className="inline-flex items-center gap-2 rounded-2xl bg-[#e2b54a] px-4 py-2.5 text-sm font-semibold text-forest-950 disabled:opacity-50"><Sparkles size={16} />{thinking ? "…" : t("studio.generate")}</button>
        <button onClick={() => setEditing({ draft: blank() })} className="rounded-2xl bg-white/10 px-4 py-2.5 text-sm font-semibold hover:bg-white/20">{t("studio.manual")}</button></div>
    </section>

    <section className={card}><h3 className="mb-3 font-display text-xl text-forest-950">{t("studio.templates")}</h3>
      <div className="flex flex-wrap gap-2">{GAME_TYPES.map((type) => <button key={type} onClick={() => setEditing({ draft: { ...blank(type), title: gameName(lang, type) } })} className="rounded-2xl border border-[#e4e8e0] bg-[#fbfcf9] px-3 py-2 text-xs font-semibold transition hover:-translate-y-0.5 hover:shadow">{gameIcon(type)} {gameName(lang, type)}</button>)}</div></section>

    <section className={card}><h3 className="mb-3 font-display text-xl text-forest-950">{t("studio.customGames")}</h3>
      {games.length === 0 ? <p className="text-sm text-[#7c877f]">{t("studio.empty")}</p> : <div className="grid gap-3 lg:grid-cols-2">{games.map((game) => { const mine = game.createdBy === user.id || user.role === "admin"; const pool = game.lessonIds.flatMap((id) => items(id)).filter((item) => !game.items.length || game.items.includes(item.text)); return <div key={game.id} className="rounded-2xl border border-[#e4e8e0] bg-[#fbfcf9] p-4">
        <div className="flex items-start gap-3"><span className="text-3xl">{gameIcon(game.gameType)}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{game.title}</p><p className="text-[11px] text-[#7c877f]">{gameName(lang, game.gameType)} · {t("lesson")} {game.lessonIds.join(", ")} · {t(`d${game.difficulty}`)} · {game.items.length || pool.length} {t("items")}</p><p className="text-[10px] text-[#9aa29b]">{author(game.createdBy)} · {t(`studio.by.${game.source}`)}{game.shared ? ` · ${t("shared")}` : ""}</p></div>
          <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold", statusTone[game.status])}>{t(`st.${game.status}`)}</span></div>
        {game.description && <p className="mt-2 text-xs leading-5 text-[#66776d]">{game.description}</p>}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button className={soft} disabled={pool.length < 4} onClick={() => onPlay({ gameType: game.gameType as GameType, lessonId: game.lessonIds[0], pool, difficulty: game.difficulty, count: game.questionCount, title: game.title })}><PlayIcon size={12} />{t("studio.tryIt")}</button>
          {mine && <button className={soft} onClick={() => setEditing({ draft: toDraft(game, false) })}><Pencil size={12} />{t("edit")}</button>}
          <button className={soft} onClick={() => setEditing({ draft: toDraft(game, true) })}><Copy size={12} />{t("duplicate")}</button>
          {game.status === "draft" && mine && <button className={soft} onClick={() => setStatus(game, "pending")}>{t("studio.submit")}</button>}
          {game.status === "pending" && <button className={cn(soft, "!border-[#2f8a57] !bg-[#e9f6ec] !text-[#256b45]")} onClick={() => setStatus(game, "published")}>✓ {t("studio.publish")}</button>}
          {game.status !== "draft" && <button className={soft} onClick={() => setStatus(game, "draft")}>{t("studio.sendBack")}</button>}
          {mine && <button className={cn(soft, "text-[#a74c3e]")} aria-label={t("del")} onClick={() => remove(game)}><Trash2 size={12} /></button>}
        </div>
      </div>; })}</div>}
    </section>
    {editing && <Editor draft={editing.draft} notice={editing.notice} onClose={() => setEditing(null)} onPlay={onPlay} />}
  </div>;
}
