import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  attendance,
  attendanceJustifications,
  classes,
  evaluations,
  memorizations,
  payments,
  schoolAuditLog,
  schoolFinanceDocuments,
  staff,
  students,
} from "@/db/schema";
import {
  summarizeAttendance,
  summarizeJustifications,
  summarizeProgress,
  summarizeTuition,
} from "@/lib/student-dossier";

/**
 * V5-6.40 — Le chargement du dossier d'un élève.
 *
 * Séparé de la page pour une raison précise : cette partie-là se teste contre la
 * vraie base (totaux, annulations, justificatifs, historique), alors que la page
 * ne fait que l'afficher. Un test qui ne vérifierait que le rendu HTML ne
 * dirait rien de la justesse des chiffres.
 *
 * Fenêtre de lecture : 90 jours de registre — assez pour voir une tendance, assez
 * peu pour qu'un dossier reste lisible au téléphone.
 */
export type StudentDossier = Awaited<ReturnType<typeof loadStudentDossier>>;

export async function loadStudentDossier(studentId: number, options: { since: string }) {
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return null;
  const since = options.since;

  const [attendanceRows, tuitionRows, justificationRows, memoryRows, evaluationRows, classRow, teacherRow] = await Promise.all([
    db
      .select({ id: attendance.id, date: attendance.date, status: attendance.status, notes: attendance.notes })
      .from(attendance)
      .where(and(eq(attendance.studentId, studentId), sql`${attendance.date} >= ${since}`))
      .orderBy(desc(attendance.date))
      .limit(120),
    db
      .select({ id: payments.id, amount: payments.amount, status: payments.status, dueDate: payments.dueDate, receiptNo: payments.receiptNo, paidAt: payments.paidAt })
      .from(payments)
      .where(eq(payments.studentId, studentId))
      .orderBy(desc(payments.dueDate))
      .limit(60),
    db
      .select({ id: attendanceJustifications.id, status: attendanceJustifications.status, reason: attendanceJustifications.reason, createdAt: attendanceJustifications.createdAt })
      .from(attendanceJustifications)
      .where(eq(attendanceJustifications.studentId, studentId))
      .orderBy(desc(attendanceJustifications.id))
      .limit(20),
    db
      .select({ id: memorizations.id, surahName: memorizations.surahName, mastery: memorizations.mastery, page: memorizations.page, status: memorizations.status })
      .from(memorizations)
      .where(eq(memorizations.studentId, studentId))
      .limit(200),
    db
      .select({ id: evaluations.id, surahName: evaluations.surahName, score: evaluations.score, status: evaluations.status, scheduledFor: evaluations.scheduledFor, comments: evaluations.comments })
      .from(evaluations)
      .where(eq(evaluations.studentId, studentId))
      .orderBy(desc(evaluations.id))
      .limit(5),
    student.classId
      ? db.select({ name: classes.name, level: classes.level }).from(classes).where(eq(classes.id, student.classId)).limit(1)
      : Promise.resolve([] as { name: string; level: string }[]),
    student.teacherId
      ? db.select({ name: staff.name }).from(staff).where(eq(staff.id, student.teacherId)).limit(1)
      : Promise.resolve([] as { name: string }[]),
  ]);

  const tuitionIds = tuitionRows.map((row) => row.id);
  const documents = tuitionIds.length
    ? await db
        .select({ id: schoolFinanceDocuments.id, entryId: schoolFinanceDocuments.entryId })
        .from(schoolFinanceDocuments)
        .where(and(
          eq(schoolFinanceDocuments.school, "otrojah"),
          eq(schoolFinanceDocuments.kind, "tuition"),
          inArray(schoolFinanceDocuments.entryId, tuitionIds),
        ))
    : [];
  const documentCount = new Map<number, number>();
  for (const document of documents) documentCount.set(document.entryId, (documentCount.get(document.entryId) ?? 0) + 1);

  const auditRows = await db
    .select({
      id: schoolAuditLog.id,
      action: schoolAuditLog.action,
      entityType: schoolAuditLog.entityType,
      entityId: schoolAuditLog.entityId,
      createdAt: schoolAuditLog.createdAt,
      actorRole: schoolAuditLog.actorRole,
      reason: schoolAuditLog.reason,
    })
    .from(schoolAuditLog)
    .where(and(
      eq(schoolAuditLog.school, "otrojah"),
      or(
        and(eq(schoolAuditLog.entityType, "student"), eq(schoolAuditLog.entityId, studentId)),
        sql`(${schoolAuditLog.metadata} ->> 'studentId') = ${String(studentId)}`,
      ),
    ))
    .orderBy(desc(schoolAuditLog.id))
    .limit(15);


  return {
    student,
    classRow,
    teacherRow,
    attendanceRows,
    tuitionRows,
    justificationRows,
    memoryRows,
    evaluationRows,
    auditRows,
    documentCount,
    attendance: summarizeAttendance(attendanceRows),
    tuition: summarizeTuition(tuitionRows),
    justifications: summarizeJustifications(justificationRows),
    progress: summarizeProgress(memoryRows),
  };
}
