"use client";

import { completionPercent } from "@/lib/school-progress";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import {
  ArrowLeftRight,
  BookOpen,
  CalendarCheck,
  Check,
  LoaderCircle,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { aqFormatDate, aqt } from "@/lib/ahl-alquran/i18n";
import type { AqData, AqHalaqa, AqLang, AqUser } from "@/lib/ahl-alquran/types";
import { cn, formatNumber } from "@/lib/utils";

export function AqBrandMark({ light = false }: { light?: boolean }) {
  return (
    <span
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-xl shadow-sm",
        light ? "bg-[#e7d3a0] text-[#11352a]" : "bg-[#11352a] text-[#e7d3a0]",
      )}
      aria-hidden="true"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <rect x="4" y="4" width="16" height="16" rx="3.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 9.5c1.5-.4 2.8 0 4 1 1.2-1 2.5-1.4 4-1v6c-1.5-.4-2.8 0-4 1-1.2-1-2.5-1.4-4-1v-6Z" fill="currentColor" />
      </svg>
    </span>
  );
}

export function AqModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-[#0b231b]/45 backdrop-blur-[2px]"
      />
      <div
        className={cn(
          "relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-[#dfe5dd] bg-white shadow-2xl",
          wide ? "max-w-2xl" : "max-w-lg",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#eaeee8] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#11352a]">{title}</h2>
            {subtitle && <p className="mt-1 text-xs text-[#6e7b72]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#6e7b72] hover:bg-[#f1f4ef] hover:text-[#11352a]"
          >
            <X size={17} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  );
}

// ───────────────────── 1. Create / Edit Halaqa Modal ─────────────────────

// Mount the draft only while the dialog is open. A new key resets it for a new record.
export function HalaqaFormModal(props: Parameters<typeof HalaqaFormModalContent>[0]) {
  if (!props.open) return null;
  return <HalaqaFormModalContent key={props.halaqa?.id ?? "new"} {...props} />;
}

function HalaqaFormModalContent({
  open,
  onClose,
  halaqa,
  data,
  lang,
  onData,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  halaqa: AqHalaqa | null;
  data: AqData;
  lang: AqLang;
  onData: (next: AqData) => void;
  notify: (msg: string, isError?: boolean) => void;
}) {
  const t = (k: string, v?: Record<string, string | number>) => aqt(lang, k, v);
  const [name, setName] = useState(halaqa?.name ?? "");
  const [schedule, setSchedule] = useState(halaqa?.schedule ?? "");
  const [description, setDescription] = useState(halaqa?.description ?? "");
  const [deliveryMode, setDeliveryMode] = useState<"onsite" | "online" | "hybrid">(halaqa?.deliveryMode ?? "onsite");
  const [meetingUrl, setMeetingUrl] = useState(halaqa?.meetingUrl ?? "");
  const [whiteboardUrl, setWhiteboardUrl] = useState(halaqa?.whiteboardUrl ?? "");
  const [selectedTeachers, setSelectedTeachers] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);


  function toggleTeacher(id: number) {
    setSelectedTeachers((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const validLink = (value: string) => {
      if (!value.trim()) return true;
      try { const url = new URL(value.trim()); return url.protocol === "https:" || url.protocol === "http:"; }
      catch { return false; }
    };
    if (!validLink(meetingUrl) || !validLink(whiteboardUrl)) {
      notify(lang === "ar" ? "يرجى إدخال رابط صحيح" : lang === "en" ? "Enter a valid URL (https://...)" : "Saisissez un lien valide (https://...)", true);
      return;
    }
    setSaving(true);
    try {
      const hybridFields = {
        deliveryMode,
        meetingUrl: deliveryMode === "onsite" ? null : meetingUrl.trim() || null,
        whiteboardUrl: deliveryMode === "onsite" ? null : whiteboardUrl.trim() || null,
      };
      const res = await aqFetch("/api/ahl-alquran/halaqas", {
        method: halaqa ? "PATCH" : "POST",
        body: JSON.stringify(
          halaqa
            ? { action: "update", halaqaId: halaqa.id, name, schedule, description, ...hybridFields }
            : { name, schedule, description, teacherIds: selectedTeachers, ...hybridFields },
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      notify(t("common.saved"));
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AqModal
      open={open}
      onClose={onClose}
      title={halaqa ? t("halaqa.edit") : t("halaqa.create")}
      subtitle={halaqa ? halaqa.name : undefined}
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="aq-halaqa-name">{t("halaqa.name")} *</label>
          <input
            id="aq-halaqa-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("halaqa.namePh")}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="aq-halaqa-sched">{t("halaqa.schedule")}</label>
          <input
            id="aq-halaqa-sched"
            className="input"
            value={schedule}
            onChange={(e) => setSchedule(e.target.value)}
            placeholder={t("halaqa.schedulePh")}
          />
        </div>
        <div>
          <label className="label" htmlFor="aq-halaqa-desc">{t("halaqa.description")}</label>
          <textarea
            id="aq-halaqa-desc"
            className="input min-h-[82px] resize-y"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("halaqa.descPh")}
          />
        </div>

        <div className="space-y-3 rounded-xl border border-[#dfe7dc] bg-[#f8faf6] p-3.5">
          <div>
            <label className="label" htmlFor="aq-halaqa-mode">
              {lang === "ar" ? "طريقة الدراسة" : lang === "en" ? "Class format" : "Mode de la halaqa"}
            </label>
            <select id="aq-halaqa-mode" className="input" value={deliveryMode}
              onChange={(e) => setDeliveryMode(e.target.value as "onsite" | "online" | "hybrid")}>
              <option value="onsite">{lang === "ar" ? "حضوري" : lang === "en" ? "On-site" : "Présentiel"}</option>
              <option value="online">{lang === "ar" ? "عن بُعد" : lang === "en" ? "Online" : "En ligne"}</option>
              <option value="hybrid">{lang === "ar" ? "هجين (حضوري وعن بُعد)" : lang === "en" ? "Hybrid (on-site and online)" : "Hybride (présentiel et en ligne)"}</option>
            </select>
          </div>
          {/* V5-6.42 — le lien est **toujours** proposé : une halaqa peut passer en
              ligne un jour et revenir en présentiel le lendemain, et l'enseignant
              doit pouvoir l'ajouter, le corriger ou l'effacer sans changer de mode.
              Il n'est écrit en base que si le mode n'est pas « présentiel ». */}
          <div>
            <label className="label" htmlFor="aq-halaqa-meeting">
              {lang === "ar" ? "رابط الاجتماع (للحلقات عن بُعد)" : lang === "en" ? "Video meeting link (online Halaqas)" : "Lien de visioconférence (halaqa en ligne)"}
            </label>
            <div className="flex gap-2">
              <input id="aq-halaqa-meeting" type="url" className="input" maxLength={2048}
                value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..." />
              {meetingUrl.trim() !== "" && (
                <button type="button" onClick={() => setMeetingUrl("")}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#e0d6cf] px-3 text-[11px] font-semibold text-[#a4664f] hover:bg-[#fbf1ec]">
                  <X size={13}/>{lang === "ar" ? "حذف" : lang === "en" ? "Remove" : "Supprimer"}
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-[#8a958c]">
              {lang === "ar"
                ? "يظهر للطلاب وأولياء الأمور. اتركه فارغًا لحلقة حضورية."
                : lang === "en"
                  ? "Learners and parents see this link. Leave it empty for an on-site Halaqa."
                  : "Les élèves et leurs parents voient ce lien. Laissez vide pour une halaqa présentielle."}
            </p>
            {meetingUrl.trim() !== "" && deliveryMode === "onsite" && (
              <p className="mt-1 text-[11px] leading-4 text-[#9a793c]">
                {lang === "ar"
                  ? "الوضع حضوري: لن يُحفظ الرابط ما لم تغيّر الوضع إلى «عن بُعد»."
                  : lang === "en"
                    ? "Format is on-site: the link is kept only when you switch to online or hybrid."
                    : "Le mode est « présentiel » : le lien n'est conservé que si vous passez en ligne ou hybride."}
              </p>
            )}
          </div>
          <div>
            <label className="label" htmlFor="aq-halaqa-whiteboard">
              {lang === "ar" ? "رابط السبورة التفاعلية" : lang === "en" ? "Interactive whiteboard link" : "Lien du tableau blanc interactif"}
            </label>
            <input id="aq-halaqa-whiteboard" type="url" className="input" maxLength={2048}
              value={whiteboardUrl} onChange={(e) => setWhiteboardUrl(e.target.value)}
              placeholder="https://..." />
          </div>
        </div>

        {!halaqa && data.teachers.length > 0 && (
          <div>
            <span className="label">{t("halaqa.teachers")}</span>
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-[#e0e6de] bg-[#f9faf8] p-2.5">
              {data.teachers.filter((tc) => tc.status === "active").map((tc) => {
                const checked = selectedTeachers.includes(tc.id);
                return (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => toggleTeacher(tc.id)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-xs font-medium transition",
                      checked ? "bg-[#11352a] text-white" : "bg-white text-[#1f3b31] hover:bg-[#edf2ec]",
                    )}
                  >
                    <span>{tc.name}</span>
                    {checked && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-[#eaeee8] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl px-4 text-xs font-semibold text-[#5f6f65] hover:bg-[#f1f4ef]"
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white hover:bg-[#194a3b] disabled:opacity-50"
          >
            {saving && <LoaderCircle size={14} className="animate-spin" />}
            {halaqa ? t("common.save") : t("common.create")}
          </button>
        </div>
      </form>
    </AqModal>
  );
}

// ───────────────────── 2. Manage Teachers Modal ─────────────────────

export function ManageTeachersModal({
  halaqa,
  onClose,
  data,
  isAdmin,
  lang,
  onData,
  notify,
}: {
  halaqa: AqHalaqa | null;
  onClose: () => void;
  data: AqData;
  isAdmin: boolean;
  lang: AqLang;
  onData: (next: AqData) => void;
  notify: (msg: string, isError?: boolean) => void;
}) {
  const t = (k: string, v?: Record<string, string | number>) => aqt(lang, k, v);
  const [busy, setBusy] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");

  if (!halaqa) return null;

  const assignedIds = new Set(
    data.halaqaTeachers.filter((ht) => ht.halaqaId === halaqa.id).map((ht) => ht.teacherId),
  );
  const assigned = data.teachers.filter((tc) => assignedIds.has(tc.id));
  const unassigned = data.teachers.filter((tc) => !assignedIds.has(tc.id) && tc.status === "active");

  async function runAction(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/halaqas", {
        method: "PATCH",
        body: JSON.stringify({ halaqaId: halaqa!.id, ...payload }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setBusy(false);
    }
  }

  async function createAndAssign(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    setBusy(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/users", {
        method: "POST",
        body: JSON.stringify({
          role: "teacher",
          name: newName,
          email: newEmail,
          phone: newPhone,
          halaqaId: halaqa!.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      setNewName("");
      setNewEmail("");
      setNewPhone("");
      setShowNew(false);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AqModal open={!!halaqa} onClose={onClose} title={t("halaqa.manageTeachers")} subtitle={halaqa.name} wide>
      <div className="space-y-5">
        <div>
          <h3 className="mb-2.5 text-xs font-bold text-[#11352a]">{t("mt.assigned")} ({formatNumber(assigned.length)})</h3>
          {assigned.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d8dfd6] bg-[#fafbf8] p-4 text-center text-xs text-[#77847b]">
              {t("halaqa.noTeacher")}
            </p>
          ) : (
            <div className="space-y-2">
              {assigned.map((tc) => (
                <div
                  key={tc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2e7e0] bg-[#fbfcfa] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#11352a]">{tc.name}</p>
                    <p className="text-[11px] text-[#77847b]" dir="ltr">{tc.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {unassigned.length > 0 && (
                      <select
                        disabled={busy}
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void runAction({
                              action: "replace-teacher",
                              oldTeacherId: tc.id,
                              newTeacherId: Number(e.target.value),
                            });
                          }
                        }}
                        className="h-8 rounded-lg border border-[#d9e0d7] bg-white px-2 text-xs text-[#1f3b31]"
                      >
                        <option value="">{t("mt.replaceWith")}</option>
                        {unassigned.map((other) => (
                          <option key={other.id} value={other.id}>{other.name}</option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: "remove-teacher", teacherId: tc.id })}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      <UserMinus size={13} />
                      {t("mt.remove")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {unassigned.length > 0 && (
          <div>
            <h3 className="mb-2.5 text-xs font-bold text-[#11352a]">{t("mt.available")}</h3>
            <div className="space-y-1.5">
              {unassigned.map((tc) => (
                <div
                  key={tc.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#eaeee8] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#11352a]">{tc.name}</p>
                    <p className="text-[11px] text-[#7d8980]" dir="ltr">{tc.email}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ action: "assign-teacher", teacherId: tc.id })}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#eaf1ea] px-3 text-xs font-semibold text-[#11352a] hover:bg-[#dce8dc] disabled:opacity-50"
                  >
                    <UserPlus size={13} />
                    {t("mt.assign")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {isAdmin && (
          <div className="border-t border-[#eaeee8] pt-4">
            {!showNew ? (
              <button
                type="button"
                onClick={() => setShowNew(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d5b46] hover:underline"
              >
                <Plus size={14} /> {t("mt.quickNew")}
              </button>
            ) : (
              <form onSubmit={createAndAssign} className="space-y-3 rounded-xl border border-[#dfe5dd] bg-[#f9faf8] p-3.5">
                <p className="text-xs font-bold text-[#11352a]">{t("mt.quickNew")}</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    className="input h-9 text-xs"
                    placeholder={t("people.name")}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                  <input
                    className="input h-9 text-xs"
                    type="email"
                    dir="ltr"
                    placeholder={t("people.email")}
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    required
                  />
                  <input
                    className="input h-9 text-xs sm:col-span-2"
                    type="tel"
                    dir="ltr"
                    placeholder={t("people.phone")}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowNew(false)} className="h-8 rounded-lg px-3 text-xs text-[#6e7b72]">
                    {t("common.cancel")}
                  </button>
                  <button type="submit" disabled={busy} className="h-8 rounded-lg bg-[#11352a] px-3.5 text-xs font-semibold text-white">
                    {t("common.create")}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </AqModal>
  );
}

// ───────────────────── 3. Manage Students Modal (Enroll, Multi-Halaqa, Transfer, Remove) ─────────────────────

export function ManageStudentsModal({
  halaqa,
  onClose,
  data,
  lang,
  onData,
  notify,
}: {
  halaqa: AqHalaqa | null;
  onClose: () => void;
  data: AqData;
  lang: AqLang;
  onData: (next: AqData) => void;
  notify: (msg: string, isError?: boolean) => void;
}) {
  const t = (k: string, v?: Record<string, string | number>) => aqt(lang, k, v);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");

  if (!halaqa) return null;

  const activeEnrollments = data.enrollments.filter((e) => e.status === "active");
  const enrolledIds = new Set(
    activeEnrollments.filter((e) => e.halaqaId === halaqa.id).map((e) => e.studentId),
  );
  const enrolled = data.students.filter((s) => enrolledIds.has(s.id));
  const otherActiveHalaqas = data.halaqas.filter((h) => h.id !== halaqa.id && h.status === "active");

  const q = search.trim().toLowerCase();
  const available = data.students.filter(
    (s) =>
      !enrolledIds.has(s.id) &&
      s.status === "active" &&
      (!q || `${s.name} ${s.email} ${s.phone ?? ""}`.toLowerCase().includes(q)),
  );

  function studentOtherHalaqas(studentId: number): string[] {
    return activeEnrollments
      .filter((e) => e.studentId === studentId && e.halaqaId !== halaqa!.id)
      .map((e) => data.halaqas.find((h) => h.id === e.halaqaId)?.name ?? e.halaqaName);
  }

  async function runAction(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/halaqas", {
        method: "PATCH",
        body: JSON.stringify({ halaqaId: halaqa!.id, ...payload }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setBusy(false);
    }
  }

  async function quickRegisterStudent(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    setBusy(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/users", {
        method: "POST",
        body: JSON.stringify({
          role: "student",
          name: newName,
          email: newEmail,
          phone: newPhone,
          halaqaId: halaqa!.id,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      setNewName("");
      setNewEmail("");
      setNewPhone("");
      setShowNew(false);
      notify(t("common.saved"));
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AqModal open={!!halaqa} onClose={onClose} title={t("halaqa.manageStudents")} subtitle={halaqa.name} wide>
      <div className="space-y-5">
        <p className="rounded-xl bg-[#f4f7f2] px-3.5 py-2.5 text-[11px] text-[#4e6357]">{t("ms.historySafe")}</p>

        {/* Currently Enrolled Students */}
        <div>
          <h3 className="mb-2.5 text-xs font-bold text-[#11352a]">
            {t("ms.enrolled", { n: formatNumber(enrolled.length) })}
          </h3>
          {enrolled.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d8dfd6] bg-[#fafbf8] p-4 text-center text-xs text-[#77847b]">
              {t("ms.noStudents")}
            </p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pe-1">
              {enrolled.map((st) => {
                const others = studentOtherHalaqas(st.id);
                return (
                  <div
                    key={st.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2e7e0] bg-[#fbfcfa] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#11352a]">{st.name}</p>
                      {others.length > 0 && (
                        <p className="mt-0.5 text-[10px] font-medium text-[#8c6829]">
                          {t("ms.alsoIn", { list: others.join(" · ") })}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {otherActiveHalaqas.length > 0 && (
                        <div className="relative flex items-center">
                          <ArrowLeftRight size={12} className="pointer-events-none absolute start-2 text-[#6e7b72]" />
                          <select
                            disabled={busy}
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                void runAction({
                                  action: "transfer-student",
                                  studentId: st.id,
                                  targetHalaqaId: Number(e.target.value),
                                });
                              }
                            }}
                            className="h-8 rounded-lg border border-[#d9e0d7] bg-white pe-2 ps-6 text-[11px] font-medium text-[#1f3b31]"
                          >
                            <option value="">{t("ms.transferTo")}</option>
                            {otherActiveHalaqas.map((h) => (
                              <option key={h.id} value={h.id}>{h.name}</option>
                            ))}
                          </select>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: "remove-student", studentId: st.id })}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-50 px-2.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <UserMinus size={12} />
                        {t("ms.removeBtn")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Add Existing Students (supports assigning a student to multiple Halaqas) */}
        <div className="border-t border-[#eaeee8] pt-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[#11352a]">{t("ms.addExisting")}</h3>
            <button
              type="button"
              onClick={() => setShowNew(!showNew)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1d5b46] hover:underline"
            >
              <Plus size={13} /> {t("ms.quickNew")}
            </button>
          </div>

          {showNew && (
            <form onSubmit={quickRegisterStudent} className="mb-3 space-y-2.5 rounded-xl border border-[#dfe5dd] bg-[#f9faf8] p-3.5">
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  className="input h-9 text-xs"
                  placeholder={t("people.name")}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
                <input
                  className="input h-9 text-xs"
                  type="email"
                  dir="ltr"
                  placeholder={t("people.email")}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
                <input
                  className="input h-9 text-xs sm:col-span-2"
                  type="tel"
                  dir="ltr"
                  placeholder={t("people.phone")}
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowNew(false)} className="h-8 rounded-lg px-3 text-xs text-[#6e7b72]">
                  {t("common.cancel")}
                </button>
                <button type="submit" disabled={busy} className="h-8 rounded-lg bg-[#11352a] px-3.5 text-xs font-semibold text-white">
                  {t("ms.addBtn")}
                </button>
              </div>
            </form>
          )}

          <div className="relative mb-2.5">
            <Search size={14} className="absolute start-3 top-2.5 text-[#87938a]" />
            <input
              className="input h-9 ps-9 text-xs"
              placeholder={t("ms.searchPh")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="max-h-52 space-y-1.5 overflow-y-auto pe-1">
            {available.map((st) => {
              const current = studentOtherHalaqas(st.id);
              return (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#eaeee8] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#11352a]">{st.name}</p>
                    <p className="truncate text-[10px] text-[#7a867d]">
                      {current.length > 0 ? current.join(" · ") : t("ms.unassignedBadge")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ action: "enroll-student", studentId: st.id })}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#eaf1ea] px-3 text-xs font-semibold text-[#11352a] hover:bg-[#dce8dc] disabled:opacity-50"
                  >
                    <UserPlus size={13} />
                    {t("ms.addBtn")}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AqModal>
  );
}

// ───────────────────── 4. Teacher / Student Account Modal ─────────────────────

export function UserFormModal(props: Parameters<typeof UserFormModalContent>[0]) {
  if (!props.open) return null;
  return <UserFormModalContent key={`${props.role}:${props.person?.id ?? "new"}`} {...props} />;
}

function UserFormModalContent({
  open,
  onClose,
  role,
  person,
  lang,
  onData,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  role: "teacher" | "student";
  person: AqUser | null;
  lang: AqLang;
  onData: (next: AqData) => void;
  notify: (msg: string, isError?: boolean) => void;
}) {
  const t = (k: string, v?: Record<string, string | number>) => aqt(lang, k, v);
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [phone, setPhone] = useState(person?.phone ?? "");
  const [password, setPassword] = useState("");
  const [notes, setNotes] = useState(person?.notes ?? "");
  const [canManage, setCanManage] = useState(person?.canManageHalaqas ?? false);
  const [saving, setSaving] = useState(false);


  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await aqFetch("/api/ahl-alquran/users", {
        method: person ? "PATCH" : "POST",
        body: JSON.stringify({
          ...(person ? { id: person.id } : { role }),
          name,
          email,
          phone,
          notes,
          ...(password.trim() ? { password } : {}),
          ...(role === "teacher" ? { canManageHalaqas: canManage } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("common.error"));
      onData(json.data as AqData);
      notify(t("common.saved"));
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), true);
    } finally {
      setSaving(false);
    }
  }

  const title = person
    ? t(role === "teacher" ? "people.editTeacher" : "people.editStudent")
    : t(role === "teacher" ? "people.addTeacher" : "people.addStudent");

  return (
    <AqModal open={open} onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <label className="label">{t("people.name")} *</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </div>
        <div>
          <label className="label">{t("people.email")} *</label>
          <input className="input" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label">{t("people.phone")}</label>
          <input className="input" type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div>
          <label className="label">{t("people.password")}</label>
          <input
            className="input"
            type="password"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("people.passwordHint")}
          />
        </div>
        <div>
          <label className="label">{t("people.notes")}</label>
          <textarea className="input min-h-[70px]" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        {role === "teacher" && (
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#dfe5dd] bg-[#f9faf8] p-3 text-xs font-medium text-[#11352a]">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#11352a]"
              checked={canManage}
              onChange={(e) => setCanManage(e.target.checked)}
            />
            <ShieldCheck size={15} className="text-[#9e7430]" />
            <span>{t("people.canManage")}</span>
          </label>
        )}
        <div className="flex justify-end gap-2 border-t border-[#eaeee8] pt-4">
          <button type="button" onClick={onClose} className="h-10 rounded-xl px-4 text-xs font-semibold text-[#5f6f65] hover:bg-[#f1f4ef]">
            {t("common.cancel")}
          </button>
          <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#11352a] px-5 text-xs font-semibold text-white hover:bg-[#194a3b] disabled:opacity-50">
            {saving && <LoaderCircle size={14} className="animate-spin" />}
            {t("common.save")}
          </button>
        </div>
      </form>
    </AqModal>
  );
}

// ───────────────────── 5. Student Full Cross-Halaqa History Modal ─────────────────────

export function StudentHistoryModal({
  student,
  onClose,
  data,
  lang,
}: {
  student: AqUser | null;
  onClose: () => void;
  data: AqData;
  lang: AqLang;
}) {
  const t = (k: string, v?: Record<string, string | number>) => aqt(lang, k, v);
  if (!student) return null;

  const enrollments = data.enrollments.filter((e) => e.studentId === student.id);
  const progress = data.progress.filter((p) => p.studentId === student.id);
  const attendance = data.attendance.filter((a) => a.studentId === student.id);
  const evaluations = data.evaluations.filter((ev) => ev.studentId === student.id);
  const presentCount = attendance.filter((a) => a.status === "present" || a.status === "late").length;
  const attRate = attendance.length ? completionPercent(presentCount, attendance.length) : 0;

  return (
    <AqModal
      open={!!student}
      onClose={onClose}
      title={student.name}
      subtitle={`${student.email}${student.phone ? ` · ${student.phone}` : ""}`}
      wide
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-[#f4f7f2] p-3">
            <p className="font-display text-2xl font-semibold text-[#11352a]">{formatNumber(progress.length)}</p>
            <p className="mt-0.5 text-[10px] text-[#6d7a71]">{t("kpi.progressLogs")}</p>
          </div>
          <div className="rounded-xl bg-[#f4f7f2] p-3">
            <p className="font-display text-2xl font-semibold text-[#11352a]">{attendance.length ? `${formatNumber(attRate)}%` : "—"}</p>
            <p className="mt-0.5 text-[10px] text-[#6d7a71]">{t("kpi.attendanceRate")}</p>
          </div>
          <div className="rounded-xl bg-[#f4f7f2] p-3">
            <p className="font-display text-2xl font-semibold text-[#11352a]">{formatNumber(evaluations.length)}</p>
            <p className="mt-0.5 text-[10px] text-[#6d7a71]">{t("ws.evaluations")}</p>
          </div>
        </div>

        {/* Enrollment & Transfer Audit History */}
        <div>
          <h3 className="mb-2 text-xs font-bold text-[#11352a]">{t("people.enrollmentHistory")}</h3>
          {enrollments.length === 0 ? (
            <p className="text-xs text-[#7b877e]">{t("ms.unassignedBadge")}</p>
          ) : (
            <div className="space-y-1.5">
              {enrollments.map((enr) => (
                <div key={enr.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e7ece5] px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-[#11352a]">{enr.halaqaName}</span>
                    {enr.status === "transferred" && enr.transferredToName && (
                      <span className="ms-2 text-[11px] text-[#946822]">
                        ({t("people.transferredTo", { name: enr.transferredToName })})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#7c887f]">{aqFormatDate(lang, enr.enrolledAt)}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold",
                        enr.status === "active"
                          ? "bg-[#e5f2e8] text-[#236341]"
                          : enr.status === "transferred"
                            ? "bg-[#f8efd9] text-[#946822]"
                            : "bg-[#eef0ec] text-[#66736a]",
                      )}
                    >
                      {enr.status === "active" ? t("halaqa.active") : enr.status === "transferred" ? "⇄" : t("people.removed")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Preserved Learning Progress Across All Halaqas */}
        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#11352a]">
            <BookOpen size={14} /> {t("ws.progress")}
          </h3>
          {progress.length === 0 ? (
            <p className="text-xs text-[#7b877e]">{t("prog.empty")}</p>
          ) : (
            <div className="space-y-2">
              {progress.slice(0, 8).map((p) => (
                <div key={p.id} className="rounded-xl border border-[#e7ece5] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#11352a]">
                      {t(`prog.${p.type}`)} · {p.surah} ({formatNumber(p.fromAyah)}–{formatNumber(p.toAyah)})
                    </span>
                    <span className="text-[10px] text-[#7c887f]">
                      {p.halaqaName} · {aqFormatDate(lang, p.date)}
                    </span>
                  </div>
                  {p.notes && <p className="mt-1 text-[11px] text-[#617066]">{p.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Preserved Evaluations & Attendance */}
        {evaluations.length > 0 && (
          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#11352a]">
              <MessageSquare size={14} /> {t("ws.evaluations")}
            </h3>
            <div className="space-y-2">
              {evaluations.slice(0, 5).map((ev) => (
                <div key={ev.id} className="rounded-xl border border-[#e7ece5] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#11352a]">{ev.passage}</span>
                    <span className="font-bold text-[#1d5b46]">{formatNumber(ev.score)}/100</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#5e6d63]">{ev.feedback}</p>
                  <p className="mt-1 text-[10px] text-[#87938a]">{ev.halaqaName} · {aqFormatDate(lang, ev.date)}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {attendance.length > 0 && (
          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#11352a]">
              <CalendarCheck size={14} /> {t("att.history")}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {attendance.slice(0, 12).map((a) => (
                <span
                  key={a.id}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[10px] font-semibold",
                    a.status === "present"
                      ? "bg-[#e5f2e8] text-[#236341]"
                      : a.status === "late"
                        ? "bg-[#f8efd9] text-[#946822]"
                        : a.status === "excused"
                          ? "bg-[#e7f0f6] text-[#35637c]"
                          : "bg-[#fbe9e5] text-[#a6483a]",
                  )}
                >
                  {a.halaqaName} · {aqFormatDate(lang, a.date)} · {t(`att.${a.status}`)}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </AqModal>
  );
}
