import type { SchoolData } from "@/lib/types";

/**
 * V5.1 — Périmètre de lecture du tableau de bord, par rôle.
 *
 * Fonction PURE, séparée de l'accès à la base pour deux raisons :
 *  1. elle est testable sans base, donc les règles ne peuvent pas dériver en
 *     silence ;
 *  2. elle oblige à écrire noir sur blanc ce que chaque rôle voit.
 *
 * Ce qui n'est jamais envoyé :
 *  - **finances** (paiements, dépenses, rappels d'impayés) : direction seulement ;
 *  - **élèves hors périmètre** : un enseignant ne reçoit que les élèves de ses
 *    classes et de ses remplacements actifs, un parent ses enfants, un élève
 *    lui-même ;
 *  - **lignes rattachées à un élève hors périmètre** (présences, mémorisations,
 *    évaluations, enregistrements, objectifs, notifications…).
 *
 * Ce qui reste partagé, volontairement : annonces, événements, défis, classes et
 * personnel (nécessaires pour afficher un nom, un groupe ou une annonce).
 */

export type ViewerScope = {
  role: string;
  userId: number;
  /** Fiches `staff` de l'utilisateur (enseignant seulement). */
  staffIds: number[];
  /** Classes effectives : permanentes + remplacements actifs. */
  classIds: number[];
};

type StudentLike = { id: number; userId: number | null; parentId: number | null; teacherId: number | null; classId: number | null };

export function allowedStudentIds(data: Pick<SchoolData, "students">, scope: ViewerScope): Set<number> {
  const students = asRows(data.students) as unknown as StudentLike[];
  const classIds = new Set(scope.classIds);
  const staffIds = new Set(scope.staffIds);
  const allowed = new Set<number>();

  for (const student of students) {
    if (scope.role === "teacher") {
      if (student.teacherId !== null && staffIds.has(student.teacherId)) allowed.add(student.id);
      else if (student.classId !== null && classIds.has(student.classId)) allowed.add(student.id);
    } else if (scope.role === "parent") {
      if (student.parentId === scope.userId) allowed.add(student.id);
    } else if (scope.role === "student") {
      if (student.userId === scope.userId) allowed.add(student.id);
    }
  }
  return allowed;
}

type AnyRow = Record<string, unknown>;

// Une table absente du fichier client ne doit pas faire tomber le tableau de
// bord : elle est traitée comme vide, jamais comme « tout est permis ».
const asRows = (rows: unknown): AnyRow[] => (Array.isArray(rows) ? (rows as AnyRow[]) : []);

const byStudent = (rows: unknown, allowed: Set<number>) =>
  asRows(rows).filter((row) => row.studentId != null && allowed.has(Number(row.studentId)));

const byStudentOrClass = (rows: unknown, allowed: Set<number>, classIds: Set<number>) =>
  asRows(rows).filter((row) => {
    if (row.studentId != null) return allowed.has(Number(row.studentId));
    if (row.classId != null) return classIds.has(Number(row.classId));
    return false;
  });

export function scopeSchoolData(data: SchoolData, scope: ViewerScope): SchoolData {
  if (scope.role === "admin") return data;

  const allowed = allowedStudentIds(data, scope);
  const classIds = new Set(scope.classIds);
  const isStaff = scope.role === "teacher";
  const isFamily = scope.role === "parent" || scope.role === "student";

  const scoped: SchoolData = {
    ...data,
    students: (asRows(data.students) as unknown as StudentLike[]).filter((student) => allowed.has(student.id)) as SchoolData["students"],
    memorizations: byStudent(data.memorizations, allowed) as SchoolData["memorizations"],
    revisions: byStudent(data.revisions, allowed) as SchoolData["revisions"],
    dailyGoals: byStudent(data.dailyGoals, allowed) as SchoolData["dailyGoals"],
    learningPlans: byStudent(data.learningPlans, allowed) as SchoolData["learningPlans"],
    evaluations: byStudent(data.evaluations, allowed) as SchoolData["evaluations"],
    recordings: byStudent(data.recordings, allowed) as SchoolData["recordings"],
    attendance: byStudent(data.attendance, allowed) as SchoolData["attendance"],
    notifications: byStudent(data.notifications, allowed) as SchoolData["notifications"],
    achievements: byStudent(data.achievements, allowed) as SchoolData["achievements"],
    nouraniaProgress: byStudent(data.nouraniaProgress, allowed) as SchoolData["nouraniaProgress"],
    nouraniaResults: byStudent(data.nouraniaResults, allowed) as SchoolData["nouraniaResults"],
    nouraniaMastery: byStudent(data.nouraniaMastery, allowed) as SchoolData["nouraniaMastery"],
    nouraniaAssignments: byStudent(data.nouraniaAssignments, allowed) as SchoolData["nouraniaAssignments"],
    nouraniaReviews: byStudent(data.nouraniaReviews, allowed) as SchoolData["nouraniaReviews"],
    qgSessions: byStudent(data.qgSessions, allowed) as SchoolData["qgSessions"],
    qgTopicMastery: byStudent(data.qgTopicMastery, allowed) as SchoolData["qgTopicMastery"],
    qgPlayerProfiles: byStudent(data.qgPlayerProfiles, allowed) as SchoolData["qgPlayerProfiles"],
    qgAssignments: byStudentOrClass(data.qgAssignments, allowed, classIds) as SchoolData["qgAssignments"],
    assignments: byStudentOrClass(data.assignments, allowed, classIds) as SchoolData["assignments"],
    challengeEntries: byStudentOrClass(data.challengeEntries, allowed, classIds) as SchoolData["challengeEntries"],
    // Classes : un enseignant ne garde que les siennes (liste de classes de son
    // écran) ; la famille garde la liste complète, utile pour afficher un nom de
    // groupe sans exposer d'élève.
    classes: isStaff
      ? ((data.classes as unknown as AnyRow[]).filter((row) => classIds.has(Number(row.id))) as SchoolData["classes"])
      : data.classes,
    // Finances : jamais pour un enseignant ni un élève. Un parent voit les
    // paiements de ses enfants, jamais les dépenses de l'école.
    payments: isStaff || scope.role === "student"
      ? ([] as SchoolData["payments"])
      : scope.role === "parent"
        ? (byStudent(data.payments, allowed) as SchoolData["payments"])
        : data.payments,
    expenses: isStaff || isFamily ? ([] as SchoolData["expenses"]) : data.expenses,
    paymentReminders: isStaff || scope.role === "student"
      ? ([] as SchoolData["paymentReminders"])
      : scope.role === "parent"
        ? (byStudent(data.paymentReminders, allowed) as SchoolData["paymentReminders"])
        : data.paymentReminders,
    // Le personnel reste lisible par tous : il sert à afficher « Ustadh X » sur
    // une présence ou une annonce, sans donner accès à un élève.
    staff: data.staff,
  };

  return scoped;
}
