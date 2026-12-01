"use client";
import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
type School = "otrojah" | "ahl-alquran";
type Entry = {
  id: number;
  teacherId: number;
  teacherName: string;
  groupId: number;
  groupName: string;
  checkIn: string;
  checkOut: string | null;
  workDate: string | null;
  durationMinutes: number | null;
  status: string;
  cancelReason: string | null;
  correctionPending: boolean;
  correctionReason: string | null;
  reviewNote: string | null;
};
/** A class / Halaqa, with the teacher(s) attached to it (V5-3.2). */
type Group = { id: number; name: string; teacherIds?: number[] };
/** A teaching employee; `groupIds` lets the two selects drive each other. */
type Teacher = { id: number; name: string; groupIds?: number[]; active?: boolean; staffId?: number | null };
type Unlinked = { staffId: number | null; name: string; email: string | null };
async function readResponse(r: Response) {
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(d?.error ?? `HTTP ${r.status}: invalid server response`);
  return d;
}
const dateOf = (r: Entry) => r.workDate ?? r.checkIn.slice(0, 10);
const minutesOf = (r: Entry) => r.durationMinutes ?? (r.checkOut ? Math.max(0, Math.round((Date.parse(r.checkOut) - Date.parse(r.checkIn)) / 60000)) : 0);

/**
 * Teacher hours: declaration, review, cancellation and the V5 correction flow.
 * - Teachers declare and may edit their own PENDING hours.
 * - Approved hours are locked: changing them requires a correction request that
 *   management resolves (never a silent overwrite).
 * - Hours in a month whose payroll is already paid are frozen server-side.
 */
export function TeacherAttendancePanel({ school, admin, lang }: { school: School; admin: boolean; lang: "en" | "fr" | "ar" }) {
  const tr = (en: string, fr: string, ar: string) => (lang === "ar" ? ar : lang === "fr" ? fr : en);
  const [data, setData] = useState<{ groups: Group[]; teachers: Teacher[]; unlinked?: Unlinked[]; records: Entry[] }>({
    groups: [],
    teachers: [],
    unlinked: [],
    records: [],
  });
  const [teacherId, setTeacher] = useState(0),
    [groupId, setGroup] = useState(0),
    [date, setDate] = useState(""),
    [hours, setHours] = useState("2"),
    [edit, setEdit] = useState<number | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [month, setMonth] = useState("");
  const send = useCallback((url: string, init?: RequestInit) => (school === "otrojah" ? authFetch(url, init) : aqFetch(url, init)), [school]);
  const load = useCallback(async () => {
    const r = await send(`/api/teacher-attendance?school=${school}`);
    const d = await readResponse(r);
    return d;
  }, [school, send]);
  useEffect(() => {
    let active = true;
    void load()
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e: unknown) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [load]);

  async function action(action: string, recordId?: number, extra?: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await send("/api/teacher-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ school, action, recordId, teacherId, groupId, workDate: date, minutes: Math.round(Number(hours) * 60), ...extra }),
      });
      await readResponse(r);
      setData(await load());
      setEdit(null);
      if (action === "request-correction") setNotice(tr("Correction requested.", "Demande de correction envoyée.", "تم إرسال طلب التصحيح."));
      if (action === "cancel") setNotice(tr("Session cancelled.", "Séance annulée.", "تم إلغاء الجلسة."));
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function downloadCsv() {
    try {
      const response = await send(`/api/teacher-attendance?school=${school}&format=csv`);
      if (!response.ok) throw new Error(tr("Export failed.", "Échec de l'export.", "فشل التصدير."));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `teacher-attendance-${school}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(String((e as Error).message));
    }
  }

  const rows = data.records.filter((r) => !month || dateOf(r).startsWith(month));
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (r.status === "approved") {
      const key = `${r.teacherName} / ${dateOf(r).slice(0, 7)}`;
      totals.set(key, (totals.get(key) ?? 0) + minutesOf(r));
    }
  }
  // ── Class ⇄ teacher linkage ────────────────────────────────────────────────
  // Otrojah: one teacher per class. Ahl Al-Quran: several teachers per Halaqa.
  const groupsOfTeacher = (id: number) => data.groups.filter((g) => (g.teacherIds ?? []).includes(id));
  const teachersOfGroup = (id: number) => data.teachers.filter((t) => (data.groups.find((g) => g.id === id)?.teacherIds ?? []).includes(t.id));
  const groupNamesOf = (ids: number[] | undefined) =>
    (ids ?? []).map((id) => data.groups.find((g) => g.id === id)?.name ?? `#${id}`);
  const selectedGroupTeachers = groupId ? teachersOfGroup(groupId) : [];
  const selectedTeacherGroups = teacherId ? groupsOfTeacher(teacherId) : [];
  // Narrow the class list to the chosen teacher, unless that would hide the
  // current selection or the teacher has no class at all.
  const groupOptions = teacherId && selectedTeacherGroups.length > 0 ? selectedTeacherGroups : data.groups;

  const statusLabel = (status: string) =>
    status === "approved"
      ? tr("Approved", "Approuvé", "معتمد")
      : status === "rejected"
        ? tr("Rejected", "Refusé", "مرفوض")
        : status === "cancelled"
          ? tr("Cancelled", "Annulé", "ملغى")
          : tr("Pending", "En attente", "قيد المراجعة");

  return (
    <section className="space-y-4 rounded-xl border bg-white p-5 text-gray-900" dir={lang === "ar" ? "rtl" : "ltr"}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{tr("Teacher attendance", "Présence des enseignants", "حضور المعلمين")}</h2>
        <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => void downloadCsv()}>
          {tr("Export CSV", "Exporter CSV", "تصدير CSV")}
        </button>
      </header>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {notice && <p className="text-emerald-800">{notice}</p>}
      {admin && (data.unlinked ?? []).length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            {tr(
              `${data.unlinked?.length} teaching employee(s) still have no login account, so their hours cannot be recorded yet:`,
              `${data.unlinked?.length} enseignant(s) n'ont pas encore de compte, leurs heures ne peuvent donc pas être saisies :`,
              `${data.unlinked?.length} معلم/معلمة بلا حساب، لا يمكن تسجيل ساعاتهم بعد:`,
            )}
          </p>
          <ul className="my-1 list-inside list-disc">
            {(data.unlinked ?? []).map((row) => (
              <li key={`${row.staffId}-${row.email}`}>
                {row.name}
                {row.email ? ` · ${row.email}` : tr(" · e-mail missing", " · e-mail manquant", " · البريد مفقود")}
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} className="rounded border border-amber-700 px-3 py-1" onClick={() => void action("repair-teacher-accounts")}>
            {tr("Link accounts now", "Créer / lier les comptes maintenant", "ربط الحسابات الآن")}
          </button>
        </div>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void action(edit === null ? "declare" : "edit", edit ?? undefined);
        }}
      >
        {admin && (
          <label>
            {tr("Teacher", "Enseignant", "المعلم")}
            <select
              required
              className="block rounded border p-2"
              value={teacherId || ""}
              onChange={(e) => {
                const next = Number(e.target.value);
                setTeacher(next);
                // Choosing a teacher reveals their class directly (and only it).
                const classes = next ? groupsOfTeacher(next) : [];
                if (classes.length === 1) setGroup(classes[0].id);
                else if (classes.length > 1) setGroup(0);
              }}
            >
              <option value="">—</option>
              {data.teachers.map((t) => {
                const classes = groupNamesOf(t.groupIds);
                const label = school === "otrojah" ? tr("class", "classe", "قسم") : tr("Halaqa", "halaqa", "حلقة");
                return (
                  <option key={t.id} value={t.id}>
                    {classes.length ? `${t.name} — ${label} ${classes.join(", ")}` : `${t.name} — ${tr("no class yet", "aucune classe", "دون حلقة")}`}
                  </option>
                );
              })}
            </select>
          </label>
        )}
        <label>
          {school === "otrojah" ? tr("Class", "Classe", "القسم") : tr("Halaqa", "Halaqa", "الحلقة")}
          <select
            required
            className="block rounded border p-2"
            value={groupId || ""}
            onChange={(e) => {
              const next = Number(e.target.value);
              setGroup(next);
              // Choosing a class reveals its teacher in the next column.
              const teachers = next ? teachersOfGroup(next) : [];
              if (teachers.length === 1) setTeacher(teachers[0].id);
            }}
          >
            <option value="">—</option>
            {groupOptions.map((g) => {
              const names = (g.teacherIds ?? []).map((id) => data.teachers.find((t) => t.id === id)?.name).filter(Boolean);
              return (
                <option key={g.id} value={g.id}>
                  {names.length ? `${g.name} — ${names.join(", ")}` : `${g.name} — ${tr("no teacher yet", "sans enseignant", "دون معلم")}`}
                </option>
              );
            })}
          </select>
        </label>
        {admin && (selectedGroupTeachers.length > 0 || selectedTeacherGroups.length > 0) && (
          <p className="w-full text-xs text-gray-600">
            {selectedGroupTeachers.length > 0 && (
              <span>
                {tr("Teacher of this group:", "Enseignant de ce groupe :", "معلم هذه المجموعة:")}{" "}
                <strong>{selectedGroupTeachers.map((t) => t.name).join(", ")}</strong>
              </span>
            )}
            {selectedGroupTeachers.length > 0 && selectedTeacherGroups.length > 0 && " · "}
            {selectedTeacherGroups.length > 0 && (
              <span>
                {tr("Groups of this teacher:", "Classes de cet enseignant :", "مجموعات هذا المعلم:")}{" "}
                <strong>{selectedTeacherGroups.map((g) => g.name).join(", ")}</strong>
              </span>
            )}
          </p>
        )}
        <label>
          {tr("Date", "Date", "التاريخ")}
          <input
            required
            type="date"
            max={new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}
            className="block rounded border p-2"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          {tr("Hours worked", "Heures effectuées", "ساعات العمل")}
          <input required type="number" min="0.01" max="24" step="any" className="block w-28 rounded border p-2" value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
        <button disabled={busy} className="rounded bg-emerald-800 p-2 text-white">
          {edit !== null ? tr("Save changes", "Enregistrer", "حفظ التعديلات") : tr("Add hours", "Ajouter les heures", "إضافة الساعات")}
        </button>
        {edit !== null && (
          <button type="button" onClick={() => setEdit(null)}>
            {tr("Cancel", "Annuler", "إلغاء")}
          </button>
        )}
      </form>
      <label>
        {tr("Month", "Mois", "الشهر")} <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </label>
      {admin && (
        <div>
          <h3 className="font-semibold">{tr("Approved monthly hours", "Heures mensuelles approuvées", "الساعات الشهرية المعتمدة")}</h3>
          {[...totals].map(([key, m]) => (
            <p key={key}>
              {key}: {(m / 60).toFixed(2)} h
            </p>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {[
                tr("Teacher", "Enseignant", "المعلم"),
                tr("Group", "Groupe", "المجموعة"),
                tr("Date", "Date", "التاريخ"),
                tr("Hours", "Heures", "الساعات"),
                tr("Status", "Statut", "الحالة"),
                tr("Actions", "Actions", "الإجراءات"),
              ].map((label, index) => (
                <th key={index} className="p-2 text-start">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td>{r.teacherName}</td>
                <td>{r.groupName}</td>
                <td>{dateOf(r)}</td>
                <td>{minutesOf(r) ? (minutesOf(r) / 60).toFixed(2) : "—"}</td>
                <td>
                  {statusLabel(r.status)}
                  {r.correctionPending && (
                    <span className="ms-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                      {tr("Correction requested", "Correction demandée", "طلب تصحيح")}
                    </span>
                  )}
                  {r.cancelReason && <span className="block text-xs text-gray-500">{r.cancelReason}</span>}
                </td>
                <td className="space-x-2">
                  <button
                    disabled={busy || r.status === "cancelled" || r.status === "rejected" || (!admin && r.status !== "pending")}
                    onClick={() => {
                      setEdit(r.id);
                      setTeacher(r.teacherId);
                      setGroup(r.groupId);
                      setDate(dateOf(r));
                      setHours(String(minutesOf(r) / 60));
                    }}
                  >
                    {tr("Edit", "Modifier", "تعديل")}
                  </button>
                  {admin && r.status === "pending" && minutesOf(r) > 0 && (
                    <>
                      <button disabled={busy} onClick={() => void action("approve", r.id)}>
                        {tr("Approve", "Approuver", "اعتماد")}
                      </button>
                      <button disabled={busy} onClick={() => void action("reject", r.id)}>
                        {tr("Reject", "Refuser", "رفض")}
                      </button>
                    </>
                  )}
                  {!admin && r.status === "approved" && !r.correctionPending && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const reason = window.prompt(tr("Explain the correction needed:", "Expliquez la correction nécessaire :", "اشرح التصحيح المطلوب:"), "");
                        if (reason) void action("request-correction", r.id, { note: reason });
                      }}
                    >
                      {tr("Request correction", "Demander une correction", "طلب تصحيح")}
                    </button>
                  )}
                  {admin && r.correctionPending && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => {
                          setEdit(r.id);
                          setTeacher(r.teacherId);
                          setGroup(r.groupId);
                          setDate(dateOf(r));
                          setHours(String(minutesOf(r) / 60));
                          setNotice(tr("Adjust the values above, then save.", "Ajustez les valeurs ci-dessus puis enregistrez.", "عدّل القيم أعلاه ثم احفظ."));
                        }}
                      >
                        {tr("Apply correction", "Appliquer la correction", "تطبيق التصحيح")}
                      </button>
                      <button disabled={busy} onClick={() => void action("reject-correction", r.id, { note: "Refusée" })}>
                        {tr("Dismiss", "Rejeter", "رفض الطلب")}
                      </button>
                    </>
                  )}
                  {admin && r.status !== "cancelled" && r.status !== "rejected" && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const reason = window.prompt(tr("Cancellation reason:", "Motif d'annulation :", "سبب الإلغاء:"), "");
                        if (reason) void action("cancel", r.id, { note: reason, reason });
                      }}
                    >
                      {tr("Cancel", "Annuler", "إلغاء")}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
