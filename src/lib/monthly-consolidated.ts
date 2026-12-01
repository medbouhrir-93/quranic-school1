import { buildMonthlyReport, type MonthlyReport } from "@/lib/attendance-report";

/**
 * V5-6.29 — Le rapport mensuel consolidé (point V6.4 de l'audit).
 *
 * Trois écrans existaient déjà, chacun juste, chacun séparé : le registre de
 * présence, les évaluations de récitation, et les révisions. La direction, elle,
 * a besoin de la phrase inverse — « ce mois-ci, quelles classes vont bien, et
 * quels élèves faut-il voir ? » — et devait pour cela ouvrir trois écrans puis
 * croiser à la main.
 *
 * Ce module fait ce croisement, sans base et sans horloge, pour qu'il soit
 * testable. Il ne calcule rien de nouveau : il **assemble** les mêmes chiffres
 * que les écrans existants (même fonction de présence, mêmes règles de score),
 * de sorte qu'aucun écran ne puisse contredire un autre.
 *
 * Conventions, reprises telles quelles :
 *   - retard = présence dans le taux, compté à part ;
 *   - absence justifiée = absence, distinguée de l'injustifiée ;
 *   - jour non saisi = ni présence ni absence ;
 *   - une évaluation sans note (planifiée, absente) ne tire pas une moyenne
 *     vers le bas et ne compte pas comme « évalué ».
 */

export type EvaluationRow = {
  studentId: number;
  /** Date planifiée (`YYYY-MM-DD`), la même que celle affichée aux familles. */
  date: string;
  status: string;
  score: number | null;
  tajweed: number | null;
  fluency: number | null;
};

export type RevisionRow = {
  studentId: number;
  date: string;
  /** `null` tant que la révision n'est pas faite. */
  completed: boolean;
};

/** Pourquoi un élève apparaît dans « à voir ce mois-ci ». */
export type AttentionCode = "low_attendance" | "unjustified_absences" | "no_evaluation" | "low_scores";

export type StudentConsolidated = {
  studentId: number;
  studentName: string;
  classId: number | null;
  className: string;
  attendance: { present: number; late: number; absent: number; excused: number; recorded: number; rate: number | null };
  evaluations: {
    /** Évaluations du mois, notées ou seulement planifiées. */
    count: number;
    /** Celles qui portent une note : seules celles-là comptent. */
    graded: number;
    averageScore: number | null;
    averageTajweed: number | null;
    averageFluency: number | null;
    lastDate: string | null;
  };
  revisionsCompleted: number;
  attention: AttentionCode[];
};

export type ClassConsolidated = {
  classId: number | null;
  className: string;
  students: number;
  attendanceRate: number | null;
  unjustifiedAbsences: number;
  evaluated: number;
  /** Part des élèves ayant au moins une évaluation notée, en %. */
  coverage: number | null;
  averageScore: number | null;
  attention: number;
};

export type ConsolidatedReport = {
  period: string;
  from: string;
  to: string;
  classes: ClassConsolidated[];
  students: StudentConsolidated[];
  totals: {
    students: number;
    attendanceRate: number | null;
    unjustifiedAbsences: number;
    evaluationCoverage: number | null;
    averageScore: number | null;
    attention: number;
  };
};

/** Un taux de présence en dessous duquel on regarde de près (3 jours minimum). */
export const LOW_ATTENDANCE_RATE = 80;
/** Nombre d'absences injustifiées qui déclenche une alerte. */
export const UNJUSTIFIED_ALERT = 2;
/** Moyenne en dessous de laquelle le travail doit être revu. */
export const LOW_SCORE = 60;

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Moyenne d'une liste où certaines valeurs manquent : les absences ne comptent pas. */
function averageOfValues(values: (number | null)[]): number | null {
  const kept = values.filter((value): value is number => typeof value === "number");
  if (!kept.length) return null;
  return round1(kept.reduce((sum, value) => sum + value, 0) / kept.length);
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return round1(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** Une note n'existe que si elle a été saisie : `null` ≠ zéro. */
const numbers = (rows: EvaluationRow[], pick: (row: EvaluationRow) => number | null) =>
  rows.map((row) => pick(row)).filter((value): value is number => typeof value === "number");

export function buildConsolidatedReport(input: {
  period: string;
  students: { id: number; name: string; classId: number | null }[];
  classes: { id: number; name: string }[];
  attendanceRows: { studentId: number; classId: number | null; date: string; status: string }[];
  evaluations?: EvaluationRow[];
  revisions?: RevisionRow[];
}): ConsolidatedReport {
  const attendanceReport: MonthlyReport = buildMonthlyReport({
    period: input.period,
    rows: input.attendanceRows,
    students: input.students.map((student) => ({ id: student.id, name: student.name, classId: student.classId })),
    classes: input.classes,
  });

  const classNames = new Map(input.classes.map((entry) => [entry.id, entry.name]));
  const classOfStudent = new Map(input.students.map((student) => [student.id, student.classId]));
  const nameOf = (classId: number | null) => (classId === null ? "—" : (classNames.get(classId) ?? `#${classId}`));

  const evaluationsByStudent = new Map<number, EvaluationRow[]>();
  for (const row of input.evaluations ?? []) {
    // Seules les évaluations datées de la période comptent pour ce mois.
    if (!row.date.startsWith(input.period)) continue;
    const list = evaluationsByStudent.get(row.studentId) ?? [];
    list.push(row);
    evaluationsByStudent.set(row.studentId, list);
  }

  const revisionsByStudent = new Map<number, number>();
  for (const row of input.revisions ?? []) {
    if (!row.date.startsWith(input.period) || !row.completed) continue;
    revisionsByStudent.set(row.studentId, (revisionsByStudent.get(row.studentId) ?? 0) + 1);
  }

  const students: StudentConsolidated[] = attendanceReport.students.map((line) => {
    const evaluations = evaluationsByStudent.get(line.studentId) ?? [];
    const scores = numbers(evaluations, (row) => row.score);
    const tajweed = numbers(evaluations, (row) => row.tajweed);
    const fluency = numbers(evaluations, (row) => row.fluency);
    const lastDate = evaluations.reduce<string | null>(
      (latest, row) => (latest === null || row.date > latest ? row.date : latest),
      null,
    );

    const attention: AttentionCode[] = [];
    if (line.recorded >= 3 && line.rate !== null && line.rate < LOW_ATTENDANCE_RATE) attention.push("low_attendance");
    if (line.absent >= UNJUSTIFIED_ALERT) attention.push("unjustified_absences");
    const averageScore = average(scores);
    // « Aucune évaluation » veut dire aucune **note** : une évaluation planifiée
    // puis oubliée est précisément le cas que la direction doit voir.
    if (averageScore === null) attention.push("no_evaluation");
    if (averageScore !== null && averageScore < LOW_SCORE) attention.push("low_scores");

    return {
      studentId: line.studentId,
      studentName: line.studentName,
      classId: classOfStudent.get(line.studentId) ?? null,
      className: line.className,
      attendance: {
        present: line.present,
        late: line.late,
        absent: line.absent,
        excused: line.excused,
        recorded: line.recorded,
        rate: line.rate,
      },
      evaluations: {
        count: evaluations.length,
        graded: scores.length,
        averageScore,
        averageTajweed: average(tajweed),
        averageFluency: average(fluency),
        lastDate,
      },
      revisionsCompleted: revisionsByStudent.get(line.studentId) ?? 0,
      attention,
    };
  });

  // Les classes du périmètre apparaissent même vides : une classe absente de la
  // liste laisserait croire qu'elle n'existe pas.
  const classIds = [...new Set([...input.classes.map((entry) => entry.id), ...students.map((s) => s.classId ?? 0)])];
  const classes: ClassConsolidated[] = classIds
    .map((classId) => {
      const id = classId === 0 ? null : classId;
      const members = students.filter((student) => student.classId === id);
      const recorded = members.reduce((sum, student) => sum + student.attendance.recorded, 0);
      const presentLike = members.reduce((sum, student) => sum + student.attendance.present + student.attendance.late, 0);
      const evaluated = members.filter((student) => student.evaluations.graded > 0).length;
      return {
        classId: id,
        className: nameOf(id),
        students: members.length,
        attendanceRate: recorded ? round1((presentLike / recorded) * 100) : null,
        unjustifiedAbsences: members.reduce((sum, student) => sum + student.attendance.absent, 0),
        evaluated,
        coverage: members.length ? round1((evaluated / members.length) * 100) : null,
        // Moyenne des moyennes individuelles : un élève très évalué ne pèse pas
        // plus qu'un élève évalué une fois.
        averageScore: averageOfValues(members.map((student) => student.evaluations.averageScore)),
        attention: members.filter((student) => student.attention.length > 0).length,
      };
    })
    .sort((a, b) => a.className.localeCompare(b.className, "fr"));

  const recorded = students.reduce((sum, student) => sum + student.attendance.recorded, 0);
  const presentLike = students.reduce((sum, student) => sum + student.attendance.present + student.attendance.late, 0);
  const evaluatedStudents = students.filter((student) => student.evaluations.graded > 0);
  const allScores = evaluatedStudents.map((student) => student.evaluations.averageScore);

  return {
    period: attendanceReport.period,
    from: attendanceReport.from,
    to: attendanceReport.to,
    classes,
    students,
    totals: {
      students: students.length,
      attendanceRate: recorded ? round1((presentLike / recorded) * 100) : null,
      unjustifiedAbsences: students.reduce((sum, student) => sum + student.attendance.absent, 0),
      evaluationCoverage: students.length ? round1((evaluatedStudents.length / students.length) * 100) : null,
      averageScore: averageOfValues(allScores),
      attention: students.filter((student) => student.attention.length > 0).length,
    },
  };
}

const ATTENTION_LABEL: Record<AttentionCode, string> = {
  low_attendance: "Taux de présence faible",
  unjustified_absences: "Absences injustifiées répétées",
  no_evaluation: "Aucune évaluation ce mois",
  low_scores: "Moyenne basse",
};

/**
 * CSV du rapport — BOM UTF-8 comme les autres exports, pour qu'Excel ouvre
 * directement les accents. Une colonne par raison d'alerte : la direction trie
 * puis appelle, elle ne recalcule pas.
 */
export function consolidatedToCsv(report: ConsolidatedReport): string {
  const rows: string[][] = [
    ["Rapport mensuel consolidé", report.period],
    ["Du", report.from, "au", report.to],
    [],
    ["Classe", "Élèves", "Taux de présence (%)", "Absences injustifiées", "Évalués", "Couverture (%)", "Moyenne", "À voir"],
  ];
  for (const klass of report.classes) {
    rows.push([
      klass.className,
      String(klass.students),
      klass.attendanceRate === null ? "non calculable" : String(klass.attendanceRate),
      String(klass.unjustifiedAbsences),
      String(klass.evaluated),
      klass.coverage === null ? "non calculable" : String(klass.coverage),
      klass.averageScore === null ? "" : String(klass.averageScore),
      String(klass.attention),
    ]);
  }
  rows.push(
    [],
    ["Élève", "Classe", "Jours renseignés", "Présences", "Retards", "Absences", "Justifiées", "Taux (%)", "Évaluations", "Notées", "Moyenne", "Révisions faites", "À voir"],
  );
  for (const student of report.students) {
    rows.push([
      student.studentName,
      student.className,
      String(student.attendance.recorded),
      String(student.attendance.present),
      String(student.attendance.late),
      String(student.attendance.absent),
      String(student.attendance.excused),
      student.attendance.rate === null ? "non calculable" : String(student.attendance.rate),
      String(student.evaluations.count),
      String(student.evaluations.graded),
      student.evaluations.averageScore === null ? "" : String(student.evaluations.averageScore),
      String(student.revisionsCompleted),
      student.attention.map((code) => ATTENTION_LABEL[code]).join(" · "),
    ]);
  }
  const quote = (value: string) => (/[",;\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return "\uFEFF" + rows.map((row) => row.map(quote).join(",")).join("\r\n");
}
