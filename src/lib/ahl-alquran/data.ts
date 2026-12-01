import { desc } from "drizzle-orm";
import { db } from "@/db";
import {
  aqAttendance,
  aqEnrollments,
  aqEvaluations,
  aqHalaqaTeachers,
  aqHalaqas,
  aqProgress,
  aqTasks,
  aqUsers,
} from "@/db/schema";
import { sanitizeAqUser } from "./auth";
import { ensureAqSeeded } from "./seed";
import type { AqData, AqUser } from "./types";

/**
 * Loads strictly role-scoped Ahl Al-Quran data:
 * - Admin: all Halaqas, all teachers & adult students, all enrollments & records.
 * - Teacher: ONLY their assigned Halaqas, enrolled students of those Halaqas, and their records
 *   (plus full teacher/student directory if explicitly granted `canManageHalaqas` so they can manage assignments).
 * - Student: ONLY their active Halaqas, the teachers of those Halaqas, and their own attendance/progress/evaluations/tasks.
 */
export async function getAqData(user: AqUser): Promise<AqData> {
  await ensureAqSeeded();

  const [
    rawHalaqas,
    rawHalaqaTeachers,
    rawEnrollments,
    rawUsers,
    rawAttendance,
    rawProgress,
    rawEvaluations,
    rawTasks,
  ] = await Promise.all([
    db.select().from(aqHalaqas).orderBy(aqHalaqas.id),
    db.select().from(aqHalaqaTeachers),
    db.select().from(aqEnrollments).orderBy(desc(aqEnrollments.enrolledAt)),
    db.select().from(aqUsers).orderBy(aqUsers.id),
    db.select().from(aqAttendance).orderBy(desc(aqAttendance.date), desc(aqAttendance.id)),
    db.select().from(aqProgress).orderBy(desc(aqProgress.date), desc(aqProgress.id)),
    db.select().from(aqEvaluations).orderBy(desc(aqEvaluations.date), desc(aqEvaluations.id)),
    db.select().from(aqTasks).orderBy(desc(aqTasks.createdAt), desc(aqTasks.id)),
  ]);

  const allSafeUsers = rawUsers.map(sanitizeAqUser);
  const allTeachers = allSafeUsers.filter((u) => u.role === "teacher");
  const allStudents = allSafeUsers.filter((u) => u.role === "student");

  const ser = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

  if (user.role === "admin") {
    return ser({
      halaqas: rawHalaqas,
      halaqaTeachers: rawHalaqaTeachers,
      enrollments: rawEnrollments,
      teachers: allTeachers,
      students: allStudents,
      attendance: rawAttendance,
      progress: rawProgress,
      evaluations: rawEvaluations,
      tasks: rawTasks,
    }) as unknown as AqData;
  }

  if (user.role === "teacher") {
    // V5: permanent Halaqas ∪ Halaqas covered by an ACTIVE temporary replacement.
    const { getActiveReplacementGroupIds } = await import("@/lib/school-access");
    const replacedIds = await getActiveReplacementGroupIds("ahl-alquran", user.id);
    const myHalaqaIds = new Set([
      ...rawHalaqaTeachers.filter((ht) => ht.teacherId === user.id).map((ht) => ht.halaqaId),
      ...replacedIds,
    ]);
    const visibleHalaqas = rawHalaqas.filter((h) => myHalaqaIds.has(h.id));
    const visibleHalaqaTeachers = rawHalaqaTeachers.filter((ht) => myHalaqaIds.has(ht.halaqaId));
    const activeStudentIds = new Set(
      rawEnrollments
        .filter((e) => e.halaqaId !== null && myHalaqaIds.has(e.halaqaId) && e.status === "active")
        .map((e) => e.studentId),
    );
    // Include co-teachers on shared Halaqas (or all teachers if permitted to manage Halaqas)
    const coTeacherIds = new Set(visibleHalaqaTeachers.map((ht) => ht.teacherId));
    coTeacherIds.add(user.id);

    return ser({
      halaqas: visibleHalaqas,
      halaqaTeachers: visibleHalaqaTeachers,
      enrollments: rawEnrollments.filter(
        (e) => (e.halaqaId !== null && myHalaqaIds.has(e.halaqaId)) || activeStudentIds.has(e.studentId),
      ),
      teachers: user.canManageHalaqas ? allTeachers : allTeachers.filter((t) => coTeacherIds.has(t.id)),
      students: user.canManageHalaqas ? allStudents : allStudents.filter((s) => activeStudentIds.has(s.id)),
      // Preserve student learning & attendance history across Halaqas so their teacher can support them
      attendance: rawAttendance.filter(
        (a) => (a.halaqaId !== null && myHalaqaIds.has(a.halaqaId)) || activeStudentIds.has(a.studentId),
      ),
      progress: rawProgress.filter(
        (p) => (p.halaqaId !== null && myHalaqaIds.has(p.halaqaId)) || activeStudentIds.has(p.studentId),
      ),
      evaluations: rawEvaluations.filter(
        (ev) => (ev.halaqaId !== null && myHalaqaIds.has(ev.halaqaId)) || activeStudentIds.has(ev.studentId),
      ),
      tasks: rawTasks.filter(
        (tk) => (tk.halaqaId !== null && myHalaqaIds.has(tk.halaqaId)) || activeStudentIds.has(tk.studentId),
      ),
    }) as unknown as AqData;
  }

  // Adult Student: strictly own Halaqas, their teachers, and own historical & active records
  const myActiveHalaqaIds = new Set(
    rawEnrollments
      .filter((e) => e.studentId === user.id && e.status === "active" && e.halaqaId !== null)
      .map((e) => e.halaqaId as number),
  );
  const myHalaqas = rawHalaqas.filter((h) => myActiveHalaqaIds.has(h.id) && h.status === "active");
  const visibleIds = new Set(myHalaqas.map((h) => h.id));
  const myHt = rawHalaqaTeachers.filter((ht) => visibleIds.has(ht.halaqaId));
  // Also include teachers who authored historical progress/evaluations/tasks for this student
  const relevantTeacherIds = new Set<number>(myHt.map((ht) => ht.teacherId));
  for (const p of rawProgress) if (p.studentId === user.id && p.teacherId) relevantTeacherIds.add(p.teacherId);
  for (const ev of rawEvaluations) if (ev.studentId === user.id && ev.teacherId) relevantTeacherIds.add(ev.teacherId);
  for (const tk of rawTasks) if (tk.studentId === user.id && tk.teacherId) relevantTeacherIds.add(tk.teacherId);

  return ser({
    halaqas: myHalaqas,
    halaqaTeachers: myHt,
    enrollments: rawEnrollments.filter((e) => e.studentId === user.id),
    teachers: allTeachers.filter((t) => relevantTeacherIds.has(t.id)),
    students: allStudents.filter((s) => s.id === user.id),
    attendance: rawAttendance.filter((a) => a.studentId === user.id),
    progress: rawProgress.filter((p) => p.studentId === user.id),
    evaluations: rawEvaluations.filter((ev) => ev.studentId === user.id),
    tasks: rawTasks.filter((tk) => tk.studentId === user.id),
  }) as unknown as AqData;
}
