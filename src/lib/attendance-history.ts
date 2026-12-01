/**
 * V5-6.16 — Historique individuel des présences.
 *
 * Jusqu'ici l'école pouvait saisir un registre et exporter un mois, mais un
 * parent qui demandait « combien d'absences depuis la rentrée, et lesquelles
 * sont justifiées ? » obligeait à compter à la main. Ce module construit cet
 * historique, sans base, pour qu'il soit testable et stable dans le temps.
 *
 * Conventions, identiques au rapport mensuel (V5.4), pour qu'aucun écran ne
 * contredise un autre :
 *   - un **retard** compte comme présence dans le taux, mais reste compté à part ;
 *   - une **absence justifiée** (`excused`) est une absence, distinguée de
 *     l'injustifiée — elle est reconnue, pas réclamée ;
 *   - un jour **sans enregistrement** ne compte ni comme présence ni comme
 *     absence : c'est un oubli de saisie, jamais une absence ;
 *   - une demande de justification **en attente** ne change aucun chiffre.
 */

export type HistoryAttendanceRow = {
  id: number;
  studentId: number;
  date: string;
  status: string;
  notes?: string | null;
};

export type HistoryJustification = {
  attendanceId: number;
  status: string;
  createdAt: string;
  decidedAt?: string | null;
  hasAttachment: boolean;
  reason?: string | null;
};

export type HistoryEventKind = "present" | "late" | "absence_justified" | "absence_not_justified";

export type HistoryEvent = {
  attendanceId: number;
  date: string;
  status: string;
  kind: HistoryEventKind;
  notes: string | null;
  justification: {
    status: string;
    createdAt: string;
    decidedAt: string | null;
    hasAttachment: boolean;
    reason: string | null;
  } | null;
};

export type HistoryMonth = {
  period: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  recorded: number;
  rate: number | null;
};

export type StudentAttendanceHistory = {
  studentId: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  recorded: number;
  /** Présences + retards, en pourcentage des jours renseignés. `null` si aucun jour. */
  rate: number | null;
  pendingJustifications: number;
  months: HistoryMonth[];
  events: HistoryEvent[];
};

function rateOf(present: number, late: number, recorded: number): number | null {
  if (!recorded) return null;
  return Math.round(((present + late) / recorded) * 1000) / 10;
}

const periodOf = (date: string) => date.slice(0, 7);

export function buildStudentAttendanceHistory(input: {
  studentId: number;
  rows: HistoryAttendanceRow[];
  justifications?: HistoryJustification[];
}): StudentAttendanceHistory {
  const rows = input.rows
    .filter((row) => row.studentId === input.studentId)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  // Une justification « courante » par absence : la plus récente gagne, de sorte
  // qu'une demande refusée puis redéposée s'affiche avec son état réel.
  const byAttendance = new Map<number, HistoryJustification>();
  for (const justification of input.justifications ?? []) {
    const previous = byAttendance.get(justification.attendanceId);
    if (!previous || justification.createdAt >= previous.createdAt) {
      byAttendance.set(justification.attendanceId, justification);
    }
  }

  let present = 0;
  let late = 0;
  let absent = 0;
  let excused = 0;
  let pending = 0;
  const months = new Map<string, HistoryMonth>();
  const events: HistoryEvent[] = [];

  for (const row of rows) {
    const period = periodOf(row.date);
    const month = months.get(period) ?? { period, present: 0, late: 0, absent: 0, excused: 0, recorded: 0, rate: null };
    const justification = byAttendance.get(row.id) ?? null;
    if (justification?.status === "pending") pending += 1;

    let kind: HistoryEventKind;
    if (row.status === "present") {
      present += 1;
      month.present += 1;
      kind = "present";
    } else if (row.status === "late") {
      // Un retard n'est pas une absence, et une justification n'y change rien.
      late += 1;
      month.late += 1;
      kind = "late";
    } else if (row.status === "excused") {
      excused += 1;
      month.excused += 1;
      kind = "absence_justified";
    } else {
      absent += 1;
      month.absent += 1;
      kind = "absence_not_justified";
    }
    month.recorded += 1;
    month.rate = rateOf(month.present, month.late, month.recorded);
    months.set(period, month);

    events.push({
      attendanceId: row.id,
      date: row.date,
      status: row.status,
      kind,
      notes: row.notes ?? null,
      justification: justification
        ? {
            status: justification.status,
            createdAt: justification.createdAt,
            decidedAt: justification.decidedAt ?? null,
            hasAttachment: justification.hasAttachment,
            reason: justification.reason ?? null,
          }
        : null,
    });
  }

  const recorded = rows.length;
  return {
    studentId: input.studentId,
    present,
    late,
    absent,
    excused,
    recorded,
    rate: rateOf(present, late, recorded),
    pendingJustifications: pending,
    months: [...months.values()].sort((a, b) => (a.period < b.period ? 1 : -1)),
    // Le plus récent d'abord : c'est ce que l'école regarde en premier.
    events: events.reverse(),
  };
}

const KIND_LABEL: Record<HistoryEventKind, string> = {
  present: "Présent",
  late: "Retard",
  absence_justified: "Absence justifiée",
  absence_not_justified: "Absence non justifiée",
};

/** CSV d'un élève, BOM UTF-8 comme l'export de classe (ouverture directe dans Excel). */
export function historyToCsv(studentName: string, history: StudentAttendanceHistory): string {
  const rows: string[][] = [
    ["Historique des présences", studentName],
    ["Jours renseignés", String(history.recorded)],
    ["Présences", String(history.present)],
    ["Retards", String(history.late)],
    ["Absences justifiées", String(history.excused)],
    ["Absences non justifiées", String(history.absent)],
    ["Taux de présence (%)", history.rate === null ? "non calculable" : String(history.rate)],
    [],
    ["Date", "Statut", "Justification", "Pièce jointe", "Note"],
  ];
  for (const event of [...history.events].reverse()) {
    rows.push([
      event.date,
      KIND_LABEL[event.kind],
      event.justification ? event.justification.status : "",
      event.justification?.hasAttachment ? "oui" : "non",
      event.notes ?? "",
    ]);
  }
  const quote = (value: string) => (/[",;\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return "\uFEFF" + rows.map((row) => row.map(quote).join(",")).join("\r\n");
}
