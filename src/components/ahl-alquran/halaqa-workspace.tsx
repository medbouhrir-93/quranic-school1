"use client";

import { completionPercent } from "@/lib/school-progress";

import { FormEvent, useState } from "react";
import {
  Archive,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  History,
  LoaderCircle,
  MessageSquare,
  Presentation,
  Plus,
  RotateCcw,
  Trash2,
  UserCog,
  Users,
} from "lucide-react";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { aqFormatDate, aqt, aqToday } from "@/lib/ahl-alquran/i18n";
import {
  AQ_SURAHS,
  type AqData,
  type AqEvaluation,
  type AqHalaqa,
  type AqLang,
  type AqProgress,
  type AqTask,
  type AqUser,
} from "@/lib/ahl-alquran/types";
import { cn, formatNumber, initials } from "@/lib/utils";
import { AqModal } from "./modals";
import { HalaqaWhiteboard } from "./halaqa-whiteboard";

type WsTab = "members" | "attendance" | "progress" | "evaluations" | "tasks";

export function HalaqaWorkspace({
  halaqa,
  user,
  data,
  lang,
  canManage,
  onBack,
  onData,
  notify,
  onEditHalaqa,
  onManageStudents,
  onManageTeachers,
  onArchiveToggle,
  onInspectStudent,
}: {
  halaqa: AqHalaqa;
  user: AqUser;
  data: AqData;
  lang: AqLang;
  canManage: boolean;
  onBack: () => void;
  onData: (next: AqData) => void;
  notify: (msg: string, isError?: boolean) => void;
  onEditHalaqa: () => void;
  onManageStudents: () => void;
  onManageTeachers: () => void;
  onArchiveToggle: () => void;
  onInspectStudent: (s: AqUser) => void;
}) {
  const t = (k: string, v?: Record<string, string | number>) => aqt(lang, k, v);
  const isRtl = lang === "ar";
  const canTeach = user.role === "admin" || user.role === "teacher";

  const [tab, setTab] = useState<WsTab>(user.role === "student" ? "tasks" : "members");
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);

  const teacherIds = new Set(
    data.halaqaTeachers.filter((ht) => ht.halaqaId === halaqa.id).map((ht) => ht.teacherId),
  );
  const teachers = data.teachers.filter((tc) => teacherIds.has(tc.id));

  const activeStudentIds = new Set(
    data.enrollments
      .filter((e) => e.halaqaId === halaqa.id && e.status === "active")
      .map((e) => e.studentId),
  );
  const students = data.students.filter((s) => activeStudentIds.has(s.id));

  const hAttendance = data.attendance.filter((a) => a.halaqaId === halaqa.id);
  const hProgress = data.progress.filter((p) => p.halaqaId === halaqa.id);
  const hEvaluations = data.evaluations.filter((ev) => ev.halaqaId === halaqa.id);
  const hTasks = data.tasks.filter((tk) => tk.halaqaId === halaqa.id);

  // ── Attendance State ──
  const [attDate, setAttDate] = useState(aqToday());
  // Derive the register from current server data; keep only user edits in state.
  // A date/halaqa switch discards edits from the previous register.
  type AttendanceDraft = Record<number, { status: string; note: string }>;
  const attKey = `${halaqa.id}:${attDate}`;
  const [attEdits, setAttEdits] = useState<{ key: string; values: AttendanceDraft }>({ key: "", values: {} });
  const [savingAtt, setSavingAtt] = useState(false);
  const attDefaults: AttendanceDraft = {};
  for (const student of students) {
    const found = hAttendance.find((a) => a.studentId === student.id && a.date === attDate);
    attDefaults[student.id] = { status: found?.status ?? "present", note: found?.note ?? "" };
  }
  const attDraft: AttendanceDraft = attEdits.key === attKey
    ? { ...attDefaults, ...attEdits.values }
    : attDefaults;
  const setAttDraft = (next: AttendanceDraft | ((current: AttendanceDraft) => AttendanceDraft)) => {
    setAttEdits((previous) => {
      const current = previous.key === attKey ? { ...attDefaults, ...previous.values } : attDefaults;
      return { key: attKey, values: typeof next === "function" ? next(current) : next };
    });
  };

  // ── Progress Modal State ──
  const [progOpen, setProgOpen] = useState(false);
  const [editingProg, setEditingProg] = useState<AqProgress | null>(null);
  const [pStudentId, setPStudentId] = useState<number>(0);
  const [pType, setPType] = useState("hifz");
  const [pSurah, setPSurah] = useState("البقرة");
  const [pFrom, setPFrom] = useState(1);
  const [pTo, setPTo] = useState(10);
  const [pPages, setPPages] = useState(1);
  const [pRating, setPRating] = useState("good");
  const [pDate, setPDate] = useState(aqToday());
  const [pNotes, setPNotes] = useState("");
  const [savingForm, setSavingForm] = useState(false);

  function openProgressModal(row?: AqProgress) {
    setEditingProg(row ?? null);
    setPStudentId(row?.studentId ?? students[0]?.id ?? 0);
    setPType(row?.type ?? "hifz");
    setPSurah(row?.surah ?? (lang === "ar" ? "البقرة" : "Al-Baqarah"));
    setPFrom(row?.fromAyah ?? 1);
    setPTo(row?.toAyah ?? 10);
    setPPages(row?.pages ?? 1);
    setPRating(row?.rating ?? "good");
    setPDate(row?.date ?? aqToday());
    setPNotes(row?.notes ?? "");
    setProgOpen(true);
  }

  // ── Evaluation Modal State ──
  const [evalOpen, setEvalOpen] = useState(false);
  const [editingEval, setEditingEval] = useState<AqEvaluation | null>(null);
  const [eStudentId, setEStudentId] = useState<number>(0);
  const [ePassage, setEPassage] = useState("");
  const [eScore, setEScore] = useState(90);
  const [eRating, setERating] = useState("excellent");
  const [eFeedback, setEFeedback] = useState("");
  const [eDate, setEDate] = useState(aqToday());

  function openEvalModal(row?: AqEvaluation) {
    setEditingEval(row ?? null);
    setEStudentId(row?.studentId ?? students[0]?.id ?? 0);
    setEPassage(row?.passage ?? "");
    setEScore(row?.score ?? 90);
    setERating(row?.rating ?? "excellent");
    setEFeedback(row?.feedback ?? "");
    setEDate(row?.date ?? aqToday());
    setEvalOpen(true);
  }

  // ── Task Modal State ──
  const [taskOpen, setTaskOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<AqTask | null>(null);
  const [tTarget, setTTarget] = useState<string>("all");
  const [tType, setTType] = useState("hifz");
  const [tTitle, setTTitle] = useState("");
  const [tPassage, setTPassage] = useState("");
  const [tDue, setTDue] = useState(aqToday(3));
  const [tInstructions, setTInstructions] = useState("");

  function openTaskModal(row?: AqTask) {
    setEditingTask(row ?? null);
    setTTarget(row ? String(row.studentId) : students.length > 1 ? "all" : String(students[0]?.id ?? ""));
    setTType(row?.type ?? "hifz");
    setTTitle(row?.title ?? "");
    setTPassage(row?.passage ?? "");
    setTDue(row?.dueDate ?? aqToday(3));
    setTInstructions(row?.instructions ?? "");
    setTaskOpen(true);
  }

  const studentName = (id: number) => data.students.find((s) => s.id === id)?.name ?? `#${id}`;
  const teacherName = (id: number | null) =>
    id ? data.teachers.find((tc) => tc.id === id)?.name ?? "—" : "—";

  async function saveAttendance() {
    if (!students.length) return;
    setSavingAtt(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/records", {
        method: "POST",
        body: JSON.stringify({
          kind: "attendance",
          halaqaId: halaqa.id,
          date: attDate,
          entries: students.map((s) => ({
            studentId: s.id,
            status: attDraft[s.id]?.status ?? "present",
            note: attDraft[s.id]?.note ?? "",
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setSavingAtt(false);
    }
  }

  async function submitProgress(e: FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/records", {
        method: editingProg ? "PATCH" : "POST",
        body: JSON.stringify({
          kind: "progress",
          ...(editingProg ? { id: editingProg.id } : { halaqaId: halaqa.id, studentId: pStudentId }),
          type: pType,
          surah: pSurah,
          fromAyah: pFrom,
          toAyah: pTo,
          pages: pPages,
          rating: pRating,
          date: pDate,
          notes: pNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      setProgOpen(false);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setSavingForm(false);
    }
  }

  async function submitEvaluation(e: FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/records", {
        method: editingEval ? "PATCH" : "POST",
        body: JSON.stringify({
          kind: "evaluation",
          ...(editingEval ? { id: editingEval.id } : { halaqaId: halaqa.id, studentId: eStudentId }),
          passage: ePassage,
          score: eScore,
          rating: eRating,
          feedback: eFeedback,
          date: eDate,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      setEvalOpen(false);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setSavingForm(false);
    }
  }

  async function submitTask(e: FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/records", {
        method: editingTask ? "PATCH" : "POST",
        body: JSON.stringify({
          kind: "task",
          ...(editingTask
            ? { id: editingTask.id }
            : {
                halaqaId: halaqa.id,
                target: tTarget === "all" ? "all" : "single",
                studentId: tTarget === "all" ? undefined : Number(tTarget),
              }),
          type: tType,
          title: tTitle,
          passage: tPassage,
          dueDate: tDue || null,
          instructions: tInstructions,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      setTaskOpen(false);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setSavingForm(false);
    }
  }

  async function toggleTaskStatus(task: AqTask) {
    const nextStatus = task.status === "completed" ? "pending" : "completed";
    // Optimistic update
    onData({
      ...data,
      tasks: data.tasks.map((tk) => (tk.id === task.id ? { ...tk, status: nextStatus } : tk)),
    });
    try {
      const res = await aqFetch("/api/ahl-alquran/records", {
        method: "PATCH",
        body: JSON.stringify({ kind: "task", id: task.id, status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    }
  }

  async function deleteRecord(kind: string, id: number) {
    try {
      const res = await aqFetch(`/api/ahl-alquran/records?kind=${kind}&id=${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      notify(t("common.deleted"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    }
  }

  const tabs: { id: WsTab; label: string; icon: typeof Users; count: number; show: boolean }[] = [
    { id: "members", label: t("ws.members"), icon: Users, count: students.length, show: canTeach },
    { id: "attendance", label: t("ws.attendance"), icon: CalendarCheck, count: hAttendance.length, show: true },
    { id: "progress", label: t("ws.progress"), icon: BookOpen, count: hProgress.length, show: true },
    { id: "evaluations", label: t("ws.evaluations"), icon: MessageSquare, count: hEvaluations.length, show: true },
    { id: "tasks", label: t("ws.tasks"), icon: ClipboardList, count: hTasks.length, show: true },
  ];

  return (
    <div className="space-y-5">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 rounded-xl border border-[#dfe5dd] bg-white px-3.5 py-2 text-xs font-semibold text-[#11352a] transition hover:bg-[#f2f5f0]"
      >
        <ArrowRight size={14} className={cn(!isRtl && "rotate-180")} />
        {t("ws.back")}
      </button>

      <button type="button" onClick={() => setWhiteboardOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-[#dfe5dd] bg-white px-4 py-2 text-sm font-semibold text-[#11352a] hover:bg-[#f2f5f0]">
        <Presentation size={17} />
        {lang === "ar" ? "السبورة التفاعلية" : lang === "fr" ? "Tableau blanc interactif" : "Interactive whiteboard"}
      </button>
      <AqModal open={whiteboardOpen} onClose={() => setWhiteboardOpen(false)}
        title={lang === "ar" ? "السبورة التفاعلية" : lang === "fr" ? "Tableau blanc interactif" : "Interactive whiteboard"}
        subtitle={halaqa.name} wide>
        <HalaqaWhiteboard lang={lang} halaqaId={halaqa.id} />
      </AqModal>

      {/* Halaqa Header Banner */}
      <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-semibold text-[#11352a] sm:text-3xl">{halaqa.name}</h2>
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-[11px] font-bold",
                  halaqa.status === "active" ? "bg-[#e5f2e8] text-[#236341]" : "bg-[#f4eee2] text-[#8f6829]",
                )}
              >
                {halaqa.status === "active" ? t("halaqa.active") : t("halaqa.archived")}
              </span>
            </div>
            {halaqa.description && <p className="mt-2 text-xs text-[#647369]">{halaqa.description}</p>}

            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#4b5c52]">
              <span className="inline-flex items-center gap-1.5">
                <UserCog size={14} className="text-[#9e7430]" />
                <strong>{t("halaqa.teacher")}:</strong>{" "}
                {teachers.length ? teachers.map((tc) => tc.name).join(" ، ") : t("halaqa.noTeacher")}
              </span>
              {canTeach && (
                <span className="inline-flex items-center gap-1.5">
                  <Users size={14} className="text-[#9e7430]" />
                  <strong>{t("halaqa.students")}:</strong> {formatNumber(students.length)}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} className="text-[#9e7430]" />
                <strong>{t("halaqa.schedule")}:</strong> {halaqa.schedule || t("halaqa.noSchedule")}
              </span>
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onManageStudents}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-3.5 text-xs font-semibold text-white hover:bg-[#194a3b]"
              >
                <Users size={14} /> {t("halaqa.manageStudents")}
              </button>
              <button
                type="button"
                onClick={onManageTeachers}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d8e0d6] bg-white px-3.5 text-xs font-semibold text-[#11352a] hover:bg-[#f4f7f2]"
              >
                <UserCog size={14} /> {t("halaqa.manageTeachers")}
              </button>
              <button
                type="button"
                onClick={onEditHalaqa}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#d8e0d6] bg-white px-3 text-xs font-semibold text-[#11352a] hover:bg-[#f4f7f2]"
              >
                <Edit3 size={13} /> {t("halaqa.edit")}
              </button>
              <button
                type="button"
                onClick={onArchiveToggle}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e7dcc7] bg-[#fcf8f0] px-3 text-xs font-semibold text-[#8c6423] hover:bg-[#f6edda]"
              >
                {halaqa.status === "active" ? <Archive size={13} /> : <RotateCcw size={13} />}
                {halaqa.status === "active" ? t("halaqa.archive") : t("halaqa.restore")}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Tabs */}
      <div className="scroll-thin flex gap-1 overflow-x-auto border-b border-[#dfe5dd]">
        {tabs.filter((x) => x.show).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold transition",
              tab === item.id
                ? "border-[#11352a] text-[#11352a]"
                : "border-transparent text-[#758279] hover:text-[#11352a]",
            )}
          >
            <item.icon size={14} />
            <span>{item.label}</span>
            <span className="rounded-full bg-[#edf1eb] px-2 py-0.5 text-[10px] text-[#355246]">
              {formatNumber(item.count)}
            </span>
          </button>
        ))}
      </div>

      {/* ── Tab 1: Members ── */}
      {tab === "members" && canTeach && (
        <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-[#11352a]">
              {t("ms.enrolled", { n: formatNumber(students.length) })}
            </h3>
            {canManage && (
              <button
                type="button"
                onClick={onManageStudents}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#eaf1ea] px-3.5 text-xs font-semibold text-[#11352a] hover:bg-[#dbe7db]"
              >
                <Plus size={14} /> {t("halaqa.manageStudents")}
              </button>
            )}
          </div>

          {students.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d8dfd6] bg-[#fafbf8] py-10 text-center text-xs text-[#77847b]">
              {t("ms.noStudents")}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {students.map((st) => {
                const stAtt = data.attendance.filter((a) => a.studentId === st.id);
                const present = stAtt.filter((a) => a.status === "present" || a.status === "late").length;
                const rate = stAtt.length ? completionPercent(present, stAtt.length) : null;
                const lastProg = data.progress.find((p) => p.studentId === st.id);
                const otherHalaqas = data.enrollments
                  .filter((e) => e.studentId === st.id && e.status === "active" && e.halaqaId !== halaqa.id)
                  .map((e) => data.halaqas.find((h) => h.id === e.halaqaId)?.name ?? e.halaqaName);

                return (
                  <div key={st.id} className="flex flex-col justify-between rounded-xl border border-[#e5eae3] bg-[#fcfdfb] p-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e7efe7] text-xs font-bold text-[#11352a]">
                          {initials(st.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#11352a]">{st.name}</p>
                          <p className="truncate text-[11px] text-[#7a867d]" dir="ltr">{st.phone || st.email}</p>
                        </div>
                      </div>
                      {otherHalaqas.length > 0 && (
                        <p className="mt-2.5 rounded-lg bg-[#f9f2e1] px-2.5 py-1 text-[10px] font-semibold text-[#8c6423]">
                          {t("ms.alsoIn", { list: otherHalaqas.join(" · ") })}
                        </p>
                      )}
                      {lastProg && (
                        <p className="mt-2.5 text-[11px] text-[#53645a]">
                          {t(`prog.${lastProg.type}`)}: <strong>{lastProg.surah}</strong> ({formatNumber(lastProg.fromAyah)}–{formatNumber(lastProg.toAyah)})
                        </p>
                      )}
                    </div>
                    <div className="mt-3.5 flex items-center justify-between border-t border-[#eef2ec] pt-3 text-[11px]">
                      <span className="text-[#6f7c73]">
                        {t("ws.attendance")}: <strong>{rate !== null ? `${formatNumber(rate)}%` : "—"}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => onInspectStudent(st)}
                        className="inline-flex items-center gap-1 font-semibold text-[#1b5a45] hover:underline"
                      >
                        <History size={12} /> {t("people.viewHistory")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ── Tab 2: Attendance ── */}
      {tab === "attendance" && (
        <div className="space-y-5">
          {canTeach && (
            <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <label className="text-xs font-bold text-[#11352a]" htmlFor="aq-att-date">{t("att.date")}</label>
                  <input
                    id="aq-att-date"
                    type="date"
                    dir="ltr"
                    className="input h-9 w-auto text-xs"
                    value={attDate}
                    onChange={(e) => setAttDate(e.target.value)}
                  />
                </div>
                {students.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const all: Record<number, { status: string; note: string }> = {};
                        for (const s of students) all[s.id] = { status: "present", note: attDraft[s.id]?.note ?? "" };
                        setAttDraft(all);
                      }}
                      className="h-9 rounded-xl border border-[#d8e0d6] bg-white px-3 text-xs font-semibold text-[#11352a] hover:bg-[#f4f7f2]"
                    >
                      {t("att.markAllPresent")}
                    </button>
                    <button
                      type="button"
                      disabled={savingAtt}
                      onClick={() => void saveAttendance()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-4 text-xs font-semibold text-white hover:bg-[#194a3b] disabled:opacity-50"
                    >
                      {savingAtt ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}
                      {t("att.save")}
                    </button>
                  </div>
                )}
              </div>

              {students.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#77847b]">{t("ms.noStudents")}</p>
              ) : (
                <div className="space-y-2">
                  {students.map((s) => {
                    const current = attDraft[s.id] ?? { status: "present", note: "" };
                    return (
                      <div
                        key={s.id}
                        className="flex flex-col gap-2.5 rounded-xl border border-[#e7ece5] p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <span className="text-xs font-semibold text-[#11352a]">{s.name}</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(["present", "late", "excused", "absent"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                setAttDraft((cur) => ({ ...cur, [s.id]: { ...current, status: st } }))
                              }
                              className={cn(
                                "h-8 rounded-lg px-2.5 text-[11px] font-semibold transition",
                                current.status === st
                                  ? st === "present"
                                    ? "bg-[#1f6a46] text-white"
                                    : st === "late"
                                      ? "bg-[#b78533] text-white"
                                      : st === "excused"
                                        ? "bg-[#3d6f89] text-white"
                                        : "bg-[#b84b3c] text-white"
                                  : "bg-[#f1f4ef] text-[#5b6a60] hover:bg-[#e5ebe3]",
                              )}
                            >
                              {t(`att.${st}`)}
                            </button>
                          ))}
                          <input
                            className="input h-8 w-40 text-[11px]"
                            placeholder={t("att.notePh")}
                            value={current.note}
                            onChange={(e) =>
                              setAttDraft((cur) => ({ ...cur, [s.id]: { ...current, note: e.target.value } }))
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Attendance History */}
          <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
            <h3 className="mb-3 font-display text-lg font-semibold text-[#11352a]">{t("att.history")}</h3>
            {hAttendance.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#77847b]">{t("att.empty")}</p>
            ) : (
              <div className="space-y-1.5">
                {hAttendance.slice(0, 25).map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#edf1eb] px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-[#11352a]">{studentName(a.studentId)}</span>
                      {a.note && <span className="text-[11px] text-[#78847b]">— {a.note}</span>}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] text-[#7a867d]">{aqFormatDate(lang, a.date)}</span>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                          a.status === "present"
                            ? "bg-[#e5f2e8] text-[#236341]"
                            : a.status === "late"
                              ? "bg-[#f8efd9] text-[#946822]"
                              : a.status === "excused"
                                ? "bg-[#e7f0f6] text-[#35637c]"
                                : "bg-[#fbe9e5] text-[#a6483a]",
                        )}
                      >
                        {t(`att.${a.status}`)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ── Tab 3: Quran Recitation, Hifz & Morajaa Progress ── */}
      {tab === "progress" && (
        <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-[#11352a]">{t("ws.progress")}</h3>
            {canTeach && students.length > 0 && (
              <button
                type="button"
                onClick={() => openProgressModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-4 text-xs font-semibold text-white hover:bg-[#194a3b]"
              >
                <Plus size={14} /> {t("prog.add")}
              </button>
            )}
          </div>

          {hProgress.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d8dfd6] bg-[#fafbf8] py-10 text-center text-xs text-[#77847b]">
              {t("prog.empty")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {hProgress.map((p) => (
                <div key={p.id} className="rounded-xl border border-[#e5eae3] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#11352a]">{studentName(p.studentId)}</span>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                            p.type === "hifz"
                              ? "bg-[#e5f2e8] text-[#236341]"
                              : p.type === "morajaa"
                                ? "bg-[#f8efd9] text-[#946822]"
                                : "bg-[#e7f0f6] text-[#35637c]",
                          )}
                        >
                          {t(`prog.${p.type}`)}
                        </span>
                        <span className="rounded-full bg-[#f1f4ef] px-2.5 py-0.5 text-[10px] font-semibold text-[#47594f]">
                          {t(`prog.${p.rating}`)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-medium text-[#244337]">
                        {p.surah} · {formatNumber(p.fromAyah)}–{formatNumber(p.toAyah)}
                        {p.pages > 0 && ` · ${formatNumber(p.pages)} ${t("prog.pages")}`}
                      </p>
                      {p.notes && <p className="mt-1.5 text-xs text-[#647369]">{p.notes}</p>}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-[#7a867d]">
                      <span>{teacherName(p.teacherId)} · {aqFormatDate(lang, p.date)}</span>
                      {canTeach && (
                        <>
                          <button type="button" onClick={() => openProgressModal(p)} className="rounded-lg p-1.5 hover:bg-[#f1f4ef] hover:text-[#11352a]">
                            <Edit3 size={13} />
                          </button>
                          <button type="button" onClick={() => void deleteRecord("progress", p.id)} className="rounded-lg p-1.5 hover:bg-red-50 hover:text-red-700">
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Tab 4: Evaluations & Feedback ── */}
      {tab === "evaluations" && (
        <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-[#11352a]">{t("ws.evaluations")}</h3>
            {canTeach && students.length > 0 && (
              <button
                type="button"
                onClick={() => openEvalModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-4 text-xs font-semibold text-white hover:bg-[#194a3b]"
              >
                <Plus size={14} /> {t("eval.add")}
              </button>
            )}
          </div>

          {hEvaluations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d8dfd6] bg-[#fafbf8] py-10 text-center text-xs text-[#77847b]">
              {t("eval.empty")}
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {hEvaluations.map((ev) => (
                <article key={ev.id} className="rounded-xl border border-[#e5eae3] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#11352a]">{studentName(ev.studentId)}</p>
                      <p className="mt-0.5 text-xs text-[#2b5344]">{ev.passage}</p>
                    </div>
                    <span className="rounded-xl bg-[#eaf2ea] px-3 py-1 font-display text-lg font-bold text-[#11352a]">
                      {formatNumber(ev.score)}/100
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-6 text-[#55655b]">{ev.feedback}</p>
                  <div className="mt-3 flex items-center justify-between border-t border-[#eef2ec] pt-2.5 text-[11px] text-[#7c887f]">
                    <span>{teacherName(ev.teacherId)} · {aqFormatDate(lang, ev.date)}</span>
                    {canTeach && (
                      <div className="flex gap-1">
                        <button type="button" onClick={() => openEvalModal(ev)} className="rounded-lg p-1 hover:bg-[#f1f4ef] hover:text-[#11352a]">
                          <Edit3 size={13} />
                        </button>
                        <button type="button" onClick={() => void deleteRecord("evaluation", ev.id)} className="rounded-lg p-1 hover:bg-red-50 hover:text-red-700">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Tab 5: Tasks & Assignments ── */}
      {tab === "tasks" && (
        <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-[#11352a]">{t("ws.tasks")}</h3>
            {canTeach && students.length > 0 && (
              <button
                type="button"
                onClick={() => openTaskModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#11352a] px-4 text-xs font-semibold text-white hover:bg-[#194a3b]"
              >
                <Plus size={14} /> {t("task.add")}
              </button>
            )}
          </div>

          {hTasks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d8dfd6] bg-[#fafbf8] py-10 text-center text-xs text-[#77847b]">
              {t("task.empty")}
            </p>
          ) : (
            <div className="space-y-2.5">
              {hTasks.map((tk) => {
                const done = tk.status === "completed";
                return (
                  <div
                    key={tk.id}
                    className={cn(
                      "flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center",
                      done ? "border-[#d8e8dc] bg-[#f7fbf8]" : "border-[#e5eae3] bg-white",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#11352a]">{tk.title}</span>
                        <span className="rounded-full bg-[#eef2ec] px-2.5 py-0.5 text-[10px] font-bold text-[#2b5344]">
                          {t(`prog.${tk.type}`)}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                            done ? "bg-[#e5f2e8] text-[#236341]" : "bg-[#f8efd9] text-[#946822]",
                          )}
                        >
                          {t(`task.${tk.status}`)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-[#2d4f41]">{tk.passage}</p>
                      {tk.instructions && <p className="mt-1 text-xs text-[#68766d]">{tk.instructions}</p>}
                      <p className="mt-1.5 text-[11px] text-[#7d8980]">
                        {canTeach && <><strong>{studentName(tk.studentId)}</strong> · </>}
                        {tk.dueDate && <>{t("task.dueDate")}: {aqFormatDate(lang, tk.dueDate)}</>}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void toggleTaskStatus(tk)}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                          done
                            ? "border border-[#d8e0d6] bg-white text-[#4f6156] hover:bg-[#f1f4ef]"
                            : "bg-[#11352a] text-white hover:bg-[#194a3b]",
                        )}
                      >
                        <CheckCircle2 size={13} />
                        {done ? t("task.reopen") : t("task.markDone")}
                      </button>
                      {canTeach && (
                        <>
                          <button type="button" onClick={() => openTaskModal(tk)} className="rounded-lg p-1.5 text-[#66746b] hover:bg-[#f1f4ef]">
                            <Edit3 size={13} />
                          </button>
                          <button type="button" onClick={() => void deleteRecord("task", tk.id)} className="rounded-lg p-1.5 text-[#66746b] hover:bg-red-50 hover:text-red-700">
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ── Record Progress Modal ── */}
      <AqModal open={progOpen} onClose={() => setProgOpen(false)} title={t("prog.add")} subtitle={halaqa.name}>
        <form onSubmit={submitProgress} className="space-y-3.5">
          {!editingProg && (
            <div>
              <label className="label">{t("common.student")} *</label>
              <select className="input" value={pStudentId} onChange={(e) => setPStudentId(Number(e.target.value))} required>
                {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">{t("prog.type")}</label>
              <select className="input" value={pType} onChange={(e) => setPType(e.target.value)}>
                <option value="recitation">{t("prog.recitation")}</option>
                <option value="hifz">{t("prog.hifz")}</option>
                <option value="morajaa">{t("prog.morajaa")}</option>
              </select>
            </div>
            <div>
              <label className="label">{t("common.date")}</label>
              <input type="date" dir="ltr" className="input" value={pDate} onChange={(e) => setPDate(e.target.value)} required />
            </div>
          </div>
          <div>
            <label className="label">{t("prog.surah")} *</label>
            <input
              list="aq-surah-list"
              className="input"
              value={pSurah}
              onChange={(e) => setPSurah(e.target.value)}
              required
            />
            <datalist id="aq-surah-list">
              {AQ_SURAHS.map((s) => (
                <option key={s.n} value={lang === "ar" ? s.ar : s.en}>
                  {formatNumber(s.n)}. {s.ar} — {s.en}
                </option>
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="label">{t("prog.fromAyah")}</label>
              <input type="number" min={1} className="input" value={pFrom} onChange={(e) => setPFrom(Number(e.target.value))} />
            </div>
            <div>
              <label className="label">{t("prog.toAyah")}</label>
              <input type="number" min={1} className="input" value={pTo} onChange={(e) => setPTo(Number(e.target.value))} />
            </div>
            <div>
              <label className="label">{t("prog.pages")}</label>
              <input type="number" min={0} className="input" value={pPages} onChange={(e) => setPPages(Number(e.target.value))} />
            </div>
          </div>
          <div>
            <label className="label">{t("prog.rating")}</label>
            <select className="input" value={pRating} onChange={(e) => setPRating(e.target.value)}>
              <option value="excellent">{t("prog.excellent")}</option>
              <option value="good">{t("prog.good")}</option>
              <option value="needs_review">{t("prog.needs_review")}</option>
            </select>
          </div>
          <div>
            <label className="label">{t("prog.notes")}</label>
            <textarea className="input min-h-[70px]" value={pNotes} onChange={(e) => setPNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 border-t border-[#eaeee8] pt-4">
            <button type="button" onClick={() => setProgOpen(false)} className="h-10 rounded-xl px-4 text-xs font-semibold text-[#5f6f65]">
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={savingForm} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white">
              {savingForm && <LoaderCircle size={14} className="animate-spin" />}
              {t("common.save")}
            </button>
          </div>
        </form>
      </AqModal>

      {/* ── Evaluation Modal ── */}
      <AqModal open={evalOpen} onClose={() => setEvalOpen(false)} title={t("eval.add")} subtitle={halaqa.name}>
        <form onSubmit={submitEvaluation} className="space-y-3.5">
          {!editingEval && (
            <div>
              <label className="label">{t("common.student")} *</label>
              <select className="input" value={eStudentId} onChange={(e) => setEStudentId(Number(e.target.value))} required>
                {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">{t("eval.passage")} *</label>
            <input className="input" placeholder={t("eval.passagePh")} value={ePassage} onChange={(e) => setEPassage(e.target.value)} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">{t("eval.score")}</label>
              <input type="number" min={0} max={100} className="input" value={eScore} onChange={(e) => setEScore(Number(e.target.value))} />
            </div>
            <div>
              <label className="label">{t("common.date")}</label>
              <input type="date" dir="ltr" className="input" value={eDate} onChange={(e) => setEDate(e.target.value)} required />
            </div>
          </div>
          <div>
            <label className="label">{t("eval.feedback")} *</label>
            <textarea className="input min-h-[86px]" value={eFeedback} onChange={(e) => setEFeedback(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2 border-t border-[#eaeee8] pt-4">
            <button type="button" onClick={() => setEvalOpen(false)} className="h-10 rounded-xl px-4 text-xs font-semibold text-[#5f6f65]">
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={savingForm} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white">
              {savingForm && <LoaderCircle size={14} className="animate-spin" />}
              {t("common.save")}
            </button>
          </div>
        </form>
      </AqModal>

      {/* ── Assign Task Modal ── */}
      <AqModal open={taskOpen} onClose={() => setTaskOpen(false)} title={t("task.add")} subtitle={halaqa.name}>
        <form onSubmit={submitTask} className="space-y-3.5">
          {!editingTask && (
            <div>
              <label className="label">{t("task.target")} *</label>
              <select className="input" value={tTarget} onChange={(e) => setTTarget(e.target.value)}>
                <option value="all">{t("task.allStudents", { n: formatNumber(students.length) })}</option>
                {students.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
              </select>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">{t("prog.type")}</label>
              <select className="input" value={tType} onChange={(e) => setTType(e.target.value)}>
                <option value="recitation">{t("prog.recitation")}</option>
                <option value="hifz">{t("prog.hifz")}</option>
                <option value="morajaa">{t("prog.morajaa")}</option>
              </select>
            </div>
            <div>
              <label className="label">{t("task.dueDate")}</label>
              <input type="date" dir="ltr" className="input" value={tDue} onChange={(e) => setTDue(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label">{t("task.title")} *</label>
            <input className="input" placeholder={t("task.titlePh")} value={tTitle} onChange={(e) => setTTitle(e.target.value)} required />
          </div>
          <div>
            <label className="label">{t("task.passage")} *</label>
            <input className="input" placeholder={t("task.passagePh")} value={tPassage} onChange={(e) => setTPassage(e.target.value)} required />
          </div>
          <div>
            <label className="label">{t("task.instructions")}</label>
            <textarea className="input min-h-[70px]" value={tInstructions} onChange={(e) => setTInstructions(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 border-t border-[#eaeee8] pt-4">
            <button type="button" onClick={() => setTaskOpen(false)} className="h-10 rounded-xl px-4 text-xs font-semibold text-[#5f6f65]">
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={savingForm} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white">
              {savingForm && <LoaderCircle size={14} className="animate-spin" />}
              {t("common.save")}
            </button>
          </div>
        </form>
      </AqModal>
    </div>
  );
}
