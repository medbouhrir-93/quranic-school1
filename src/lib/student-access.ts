import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { classes, staff, students } from "@/db/schema";
import { canTeachGroup, getActiveReplacementGroupIds, getEffectiveGroupIds } from "@/lib/school-access";
import type { User } from "@/lib/types";

/**
 * Otrojah student access (V5: replacement-aware).
 *
 * - admin: full access within Otrojah.
 * - parent/student: own children / self only (personal + learning modes).
 * - teacher: permanent assignment (student.teacherId or class teacher) OR an
 *   ACTIVE temporary replacement covering the student's class. Replacements are
 *   group-scoped: a substitute covering class C can access C's students, but
 *   not students of other classes. The permanent holder keeps their access
 *   (replacements never remove permanent assignments).
 */
export async function canAccessStudent(user: User, studentId: number, mode: "pedagogical" | "personal" | "learning" = "pedagogical"): Promise<boolean> {
  if (!Number.isSafeInteger(studentId) || studentId <= 0) return false;
  if (user.role === "admin") return true;
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return false;
  if (mode === "personal") {
    return (user.role === "parent" && student.parentId === user.id) || (user.role === "student" && student.userId === user.id);
  }
  if (mode === "learning" && ((user.role === "parent" && student.parentId === user.id) || (user.role === "student" && student.userId === user.id))) return true;
  if (user.role !== "teacher") return false;
  const teachers = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.userId, user.id), eq(staff.role, "teacher"), eq(staff.status, "active")));
  for (const teacher of teachers) {
    if (student.teacherId === teacher.id) return true;
    if (student.classId) {
      const assigned = await db.select({ id: classes.id }).from(classes).where(and(eq(classes.id, student.classId), eq(classes.teacherId, teacher.id))).limit(1);
      if (assigned.length) return true;
    }
  }
  // V5: active temporary replacement covering the student's class.
  if (student.classId && (await canTeachGroup("otrojah", user, student.classId))) return true;
  // V5 fallback: replacement holder match for students without a class.
  // (Replacements are group-scoped; this only helps class-less direct assignments
  // where the substitute covers a group whose holder is the student's teacher.)
  if (!student.classId && student.teacherId) {
    const [holderStaff] = await db.select({ userId: staff.userId }).from(staff).where(eq(staff.id, student.teacherId)).limit(1);
    if (holderStaff?.userId) {
      const covered = await getActiveReplacementGroupIds("otrojah", user.id);
      if (covered.length) {
        // Holder must actually hold one of the covered groups permanently.
        const holderGroups = await db.select({ id: classes.id }).from(classes).where(eq(classes.teacherId, student.teacherId));
        if (holderGroups.some((g) => covered.includes(g.id))) return true;
      }
    }
  }
  return false;
}

/**
 * V5: the complete set of Otrojah student ids a user may act on.
 * admin -> every student; teacher -> students held directly, by class, or via
 * an ACTIVE temporary replacement; parent -> own children; student -> self.
 * Used by read paths that must filter lists (studio, exports, dashboards).
 */
export async function getScopedStudentIds(user: User): Promise<number[]> {
  if (user.role === "admin") {
    const rows = await db.select({ id: students.id }).from(students);
    return rows.map((r) => r.id);
  }
  if (user.role === "parent") {
    const rows = await db.select({ id: students.id }).from(students).where(eq(students.parentId, user.id));
    return rows.map((r) => r.id);
  }
  if (user.role === "student") {
    const rows = await db.select({ id: students.id }).from(students).where(eq(students.userId, user.id));
    return rows.map((r) => r.id);
  }
  // Teacher: union of direct, class-based and replacement-based scope.
  const [staffRows, classIds, rows] = await Promise.all([
    db.select({ id: staff.id }).from(staff).where(and(eq(staff.userId, user.id), eq(staff.role, "teacher"), eq(staff.status, "active"))),
    getEffectiveGroupIds("otrojah", user.id),
    db.select({ id: students.id, teacherId: students.teacherId, classId: students.classId }).from(students),
  ]);
  const teacherIds = new Set(staffRows.map((r) => r.id));
  const effectiveClasses = new Set(classIds);
  const ids = new Set<number>();
  for (const row of rows) {
    if (row.teacherId !== null && teacherIds.has(row.teacherId)) ids.add(row.id);
    else if (row.classId !== null && effectiveClasses.has(row.classId)) ids.add(row.id);
  }
  // Class-less holder fallback (mirrors canAccessStudent).
  if (effectiveClasses.size) {
    const holderClasses = await db.select({ id: classes.id, teacherId: classes.teacherId }).from(classes);
    const holders = new Set(holderClasses.filter((c) => c.teacherId !== null && effectiveClasses.has(c.id)).map((c) => c.teacherId));
    for (const row of rows) {
      if (!row.classId && row.teacherId !== null && holders.has(row.teacherId)) ids.add(row.id);
    }
  }
  return [...ids];
}
