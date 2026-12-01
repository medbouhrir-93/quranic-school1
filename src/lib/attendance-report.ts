/**
 * V5.4 — Rapport de présence mensuel, par élève et par classe.
 *
 * Jusqu'ici, les présences ne pouvaient qu'être SAISIES : il n'existait aucun
 * moyen de les relire dans le temps, ni de les exporter. Un parent qui demande
 * « combien d'absences en novembre ? » obligeait la direction à compter à la main.
 *
 * Ce module construit le rapport, sans accès à la base, pour qu'il soit testable
 * et qu'un changement de statut ne puisse pas modifier un chiffre en silence.
 *
 * Conventions :
 *   - `late` (retard) compte comme une présence dans le taux, mais reste compté
 *     à part : un retard n'est pas une absence, et il ne doit pas disparaître ;
 *   - `excused` (absence justifiée) est une absence, distinguée de l'injustifiée ;
 *   - les jours SANS enregistrement ne comptent ni comme présence ni comme
 *     absence : le taux porte sur les jours réellement renseignés. Inventer des
 *     absences à partir d'un oubli de saisie serait faux.
 */

export type AttendanceRow = {
  studentId: number;
  classId: number | null;
  date: string;
  status: string;
  notes?: string | null;
};

export type StudentRef = { id: number; name: string; classId: number | null; status?: string };
export type ClassRef = { id: number; name: string };

export type StudentReport = {
  studentId: number;
  studentName: string;
  className: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  recorded: number;
  /** Présences + retards, en pourcentage des jours renseignés. */
  rate: number | null;
};

export type MonthlyReport = {
  period: string;
  from: string;
  to: string;
  students: StudentReport[];
  totals: { present: number; late: number; absent: number; excused: number; recorded: number; rate: number | null };
};

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidPeriod(period: string): boolean {
  return MONTH.test(period.trim());
}

/** Bornes incluses d'un mois `YYYY-MM`, sans dépendre du fuseau du serveur. */
export function periodBounds(period: string): { from: string; to: string } | null {
  const match = MONTH.exec(period.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${match[1]}-${match[2]}-01`, to: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}` };
}

function rateOf(present: number, late: number, recorded: number): number | null {
  if (!recorded) return null;
  return Math.round(((present + late) / recorded) * 1000) / 10;
}

export function buildMonthlyReport(input: {
  period: string;
  rows: AttendanceRow[];
  students: StudentRef[];
  classes: ClassRef[];
}): MonthlyReport {
  const bounds = periodBounds(input.period);
  if (!bounds) throw new Error(`Période invalide : ${input.period} (attendu YYYY-MM)`);

  const classNames = new Map(input.classes.map((entry) => [entry.id, entry.name]));
  const byStudent = new Map<number, StudentReport>();

  for (const student of input.students) {
    // Un élève archivé reste dans l'historique : ses présences passées existent,
    // et les effacer fausserait les totaux de la classe.
    byStudent.set(student.id, {
      studentId: student.id,
      studentName: student.name,
      className: student.classId !== null ? classNames.get(student.classId) ?? "—" : "—",
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      recorded: 0,
      rate: null,
    });
  }

  for (const row of input.rows) {
    if (row.date < bounds.from || row.date > bounds.to) continue;
    const entry = byStudent.get(row.studentId);
    if (!entry) continue;
    if (row.status === "present") entry.present += 1;
    else if (row.status === "late") entry.late += 1;
    else if (row.status === "absent") entry.absent += 1;
    else if (row.status === "excused") entry.excused += 1;
    else continue; // statut inconnu : ignoré, jamais compté au hasard
    entry.recorded += 1;
  }

  const students = [...byStudent.values()]
    .map((entry) => ({ ...entry, rate: rateOf(entry.present, entry.late, entry.recorded) }))
    .sort((left, right) => left.className.localeCompare(right.className, "fr") || left.studentName.localeCompare(right.studentName, "fr"));

  const totals = students.reduce(
    (sum, entry) => ({
      present: sum.present + entry.present,
      late: sum.late + entry.late,
      absent: sum.absent + entry.absent,
      excused: sum.excused + entry.excused,
      recorded: sum.recorded + entry.recorded,
      rate: null as number | null,
    }),
    { present: 0, late: 0, absent: 0, excused: 0, recorded: 0, rate: null as number | null },
  );
  totals.rate = rateOf(totals.present, totals.late, totals.recorded);

  return { period: input.period, from: bounds.from, to: bounds.to, students, totals };
}

function cell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV prêt pour Excel : séparateur virgule, BOM UTF-8 ajouté par la route. */
/**
 * V5-6.26 — Totaux par classe, pour l'écran de statistiques.
 *
 * Le CSV portait déjà ces totaux ligne à ligne ; l'écran a besoin de la même
 * chose, mais triée par classe et avec le nombre d'élèves. Fonction pure : un
 * changement de statut ne peut pas déplacer un chiffre sans qu'un test tombe.
 */
export type ClassSummary = {
  classId: number | null;
  className: string;
  students: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  recorded: number;
  /** Présences + retards, en pourcentage des jours renseignés (null si rien). */
  rate: number | null;
};

export function classSummary(report: MonthlyReport): ClassSummary[] {
  const byClass = new Map<string, ClassSummary & { ids: Set<number> }>();
  const keyOf = (className: string) => className;

  for (const student of report.students) {
    const key = keyOf(student.className);
    const entry =
      byClass.get(key) ??
      {
        classId: null,
        className: student.className,
        students: 0,
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        recorded: 0,
        rate: null,
        ids: new Set<number>(),
      };
    // Un élève compté une seule fois, même s'il apparaît dans plusieurs lignes.
    if (!entry.ids.has(student.studentId)) {
      entry.ids.add(student.studentId);
      entry.students += 1;
    }
    entry.present += student.present;
    entry.late += student.late;
    entry.absent += student.absent;
    entry.excused += student.excused;
    entry.recorded += student.recorded;
    byClass.set(key, entry);
  }

  return [...byClass.values()]
    .map(({ ids: _ids, ...rest }) => ({
      ...rest,
      rate: rest.recorded ? Math.round(((rest.present + rest.late) / rest.recorded) * 100) : null,
    }))
    .sort((a, b) => a.className.localeCompare(b.className, "fr"));
}

export function reportToCsv(report: MonthlyReport): string {
  const lines = [
    ["Période", "Élève", "Classe", "Présences", "Retards", "Absences", "Absences justifiées", "Jours renseignés", "Taux de présence (%)"],
    ...report.students.map((entry) => [
      report.period,
      entry.studentName,
      entry.className,
      entry.present,
      entry.late,
      entry.absent,
      entry.excused,
      entry.recorded,
      entry.rate === null ? "" : entry.rate.toFixed(1),
    ]),
    [
      report.period,
      "TOTAL",
      "",
      report.totals.present,
      report.totals.late,
      report.totals.absent,
      report.totals.excused,
      report.totals.recorded,
      report.totals.rate === null ? "" : report.totals.rate.toFixed(1),
    ],
  ];
  return lines.map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
