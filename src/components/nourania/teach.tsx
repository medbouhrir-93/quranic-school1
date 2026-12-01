"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Mic, Printer, ShieldCheck, Square, Trash2, X } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { cn, formatDate } from "@/lib/utils";
import { GAME_TYPES, LESSONS, getLesson, levelOf, type Item } from "@/lib/nourania";
import { gameName, lessonGoal, lessonTitle } from "@/lib/nourania-i18n";
import { SKILL_KEYS, mixups, recommendations, skillMastery, weakItems, xpOf } from "@/lib/nourania-stats";
import type { NouraniaAssignment, NouraniaProgress, NouraniaReview, Student } from "@/lib/types";
import { Ar, DIFFICULTIES, ListenButton, timeOf, useNr } from "./shared";

const card = "rounded-3xl border border-[#e4e8e0] bg-white p-5 shadow-sm";
const primary = "inline-flex items-center justify-center gap-2 rounded-2xl bg-forest-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-800 disabled:opacity-50";
const soft = "inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe5dc] bg-white px-3 py-2 text-xs font-semibold text-forest-900 hover:bg-[#f4f7f1] disabled:opacity-50";

// ───────────────────────── Content review ─────────────────────────
function ReviewPanel({ lessonId, onClose }: { lessonId: number; onClose: () => void }) {
  const { data, setData, toast } = useSchool();
  const { t, lang, api, voiceOf } = useNr();
  const review = data.nouraniaReviews.find((row) => row.lessonId === lessonId);
  const [hidden, setHidden] = useState<string[]>(review?.hidden ?? []);
  const [note, setNote] = useState(review?.note ?? "");
  const [recording, setRecording] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const all = getLesson(lessonId).items;
  const recorded = new Set(data.nouraniaAudio.map((row) => row.item));

  async function save(status: "approved" | "pending") {
    setBusy(true);
    const { ok, data: result } = await api({ action: "review", lessonId, status, hidden, note });
    setBusy(false);
    if (!ok) return;
    const saved = result.review as NouraniaReview;
    setData((current) => ({ ...current, nouraniaReviews: [...current.nouraniaReviews.filter((row) => row.lessonId !== lessonId), saved] }));
    toast(status === "approved" ? t("teach.approved") : t("st.pending"), `${t("lesson")} ${lessonId} · ${lessonTitle(lang, lessonId)}`);
    if (status === "approved") onClose();
  }
  async function toggleRecording(item: Item) {
    if (recording === item.text && recorder.current) { recorder.current.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      media.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      media.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(null);
        const blob = new Blob(chunks, { type: media.mimeType || "audio/webm" });
        const audioData = await new Promise<string>((resolve) => { const reader = new FileReader(); reader.onloadend = () => resolve(String(reader.result).split(",")[1] ?? ""); reader.readAsDataURL(blob); });
        const { ok } = await api({ action: "audio-save", item: item.text, audioData, mime: blob.type });
        if (ok) setData((current) => ({ ...current, nouraniaAudio: [...current.nouraniaAudio.filter((row) => row.item !== item.text), { item: item.text, recordedBy: null }] }));
      };
      media.start();
      recorder.current = media;
      setRecording(item.text);
      window.setTimeout(() => { if (media.state === "recording") media.stop(); }, 8000);
    } catch { toast(t("mic.denied"), "", "error"); }
  }
  async function removeRecording(item: Item) {
    const { ok } = await api({ action: "audio-delete", item: item.text });
    if (ok) setData((current) => ({ ...current, nouraniaAudio: current.nouraniaAudio.filter((row) => row.item !== item.text) }));
  }
  return <div className="fixed inset-0 z-[70] overflow-y-auto bg-[#f7f5ee]"><div className="mx-auto max-w-5xl px-4 py-5">
    <div className="flex items-start gap-3"><button onClick={onClose} aria-label={t("close")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white ring-1 ring-[#dfe5dc]"><X size={18} /></button>
      <div className="flex-1"><p className="text-xs font-semibold uppercase tracking-widest text-[#9a7b43]">{t("teach.review")} · {t("lesson")} {lessonId}</p><h2 className="font-display text-2xl text-forest-950">{lessonTitle(lang, lessonId)}</h2><p className="text-sm text-[#66776d]">{t("objective")}: {lessonGoal(lang, lessonId)}</p></div>
      <span className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", review?.status === "approved" ? "bg-[#dff0e3] text-[#256b45]" : "bg-[#fbeae6] text-[#a74c3e]")}>{review?.status === "approved" ? t("teach.approved") : t("teach.notReviewed")}</span></div>
    <p className="mt-4 rounded-2xl bg-[#f8efd9] px-4 py-3 text-xs leading-5 text-[#7d5a1c]">{t("teach.reviewIntro")}</p>
    <p className="mt-3 text-[11px] text-[#7c877f]">{all.length - hidden.length} {t("items")}{hidden.length ? ` · ${hidden.length} ${t("teach.removed")}` : ""}</p>
    <div dir="rtl" className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{all.map((item) => { const off = hidden.includes(item.text); const voice = voiceOf(item); return <div key={item.text} className={cn("flex items-center gap-2 rounded-2xl border bg-white p-2.5", off ? "border-dashed border-[#d9d6c8] opacity-45" : "border-[#e2e6de]")}>
      <span className="min-w-[72px] text-center"><Ar size={item.text.length > 5 ? 30 : 40}>{item.text}</Ar></span>
      <span dir="ltr" className="min-w-0 flex-1 text-start"><span className="block truncate text-xs font-semibold text-forest-900">{item.translit}{item.meaning ? ` · ${item.meaning}` : ""}</span><span className="block truncate text-[10px] text-[#9aa29b]">{item.ref ? `${t("teach.sourceQuran")} ${item.ref}` : t("teach.sourceRule")}</span><span className={cn("block text-[10px]", voice === "teacher" ? "text-[#256b45]" : voice === "none" ? "text-[#a74c3e]" : "text-[#7c877f]")}>🔊 {t(`voice.${voice}`).split(".")[0]}</span></span>
      <span dir="ltr" className="flex shrink-0 items-center gap-1">
        <ListenButton item={item} className="!px-2 !py-2" />
        <button title={t("teach.record")} onClick={() => toggleRecording(item)} className={cn("grid h-8 w-8 place-items-center rounded-full", recording === item.text ? "nr-pulse bg-[#c9543f] text-white" : "bg-[#f1f3ee] text-forest-800 hover:bg-[#e3e9df]")}>{recording === item.text ? <Square size={13} /> : <Mic size={14} />}</button>
        {recorded.has(item.text) && <button title={t("teach.removeRec")} onClick={() => removeRecording(item)} className="grid h-8 w-8 place-items-center rounded-full bg-[#f1f3ee] text-[#a74c3e] hover:bg-[#fbeae6]"><Trash2 size={13} /></button>}
        <button title={off ? t("teach.show") : t("teach.hide")} onClick={() => setHidden(off ? hidden.filter((text) => text !== item.text) : [...hidden, item.text])} className={cn("grid h-8 w-8 place-items-center rounded-full", off ? "bg-[#dff0e3] text-[#256b45]" : "bg-[#f1f3ee] text-[#7c877f] hover:bg-[#fbeae6] hover:text-[#a74c3e]")}>{off ? <Check size={14} /> : <X size={14} />}</button>
      </span>
    </div>; })}</div>
    <label className="mt-5 block"><span className="label">{t("teach.note")}</span><textarea className="input min-h-20" value={note} onChange={(event) => setNote(event.target.value)} /></label>
    <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 border-t border-[#e6e2d6] bg-[#f7f5ee] py-4">
      {review?.status === "approved" && <button disabled={busy} className={soft} onClick={() => save("pending")}>{t("unapprove")}</button>}
      <button disabled={busy} className={primary} onClick={() => save("approved")}><ShieldCheck size={16} />{t("teach.approveLesson")}</button>
    </div>
  </div></div>;
}

// ───────────────────────── Progress report ─────────────────────────
function Report({ student, onClose }: { student: Student; onClose: () => void }) {
  const { data } = useSchool();
  const { t, lang } = useNr();
  const rows = data.nouraniaProgress.filter((row) => row.studentId === student.id).sort((a, b) => a.lessonId - b.lessonId);
  const results = data.nouraniaResults.filter((row) => row.studentId === student.id && row.total > 0);
  const mastery = skillMastery(data.nouraniaMastery, student.id);
  const weak = weakItems(data.nouraniaMastery, student.id, 16);
  const confusions = mixups(data.nouraniaResults, student.id);
  const next = recommendations(data.nouraniaMastery, student.id);
  const xp = xpOf(data.nouraniaResults, student.id);
  return <div className="nr-report fixed inset-0 z-[80] overflow-y-auto bg-white"><div className="mx-auto max-w-3xl px-6 py-6 text-forest-950">
    <div className="nr-no-print mb-4 flex justify-end gap-2"><button className={soft} onClick={() => window.print()}><Printer size={14} />{t("teach.print")}</button><button className={soft} onClick={onClose}><X size={14} />{t("close")}</button></div>
    <p className="text-xs font-semibold uppercase tracking-widest text-[#9a7b43]">{t("title")} · {t("teach.report")}</p>
    <h2 className="font-display text-3xl">{student.name}</h2>
    <p className="text-sm text-[#66776d]">{formatDate(new Date().toISOString(), { day: "numeric", month: "long", year: "numeric" })} · {t("level")} {levelOf(xp).level} · {xp} {t("xp")} · {results.length} {t("teach.games")}</p>
    <h3 className="mt-6 text-sm font-bold">{t("tab.learn")}</h3>
    <table className="mt-2 w-full text-start text-xs"><tbody>{rows.map((row) => <tr key={row.id} className="border-b border-[#edf0e9]"><td className="py-1.5 pe-2 font-semibold">{row.lessonId}</td><td className="py-1.5 pe-2">{lessonTitle(lang, row.lessonId)}</td><td className="py-1.5 pe-2">{t(`st.${row.status}`)}</td><td className="py-1.5 pe-2">{row.attempts ? `${row.bestScore}%` : "—"}</td><td className="py-1.5">{row.gamesPassed.length}/3</td></tr>)}</tbody></table>
    <h3 className="mt-6 text-sm font-bold">{t("progress.mastery")}</h3>
    <div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-2 text-xs">{SKILL_KEYS.map((key) => <p key={key} className="flex justify-between border-b border-[#edf0e9] py-1"><span>{t(`sk.${key}`)}</span><span className="font-semibold">{mastery[key].pct === null ? t("progress.notStarted") : `${mastery[key].pct}% (${mastery[key].correct + mastery[key].wrong})`}</span></p>)}</div>
    <h3 className="mt-6 text-sm font-bold">{t("progress.weak")}</h3>
    {weak.length === 0 ? <p className="mt-1 text-xs text-[#7c877f]">{t("progress.noWeak")}</p> : <div dir="rtl" className="mt-2 flex flex-wrap gap-2">{weak.map((entry, index) => <span key={index} className="rounded-xl border border-[#e2e6de] px-2 py-1"><Ar size={24}>{entry.item.text}</Ar> <span dir="ltr" className="text-[10px] text-[#a74c3e]">{entry.spoken ? "🎙 " : ""}{entry.pct}%</span></span>)}</div>}
    {confusions.length > 0 && <><h3 className="mt-6 text-sm font-bold">{t("tutor.mixups")}</h3><p dir="rtl" className="mt-1 text-sm">{confusions.map((entry) => `${entry.expected} ← ${entry.heardAs} (×${entry.count})`).join(" ، ")}</p></>}
    <h3 className="mt-6 text-sm font-bold">{t("progress.recommended")}</h3>
    {next.length === 0 ? <p className="mt-1 text-xs text-[#7c877f]">{t("tutor.noWeak")}</p> : <ul className="mt-1 list-disc ps-5 text-xs">{next.map((entry, index) => <li key={index}>{t("lesson")} {entry.lessonId} · {gameName(lang, entry.gameType)} · {t(`sk.${entry.skill}`)}</li>)}</ul>}
    <p className="mt-8 text-[10px] text-[#9aa29b]">{t("mic.limit")}</p>
  </div></div>;
}

// ───────────────────────── Teacher tab ─────────────────────────
export function TeachTab() {
  const { data, setData } = useSchool();
  const { t, lang, api, approved } = useNr();
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [report, setReport] = useState<Student | null>(null);
  const [classId, setClassId] = useState(0);
  const [cell, setCell] = useState<{ studentId: number; lessonId: number } | null>(null);
  const [form, setForm] = useState({ target: "", lessonId: 1, game: "", difficulty: 1, dueDate: "", note: "" });
  const students = data.students.filter((row) => row.status === "active" && (!classId || row.classId === classId)).sort((a, b) => a.name.localeCompare(b.name));
  const pendingReviews = LESSONS.filter((lesson) => !approved(lesson.id)).length;
  const publishedGames = data.nouraniaGames.filter((game) => game.status === "published");
  const progressOf = useMemo(() => { const map = new Map<number, NouraniaProgress[]>(); for (const row of data.nouraniaProgress) map.set(row.studentId, [...(map.get(row.studentId) ?? []), row]); return map; }, [data.nouraniaProgress]);

  async function enrol(studentIds: number[], enrolled: boolean) {
    const { ok, data: result } = await api({ action: "enrol", studentIds, enrolled });
    if (ok) setData((current) => ({ ...current, nouraniaProgress: [...current.nouraniaProgress.filter((row) => !studentIds.includes(row.studentId)), ...((result.progress as NouraniaProgress[]) ?? [])] }));
  }
  async function setStatus(status: string) {
    if (!cell) return;
    const { ok, data: result } = await api({ action: "progress", ...cell, status });
    if (ok) { const changed = result.progress as NouraniaProgress[]; setData((current) => ({ ...current, nouraniaProgress: current.nouraniaProgress.map((row) => changed.find((item) => item.id === row.id) ?? row) })); setCell(null); }
  }
  async function assign() {
    const [kind, id] = form.target.split(":");
    if (!id) return;
    const custom = form.game.startsWith("g:") ? Number(form.game.slice(2)) : null;
    const game = custom ? publishedGames.find((row) => row.id === custom) : undefined;
    const { ok, data: result } = await api({ action: "assign", [kind === "c" ? "classId" : "studentId"]: Number(id), lessonId: game?.lessonIds[0] ?? form.lessonId, gameType: game?.gameType ?? form.game, gameId: custom, difficulty: game?.difficulty ?? form.difficulty, dueDate: form.dueDate, note: form.note });
    if (ok) { setData((current) => ({ ...current, nouraniaAssignments: [...current.nouraniaAssignments, result.assignment as NouraniaAssignment] })); setForm({ ...form, note: "" }); }
  }
  async function removeAssignment(id: number) {
    const { ok } = await api({ action: "assign-delete", id });
    if (ok) setData((current) => ({ ...current, nouraniaAssignments: current.nouraniaAssignments.filter((row) => row.id !== id) }));
  }
  const tone: Record<string, string> = { done: "bg-[#2f8a57] text-white", open: "bg-[#e2b54a] text-forest-950", locked: "bg-[#e9ece5] text-[#9aa29b]" };

  return <div className="space-y-5">
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-xl text-forest-950">🛡️ {t("teach.review")}</h3>{pendingReviews > 0 && <span className="rounded-full bg-[#fbeae6] px-3 py-1.5 text-xs font-semibold text-[#a74c3e]">{pendingReviews} {t("teach.pendingCount")}</span>}</div>
      <p className="mt-1 max-w-3xl text-xs leading-5 text-[#7c877f]">{t("teach.reviewIntro")}</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{LESSONS.map((lesson) => { const review = data.nouraniaReviews.find((row) => row.lessonId === lesson.id); const ok = review?.status === "approved"; return <button key={lesson.id} onClick={() => setReviewing(lesson.id)} className={cn("flex items-center gap-3 rounded-2xl border p-3 text-start transition hover:shadow-md", ok ? "border-[#bfdcc6] bg-[#f1f8f2]" : "border-[#f0d6cf] bg-[#fdf6f3]")}>
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-bold", ok ? "bg-[#2f8a57] text-white" : "bg-white text-[#a74c3e] ring-1 ring-[#f0d6cf]")}>{ok ? <Check size={16} /> : lesson.id}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{lesson.id}. {lessonTitle(lang, lesson.id)}</span><span className="block text-[11px] text-[#7c877f]">{lesson.items.length - (review?.hidden.length ?? 0)} {t("items")} · {ok ? `${t("teach.approved")}${review?.reviewedAt ? ` ${formatDate(review.reviewedAt)}` : ""}` : t("teach.notReviewed")}</span></span>
      </button>; })}</div>
    </section>

    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-display text-xl text-forest-950">👥 {t("teach.students")}</h3><p className="text-[11px] text-[#7c877f]">{t("teach.tapLesson")}</p></div>
        <select className="input max-w-xs" value={classId} onChange={(event) => setClassId(Number(event.target.value))}><option value={0}>{t("teach.allClasses")}</option>{data.classes.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></div>
      <div className="scroll-thin overflow-x-auto"><table className="w-full min-w-[820px] text-start text-xs">
        <thead><tr className="border-b border-[#e4e8e0] text-[10px] uppercase tracking-wide text-[#929b93]"><th className="pb-2 pe-3 text-start">{t("student")}</th><th className="pb-2 pe-3 text-start">{t("tab.learn")} 1–17</th><th className="pb-2 pe-3 text-start">{t("xp")}</th><th className="pb-2 pe-3 text-start">{t("progress.weak")}</th><th className="pb-2 pe-3 text-start">{t("teach.lastPlayed")}</th><th className="pb-2" /></tr></thead>
        <tbody>{students.map((student) => { const rows = (progressOf.get(student.id) ?? []).sort((a, b) => a.lessonId - b.lessonId); const mastery = skillMastery(data.nouraniaMastery, student.id); const weakest = SKILL_KEYS.filter((key) => mastery[key].pct !== null && (mastery[key].pct ?? 100) < 70).sort((a, b) => (mastery[a].pct ?? 0) - (mastery[b].pct ?? 0)).slice(0, 2); const last = data.nouraniaResults.filter((row) => row.studentId === student.id).sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt))[0];
          return <tr key={student.id} className="border-b border-[#edf0e9] align-middle last:border-0">
            <td className="py-2.5 pe-3"><p className="font-semibold">{student.name}</p><p className="text-[10px] text-[#929b93]">{data.classes.find((row) => row.id === student.classId)?.name} · {student.age}</p></td>
            <td className="py-2.5 pe-3">{rows.length ? <div dir="ltr" className="flex gap-0.5">{rows.map((row) => <button key={row.id} title={`${row.lessonId}. ${lessonTitle(lang, row.lessonId)} — ${t(`st.${row.status}`)}`} onClick={() => setCell(cell?.studentId === student.id && cell.lessonId === row.lessonId ? null : { studentId: student.id, lessonId: row.lessonId })} className={cn("grid h-6 w-6 place-items-center rounded-md text-[9px] font-bold transition hover:scale-110", tone[row.status], cell?.studentId === student.id && cell.lessonId === row.lessonId && "ring-2 ring-forest-900 ring-offset-1")}>{row.lessonId}</button>)}</div> : <span className="text-[#9aa29b]">{t("st.none")}</span>}
              {cell?.studentId === student.id && <div className="nr-rise mt-2 flex flex-wrap items-center gap-1.5"><span className="text-[11px] font-semibold">{t("lesson")} {cell.lessonId}:</span><button className={soft} onClick={() => setStatus("open")}>{t("teach.unlock")}</button><button className={soft} onClick={() => setStatus("locked")}>{t("teach.lock")}</button><button className={soft} onClick={() => setStatus("done")}>{t("teach.markDone")}</button></div>}</td>
            <td className="py-2.5 pe-3 font-semibold text-[#7d5a1c]">{rows.length ? xpOf(data.nouraniaResults, student.id) : "—"}</td>
            <td className="py-2.5 pe-3">{weakest.length ? weakest.map((key) => <span key={key} className="me-1 rounded-full bg-[#fbeae6] px-2 py-0.5 text-[10px] font-semibold text-[#a74c3e]">{t(`sk.${key}`)} {mastery[key].pct}%</span>) : <span className="text-[#9aa29b]">—</span>}</td>
            <td className="py-2.5 pe-3 text-[#7c877f]">{last ? formatDate(last.createdAt, { day: "numeric", month: "short" }) : t("teach.never")}</td>
            <td className="py-2.5 text-end"><div className="flex justify-end gap-1.5">{rows.length ? <><button className={soft} onClick={() => setReport(student)}>{t("teach.report")}</button><button className={cn(soft, "text-[#a74c3e]")} title={t("teach.unenrol")} onClick={() => { if (window.confirm(`${t("teach.unenrol")}: ${student.name}?`)) void enrol([student.id], false); }}><X size={13} /></button></> : <button className={primary} onClick={() => enrol([student.id], true)}>{t("enrol")}</button>}</div></td>
          </tr>; })}</tbody>
      </table></div>
    </section>

    <section className={card}>
      <h3 className="font-display text-xl text-forest-950">📌 {t("teach.assignments")}</h3>
      <div className="mt-3 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="lg:col-span-2"><span className="label">{t("student")} / {t("klass")}</span><select className="input" value={form.target} onChange={(event) => setForm({ ...form, target: event.target.value })}><option value="">—</option><optgroup label={t("klass")}>{data.classes.map((row) => <option key={row.id} value={`c:${row.id}`}>{t("teach.wholeClass")}: {row.name}</option>)}</optgroup><optgroup label={t("student")}>{data.students.filter((row) => progressOf.has(row.id)).map((row) => <option key={row.id} value={`s:${row.id}`}>{row.name}</option>)}</optgroup></select></label>
        <label><span className="label">{t("lesson")}</span><select className="input" disabled={form.game.startsWith("g:")} value={form.lessonId} onChange={(event) => setForm({ ...form, lessonId: Number(event.target.value) })}>{LESSONS.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.id}. {lessonTitle(lang, lesson.id)}</option>)}</select></label>
        <label><span className="label">{t("studio.type")}</span><select className="input" value={form.game} onChange={(event) => setForm({ ...form, game: event.target.value })}><option value="">{t("teach.anyGame")}</option>{GAME_TYPES.map((type) => <option key={type} value={type}>{gameName(lang, type)}</option>)}{publishedGames.length > 0 && <optgroup label={t("studio.customGames")}>{publishedGames.map((game) => <option key={game.id} value={`g:${game.id}`}>{game.title}</option>)}</optgroup>}</select></label>
        <label><span className="label">{t("difficulty")}</span><select className="input" disabled={form.game.startsWith("g:")} value={form.difficulty} onChange={(event) => setForm({ ...form, difficulty: Number(event.target.value) })}>{DIFFICULTIES.map((level) => <option key={level} value={level}>{t(`d${level}`)}</option>)}</select></label>
        <label><span className="label">{t("teach.due")}</span><input type="date" className="input" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label>
        <label className="sm:col-span-2 lg:col-span-5"><span className="label">{t("teach.note")}</span><input className="input" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></label>
        <button disabled={!form.target} className={primary} onClick={assign}>{t("teach.assign")}</button>
      </div>
      {data.nouraniaAssignments.length === 0 ? <p className="mt-4 text-sm text-[#7c877f]">{t("teach.noAssignments")}</p> : <ul className="mt-4 divide-y divide-[#edf0e9]">{[...data.nouraniaAssignments].sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt)).map((row) => {
        const targets = row.studentId ? data.students.filter((student) => student.id === row.studentId) : data.students.filter((student) => student.classId === row.classId && progressOf.has(student.id));
        const finished = targets.filter((student) => data.nouraniaResults.some((result) => result.studentId === student.id && result.lessonId === row.lessonId && (!row.gameType || result.gameType === row.gameType) && timeOf(result.createdAt) >= timeOf(row.createdAt))).length;
        const game = row.gameId ? data.nouraniaGames.find((item) => item.id === row.gameId) : undefined;
        return <li key={row.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm"><span className="min-w-0 flex-1"><span className="block font-semibold">{row.studentId ? targets[0]?.name : `${t("teach.wholeClass")}: ${data.classes.find((item) => item.id === row.classId)?.name ?? ""}`}</span><span className="block text-[11px] text-[#7c877f]">{game?.title ?? `${t("lesson")} ${row.lessonId} · ${row.gameType ? gameName(lang, row.gameType) : t("teach.anyGame")}`} · {t(`d${row.difficulty}`)}{row.dueDate ? ` · ${t("teach.due")} ${row.dueDate}` : ""}{row.note ? ` · ${row.note}` : ""}</span></span>
          <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", finished === targets.length && targets.length ? "bg-[#dff0e3] text-[#256b45]" : "bg-[#f8efd9] text-[#7d5a1c]")}>{finished}/{targets.length} ✓</span>
          <button aria-label={t("del")} onClick={() => removeAssignment(row.id)} className="rounded-md p-1.5 text-[#9aa29b] hover:bg-[#fbeae6] hover:text-[#a74c3e]"><Trash2 size={14} /></button></li>;
      })}</ul>}
    </section>
    {reviewing && <ReviewPanel lessonId={reviewing} onClose={() => setReviewing(null)} />}
    {report && <Report student={report} onClose={() => setReport(null)} />}
  </div>;
}
