import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqas, aqHalaqaTeachers, aqUsers } from "@/db/schema";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { BulkExerciseForm } from "@/components/bulk-exercise-form";
export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await getAqUser();
  if (!user) redirect("/ahl-alquran/login");
  if (!["admin", "teacher"].includes(user.role)) redirect("/ahl-alquran");
  const groups = await db.select().from(aqHalaqas);
  const teacherLinks = user.role === "teacher" ? await db.select({ halaqaId: aqHalaqaTeachers.halaqaId }).from(aqHalaqaTeachers).where(eq(aqHalaqaTeachers.teacherId, user.id)) : [];
  const permitted = user.role === "admin" ? groups : groups.filter((g) => teacherLinks.some((t) => t.halaqaId === g.id));
  const roster = await db.select({ studentId: aqEnrollments.studentId, halaqaId: aqEnrollments.halaqaId, name: aqUsers.name })
    .from(aqEnrollments).innerJoin(aqUsers, eq(aqUsers.id, aqEnrollments.studentId))
    .where(and(eq(aqEnrollments.status, "active"), eq(aqUsers.role, "student")));
  return <main className="min-h-screen bg-gray-100 p-8"><BulkExerciseForm school="ahl-alquran" groups={permitted.map((g) => ({ id: g.id, name: g.name, students: roster.filter((s) => s.halaqaId === g.id).map((s) => ({ id: s.studentId, name: s.name })) }))}/></main>;
}
