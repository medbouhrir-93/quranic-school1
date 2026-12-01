"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarRange, Check, Download, FileUp, Lock, Plus, Unlock, UserPlus, Users, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Badge, Button, EmptyState, SectionHeading } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * V5-6.17 — Année scolaire et réinscriptions.
 *
 * Deux gestes seulement, mais dans le bon ordre :
 *   1. préparer puis **ouvrir** une année (une seule à la fois) ;
 *   2. réinscrire des élèves dans cette année — en lot, avec une classe cible —
 *      puis **valider** chaque réinscription.
 *
 * L'écran ne déplace personne avant validation : une réinscription en attente
 * laisse l'élève dans sa classe actuelle. C'est ce que la direction attend d'un
 * outil de rentrée, et c'est ce que la route applique.
 *
 * V5-6.22 — la liste de rentrée peut être un **classeur Excel** envoyé tel quel.
 * L'école n'a plus à enregistrer en CSV : le classeur est transmis, l'aperçu est
 * le même que pour un CSV, et un fichier au mauvais format (.xls, PDF, photo)
 * est refusé avant l'envoi avec le geste à faire.
 */

type Year = { id: number; label: string; startsOn: string; endsOn: string; status: string };
type RosterEntry = {
  studentId: number;
  name: string;
  admissionNo: string;
  studentStatus: string;
  classId: number | null;
  className: string | null;
  enrolmentId: number | null;
  enrolmentStatus: "not_enrolled" | "pending" | "confirmed" | "refused" | "withdrawn";
  reactivates: boolean;
};
type Roster = {
  year: Year | null;
  entries: RosterEntry[];
  counts: { total: number; notEnrolled: number; pending: number; confirmed: number; refused: number; withdrawn: number };
};

/** V5-6.19 — aperçu d'un fichier d'inscriptions, tel que la route le renvoie. */
type IntakeEntry = {
  line: number;
  name: string;
  admissionNo: string;
  age: number | null;
  /** V5-6.24 — identité lue dans le fichier. */
  birthDate: string | null;
  gender: "male" | "female" | null;
  guardianName: string;
  guardianPhone: string;
  level: string;
  className: string;
  classId: number | null;
  status: "new" | "existing" | "rejected";
  reason: string | null;
};
type IntakePreview = {
  ok: boolean;
  error: string | null;
  entries: IntakeEntry[];
  counts: { total: number; new: number; existing: number; rejected: number };
};
type IntakeReport = {
  created: number;
  enrolled: number;
  rejected: { line: number; name: string; reason: string }[];
  message: string;
};

/** V5-6.22 — un classeur part en base64 : `btoa` n'accepte que des caractères, on découpe. */
async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const step = 8192;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return btoa(binary);
}

const TONE: Record<RosterEntry["enrolmentStatus"], "neutral" | "gold" | "green" | "red"> = {
  not_enrolled: "neutral",
  pending: "gold",
  confirmed: "green",
  refused: "red",
  withdrawn: "neutral",
};

export function AcademicYearPanel() {
  const { t } = useI18n();
  const [years, setYears] = useState<Year[]>([]);
  const [nextLabel, setNextLabel] = useState("");
  const [yearId, setYearId] = useState<number | null>(null);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [classOptions, setClassOptions] = useState<{ id: number; name: string }[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [targetClass, setTargetClass] = useState<string>("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "not_enrolled" | "pending" | "confirmed">("all");
  const [form, setForm] = useState({ label: "", startsOn: "", endsOn: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // V5-6.19 — nouvel élève
  const [newStudent, setNewStudent] = useState({ name: "", admissionNo: "", age: "", level: "Foundation", classId: "", note: "" });
  const [confirmNow, setConfirmNow] = useState(true);
  // V5-6.19 — import CSV ; V5-6.22 — import d'un classeur Excel (.xlsx)
  const [intakeCsv, setIntakeCsv] = useState("");
  const [intakeXlsx, setIntakeXlsx] = useState("");
  const [intakeName, setIntakeName] = useState("");
  const [preview, setPreview] = useState<IntakePreview | null>(null);
  const [report, setReport] = useState<IntakeReport | null>(null);

  const loadYears = useCallback(async () => {
    const response = await fetch("/api/academic-years");
    const json = await response.json();
    if (!response.ok) throw new Error(json.error ?? "Erreur");
    return json as { years: Year[]; nextLabel: string };
  }, []);

  const loadRoster = useCallback(async (id: number) => {
    const response = await fetch(`/api/academic-years/enrollments?yearId=${id}`);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error ?? "Erreur");
    return json as { roster: Roster; classes: { id: number; name: string }[] };
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = await loadYears();
        if (!alive) return;
        setYears(data.years);
        setNextLabel(data.nextLabel);
        setForm((current) => (current.label ? current : { ...current, label: data.nextLabel }));
        const active = data.years.find((year) => year.status === "active") ?? data.years[0] ?? null;
        if (active) setYearId(active.id);
        setError(null);
      } catch (caught) {
        if (alive) setError(caught instanceof Error ? caught.message : "Erreur");
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadYears]);

  useEffect(() => {
    let alive = true;
    if (yearId === null) return;
    void (async () => {
      try {
        const data = await loadRoster(yearId);
        if (!alive) return;
        setRoster(data.roster);
        setClassOptions(data.classes);
        setSelected([]);
      } catch (caught) {
        if (alive) setError(caught instanceof Error ? caught.message : "Erreur");
      }
    })();
    return () => {
      alive = false;
    };
  }, [yearId, loadRoster]);

  async function refreshYears(preferred?: number) {
    const data = await loadYears();
    setYears(data.years);
    setNextLabel(data.nextLabel);
    const target = preferred ?? yearId ?? data.years[0]?.id ?? null;
    if (target) {
      setYearId(target);
      const loaded = await loadRoster(target);
      setRoster(loaded.roster);
      setClassOptions(loaded.classes);
    }
  }

  async function createYear() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/academic-years", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Création impossible.");
      setNotice(t(json.message ?? "Année créée."));
      await refreshYears(json.row.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(id: number, status: "active" | "closed") {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/academic-years", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Changement impossible.");
      setNotice(t(json.message ?? "Année mise à jour."));
      await refreshYears(id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function enrolSelection() {
    if (!yearId || !selected.length) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/academic-years/enrollments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ yearId, studentIds: selected, classId: targetClass ? Number(targetClass) : null }),
      });
      const json = await response.json();
      if (!response.ok && !json.skipped) throw new Error(json.error ?? "Réinscription impossible.");
      const skipped: { name: string | null; reason: string }[] = json.skipped ?? [];
      setNotice(
        `${json.message ?? ""}${skipped.length ? ` · ${skipped.slice(0, 3).map((row) => `${row.name ?? "élève"} : ${row.reason}`).join(" · ")}` : ""}`,
      );
      const data = yearId ? await loadRoster(yearId) : null;
      if (data) {
        setRoster(data.roster);
        setClassOptions(data.classes);
      }
      setSelected([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function decide(entry: RosterEntry, decision: "confirmed" | "refused") {
    if (!entry.enrolmentId || !yearId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/academic-years/enrollments", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: entry.enrolmentId, decision }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Décision impossible.");
      setNotice(t(json.message ?? "Décision enregistrée."));
      const data = await loadRoster(yearId);
      setRoster(data.roster);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  /** V5-6.19 — créer un élève puis l'inscrire dans l'année affichée. */
  async function addStudent() {
    if (!yearId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setReport(null);
    try {
      const response = await fetch("/api/academic-years/registrations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          yearId,
          name: newStudent.name,
          admissionNo: newStudent.admissionNo || undefined,
          age: newStudent.age,
          level: newStudent.level,
          classId: newStudent.classId ? Number(newStudent.classId) : null,
          note: newStudent.note || undefined,
          confirm: confirmNow,
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Inscription impossible.");
      setNotice(t(json.message ?? "Élève inscrit."));
      setNewStudent({ name: "", admissionNo: "", age: "", level: "Foundation", classId: "", note: "" });
      const data = await loadRoster(yearId);
      setRoster(data.roster);
      setClassOptions(data.classes);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  /** V5-6.19 — envoie le fichier à la route : aperçu (`commit:false`) ou import. */
  async function sendIntake(commit: boolean) {
    if (!yearId || (!intakeCsv.trim() && !intakeXlsx)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    if (commit) setReport(null);
    try {
      const response = await fetch("/api/academic-years/registrations", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        // Un seul champ est envoyé : le classeur s'il y en a un, sinon le texte CSV.
        body: JSON.stringify(
          intakeXlsx ? { yearId, xlsx: intakeXlsx, commit, confirm: confirmNow } : { yearId, csv: intakeCsv, commit, confirm: confirmNow },
        ),
      });
      const json = await response.json();
      if (!response.ok) {
        // Un fichier refusé en bloc (en-tête manquant) n'a pas d'aperçu : on l'affiche tel quel.
        if (json.preview) setPreview(json.preview as IntakePreview);
        throw new Error(json.error ?? "Import refusé.");
      }
      if (!commit) {
        setPreview(json.preview as IntakePreview);
        setNotice(t(String(json.summary ?? "")));
      } else {
        const done = json as IntakeReport;
        setReport(done);
        setPreview(null);
        setNotice(t(done.message));
        const data = await loadRoster(yearId);
        setRoster(data.roster);
        setClassOptions(data.classes);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function readIntakeFile(file: File | null) {
    setError(null);
    setNotice(null);
    setPreview(null);
    setReport(null);
    if (!file) return;
    if (file.size > 2_000_000) {
      setError(t("This file is larger than 2 MB: split the list into several imports."));
      return;
    }
    const isXlsx = /\.xlsx$/i.test(file.name);
    if (!isXlsx && !/\.csv$/i.test(file.name)) {
      // Un `.xls` (Excel 97-2003) est un format binaire tout différent : plutôt que
      // d'échouer à la lecture, on dit tout de suite le geste à faire.
      setError(
        /\.xls$/i.test(file.name)
          ? t("The old .xls format cannot be read. In Excel: File → Save as → Excel workbook (.xlsx).")
          : t("Excel workbook (.xlsx) or CSV expected."),
      );
      return;
    }
    setIntakeName(file.name);
    if (isXlsx) {
      setIntakeCsv("");
      setIntakeXlsx(await fileToBase64(file));
      return;
    }
    setIntakeXlsx("");
    setIntakeCsv(await file.text());
  }

  const hasIntakeFile = Boolean(intakeXlsx) || intakeCsv.trim().length > 0;

  const currentYear = useMemo(() => years.find((year) => year.status === "active") ?? null, [years]);

  const visibleEntries = useMemo(() => {
    if (!roster) return [];
    const term = search.trim().toLowerCase();
    return roster.entries.filter((entry) => {
      const matchesTerm = !term || `${entry.name} ${entry.admissionNo}`.toLowerCase().includes(term);
      const matchesFilter = filter === "all" || entry.enrolmentStatus === filter;
      return matchesTerm && matchesFilter;
    });
  }, [roster, search, filter]);

  const selectable = visibleEntries.filter((entry) => entry.enrolmentStatus === "not_enrolled" || entry.enrolmentStatus === "refused" || entry.enrolmentStatus === "withdrawn");

  return (
    <div className="space-y-5">
      <section className="card p-5 sm:p-6">
        <SectionHeading
          eyebrow={t("School calendar")}
          title={t("Academic years")}
          description={t("One year is open at a time. Opening a year does not touch past records: attendance, memorisation and payments stay where they are.")}
        />
        {error && <p className="mb-4 flex items-start gap-2 rounded-xl border border-[#f0d5ce] bg-[#fdf1ee] px-3.5 py-3 text-[11px] leading-5 text-[#a74c3e]"><AlertCircle size={14} className="mt-0.5 shrink-0" />{error}</p>}
        {notice && <p className="mb-4 flex items-start gap-2 rounded-xl border border-[#d6e2d4] bg-[#f0f5ec] px-3.5 py-3 text-[11px] leading-5 text-forest-800"><Check size={14} className="mt-0.5 shrink-0" />{notice}</p>}

        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <input className="input" placeholder={t("2026-2027")} value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} />
          <input className="input" type="date" value={form.startsOn} onChange={(event) => setForm({ ...form, startsOn: event.target.value })} />
          <input className="input" type="date" value={form.endsOn} onChange={(event) => setForm({ ...form, endsOn: event.target.value })} />
          <Button loading={busy} onClick={() => void createYear()} disabled={!form.label.trim() || !form.startsOn || !form.endsOn}>
            <Plus size={14} />
            {t("Add academic year")}
            {nextLabel && form.label === nextLabel ? "" : ""}
          </Button>
        </div>
        <p className="mt-2 text-[10px] text-[#8b958d]">
          {t("Suggested label")} : {nextLabel || "—"} · {t("dates must not overlap another year")}
        </p>

        <div className="mt-5 space-y-2">
          {years.length === 0 ? (
            <EmptyState icon={CalendarRange} title={t("No academic year yet")} description={t("Create the first year, then open it. Students can only be re-enrolled into an open or prepared year.")} />
          ) : (
            years.map((year) => (
              <div key={year.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border p-3", year.status === "active" ? "border-[#b8ccb9] bg-[#f2f7ee]" : "border-[#e4e8e0]")}>
                <button className="text-start" onClick={() => setYearId(year.id)}>
                  <p className="text-xs font-semibold text-forest-950">{year.label}</p>
                  <p className="mt-1 text-[10px] text-[#879189]">{year.startsOn} → {year.endsOn}</p>
                </button>
                <Badge tone={year.status === "active" ? "green" : year.status === "closed" ? "neutral" : "gold"}>
                  {t(year.status === "active" ? "Current year" : year.status === "closed" ? "Closed" : "Prepared")}
                </Badge>
                <span className="ms-auto flex items-center gap-1.5">
                  {year.status !== "active" && (
                    <Button size="sm" variant="secondary" loading={busy} onClick={() => void setStatus(year.id, "active")}>
                      <Unlock size={12} />
                      {t("Open")}
                    </Button>
                  )}
                  {year.status === "active" && (
                    <Button size="sm" variant="secondary" loading={busy} onClick={() => void setStatus(year.id, "closed")}>
                      <Lock size={12} />
                      {t("Close")}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setYearId(year.id)}>{t("Roster")}</Button>
                </span>
              </div>
            ))
          )}
        </div>
        {!currentYear && years.length > 0 && (
          <p className="mt-3 rounded-xl bg-[#f8efd9] px-3.5 py-2.5 text-[11px] font-semibold text-[#94671e]">
            {t("No year is open: re-enrolments can be prepared, but validate them after opening the year.")}
          </p>
        )}
      </section>

      {/* V5-6.19 — les élèves qui n'existent pas encore. Deux gestes, un seul écran. */}
      {roster?.year && (
        <section className="card p-5 sm:p-6">
          <SectionHeading
            eyebrow={t("New enrolments")}
            title={`${t("New enrolments for")} ${roster.year.label}`}
            description={t("A new student can be added one by one, or imported from the school's spreadsheet. A rejected line never cancels the file: it comes back with its line number.")}
          />

          <div className="rounded-2xl border border-[#e6eae1] bg-[#fafbf7] p-4">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#8c6423]">
              <UserPlus size={14} />
              {t("Add a student")}
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
              <input className="input sm:col-span-2" placeholder={t("Full name")} value={newStudent.name} onChange={(event) => setNewStudent({ ...newStudent, name: event.target.value })} />
              <input className="input" placeholder={t("Admission no (optional)")} value={newStudent.admissionNo} onChange={(event) => setNewStudent({ ...newStudent, admissionNo: event.target.value })} />
              <input className="input" placeholder={t("Age")} inputMode="numeric" value={newStudent.age} onChange={(event) => setNewStudent({ ...newStudent, age: event.target.value })} />
              <select className="input" value={newStudent.level} onChange={(event) => setNewStudent({ ...newStudent, level: event.target.value })}>
                <option value="Foundation">Foundation</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
              <select className="input" value={newStudent.classId} onChange={(event) => setNewStudent({ ...newStudent, classId: event.target.value })}>
                <option value="">{t("Unassigned")}</option>
                {classOptions.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input className="input flex-1" placeholder={t("Note for the enrolment record (optional)")} value={newStudent.note} onChange={(event) => setNewStudent({ ...newStudent, note: event.target.value })} />
              <label className="flex items-center gap-2 text-[11px] font-semibold text-[#637268]">
                <input type="checkbox" checked={confirmNow} onChange={(event) => setConfirmNow(event.target.checked)} />
                {t("Enrol immediately (validated)")}
              </label>
              <Button loading={busy} disabled={newStudent.name.trim().length < 2 || !newStudent.age.trim()} onClick={() => void addStudent()}>
                <Plus size={14} />
                {t("Add and enrol")}
              </Button>
            </div>
            <p className="mt-2 text-[10px] leading-4 text-[#8b958d]">
              {t("With the box ticked, the enrolment is validated as soon as it is created. Untick it to prepare the enrolment and validate it later, line by line.")}
            </p>
          </div>

          <div className="mt-4 rounded-2xl border border-[#e6eae1] bg-white p-4">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#8c6423]">
              <FileUp size={14} />
              {t("Import a list of students (Excel or CSV)")}
            </h3>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={(event) => void readIntakeFile(event.target.files?.[0] ?? null)}
                className="text-[11px]"
              />
              {/* Le classeur d'abord : c'est le format où l'école travaille. */}
              <a
                className="btn btn-ghost inline-flex items-center gap-1.5 text-[11px]"
                href={`/api/academic-years/registrations?yearId=${roster.year.id}&template=1&format=xlsx`}
              >
                <Download size={13} />
                {t("Download the Excel model")}
              </a>
              <a className="btn btn-ghost inline-flex items-center gap-1.5 text-[11px] opacity-70" href={`/api/academic-years/registrations?yearId=${roster.year.id}&template=1`}>
                {t("CSV model")}
              </a>
              {intakeName && <span className="text-[10px] text-[#8b958d]">{intakeName}</span>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" loading={busy} disabled={!hasIntakeFile} onClick={() => void sendIntake(false)}>
                {t("Check the file (nothing is written)")}
              </Button>
              <Button loading={busy} disabled={!hasIntakeFile || !preview?.ok} onClick={() => void sendIntake(true)}>
                {t("Import the valid lines")}
              </Button>
            </div>
            <p className="mt-2 text-[10px] leading-4 text-[#8b958d]">
              {t("Expected columns: name, admission no, age (or date of birth), sex, level, class, guardian, guardian phone, note. Only name and age (or date of birth) are required. The workbook may be sent as is (.xlsx) or saved as CSV UTF-8. Line numbers are the spreadsheet's own: the header is line 1.")}
            </p>

            {preview && (
              <div className="mt-4">
                <div className="flex flex-wrap gap-2 text-[10px] font-semibold">
                  <span className="rounded-full bg-[#e7f0e4] px-2.5 py-1 text-forest-800">{preview.counts.new} {t("to create")}</span>
                  <span className="rounded-full bg-[#f6eddc] px-2.5 py-1 text-[#8c6423]">{preview.counts.existing} {t("re-enrolments")}</span>
                  <span className="rounded-full bg-[#fdf1ee] px-2.5 py-1 text-[#a74c3e]">{preview.counts.rejected} {t("rejected lines")}</span>
                </div>
                <div className="scroll-thin mt-2 max-h-72 overflow-auto">
                  <table className="w-full min-w-[620px] text-start text-[11px]">
                    <thead>
                      <tr className="border-b border-[#e4e8e0] text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">
                        <th className="pb-2 pe-2 text-start">{t("Line")}</th>
                        <th className="pb-2 pe-3 text-start">{t("Student")}</th>
                        <th className="pb-2 pe-3 text-start">{t("Class")}</th>
                        <th className="pb-2 pe-3 text-start">{t("Result")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.entries.map((entry) => (
                        <tr key={`${entry.line}-${entry.name}`} className="border-b border-[#eef1eb] last:border-0">
                          <td className="py-1.5 pe-2 text-[#9aa29b]">{entry.line}</td>
                          <td className="py-1.5 pe-3">
                            <span className="font-semibold text-forest-950">{entry.name || "—"}</span>
                            {/* V5-6.24 — l'identité lue dans le fichier, sous le nom :
                                ce qui a été compris, avant d'écrire quoi que ce soit. */}
                            {(entry.birthDate || entry.gender || entry.guardianName) && (
                              <span className="mt-0.5 block text-[9px] font-normal text-[#8b958d]">
                                {[
                                  entry.birthDate ? `${t("born on")} ${entry.birthDate.split("-").reverse().join("/")}` : null,
                                  entry.gender === "female" ? t("girl") : entry.gender === "male" ? t("boy") : null,
                                  entry.guardianName || null,
                                  entry.guardianPhone || null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 pe-3">{entry.className || t("Unassigned")}</td>
                          <td className="py-1.5 pe-3">
                            {entry.status === "new" && <Badge tone="green">{t("New student")}</Badge>}
                            {entry.status === "existing" && <Badge tone="gold">{t("Re-enrols an existing student")}</Badge>}
                            {entry.status === "rejected" && (
                              <span className="text-[#a74c3e]">{entry.reason ?? t("Rejected")}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {report && (
              <div className="mt-4 rounded-xl border border-[#d6e2d4] bg-[#f0f5ec] p-3">
                <p className="text-[11px] font-semibold text-forest-800">{report.message}</p>
                {report.rejected.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {report.rejected.map((row) => (
                      <li key={`${row.line}-${row.name}`} className="text-[10px] leading-4 text-[#a74c3e]">
                        {t("Line")} {row.line} · {row.name || "—"} : {row.reason}
                      </li>
                    ))}
                  </ul>
                )}
                {report.rejected.length > 0 && (
                  <p className="mt-2 text-[10px] leading-4 text-[#637268]">
                    {t("Correct only these lines in the file, then import again: students already created will not be duplicated, they will be shown as re-enrolments.")}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {roster?.year && (
        <section className="card p-5 sm:p-6">
          <SectionHeading
            eyebrow={t("Re-enrolment")}
            title={`${t("Re-enrolment for")} ${roster.year.label}`}
            description={t("Re-enrolling a student does not move them: their class changes only once you validate the re-enrolment.")}
            action={
              <a className="btn btn-ghost inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em]" href={`/api/academic-years/enrollments?yearId=${roster.year.id}&format=csv`}>
                <Download size={13} />
                {t("Export CSV")}
              </a>
            }
          />

          <div className="mb-4 grid gap-2 sm:grid-cols-4">
            {[
              { label: t("Students"), value: roster.counts.total, icon: Users },
              { label: t("Not re-enrolled"), value: roster.counts.notEnrolled, icon: X },
              { label: t("Awaiting validation"), value: roster.counts.pending, icon: CalendarRange },
              { label: t("Re-enrolled"), value: roster.counts.confirmed, icon: Check },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-3 rounded-xl border border-[#e6eae1] bg-[#fafbf7] px-3 py-2.5">
                <item.icon size={15} className="text-[#aa8546]" />
                <div>
                  <p className="font-display text-lg leading-none text-forest-950">{item.value}</p>
                  <p className="mt-1 text-[9px] uppercase tracking-[0.12em] text-[#9aa29b]">{item.label}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mb-3 grid gap-2 md:grid-cols-[1fr_190px_190px_auto]">
            <input className="input" placeholder={t("Search a student…")} value={search} onChange={(event) => setSearch(event.target.value)} />
            <select className="input" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              <option value="all">{t("All students")}</option>
              <option value="not_enrolled">{t("Not re-enrolled")}</option>
              <option value="pending">{t("Awaiting validation")}</option>
              <option value="confirmed">{t("Re-enrolled")}</option>
            </select>
            <select className="input" value={targetClass} onChange={(event) => setTargetClass(event.target.value)}>
              <option value="">{t("Keep current class")}</option>
              {classOptions.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
            <Button loading={busy} disabled={!selected.length} onClick={() => void enrolSelection()}>
              {t("Re-enrol selection")} ({selected.length})
            </Button>
          </div>

          <div className="mb-3 flex items-center gap-2 text-[10px] text-[#8b958d]">
            <button className="font-semibold underline" onClick={() => setSelected(selectable.map((entry) => entry.studentId))} disabled={!selectable.length}>
              {t("Select all not re-enrolled")} ({selectable.length})
            </button>
            {selected.length > 0 && <button className="underline" onClick={() => setSelected([])}>{t("Clear selection")}</button>}
          </div>

          {visibleEntries.length === 0 ? (
            <EmptyState icon={Users} title={t("No student matches")} description={t("Clear the search or the filter to see the full roster.")} />
          ) : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[760px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[#e4e8e0] text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">
                    <th className="w-8 pb-2" />
                    <th className="pb-2 pe-3 text-start">{t("Student")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Class")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Student status")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Re-enrolment")}</th>
                    <th className="pb-2 text-end">{t("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleEntries.map((entry) => {
                    const selectableRow = entry.enrolmentStatus === "not_enrolled" || entry.enrolmentStatus === "refused" || entry.enrolmentStatus === "withdrawn";
                    return (
                      <tr key={entry.studentId} className="border-b border-[#eef1eb] last:border-0">
                        <td className="py-2">
                          <input
                            type="checkbox"
                            aria-label={entry.name}
                            checked={selected.includes(entry.studentId)}
                            disabled={!selectableRow}
                            onChange={(event) =>
                              setSelected((current) => (event.target.checked ? [...current, entry.studentId] : current.filter((id) => id !== entry.studentId)))
                            }
                          />
                        </td>
                        <td className="py-2 pe-3">
                          <span className="block font-semibold text-forest-950">{entry.name}</span>
                          <span className="text-[9px] text-[#929b93]">{entry.admissionNo}</span>
                        </td>
                        <td className="py-2 pe-3">{entry.className ?? t("Unassigned")}</td>
                        <td className="py-2 pe-3">
                          <span className="inline-flex items-center gap-1.5">
                            {entry.studentStatus}
                            {entry.reactivates && <Badge tone="gold">{t("reactivates")}</Badge>}
                          </span>
                        </td>
                        <td className="py-2 pe-3">
                          <Badge tone={TONE[entry.enrolmentStatus]}>
                            {t(
                              entry.enrolmentStatus === "not_enrolled"
                                ? "Not re-enrolled"
                                : entry.enrolmentStatus === "pending"
                                  ? "Awaiting validation"
                                  : entry.enrolmentStatus === "confirmed"
                                    ? "Re-enrolled"
                                    : entry.enrolmentStatus === "refused"
                                      ? "Refused"
                                      : "Withdrawn",
                            )}
                          </Badge>
                        </td>
                        <td className="py-2 text-end">
                          {entry.enrolmentStatus === "pending" && (
                            <span className="inline-flex gap-1">
                              <Button size="sm" loading={busy} onClick={() => void decide(entry, "confirmed")}>
                                <Check size={12} />
                                {t("Validate")}
                              </Button>
                              <Button size="sm" variant="danger" loading={busy} onClick={() => void decide(entry, "refused")}>
                                <X size={12} />
                                {t("Refuse")}
                              </Button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
