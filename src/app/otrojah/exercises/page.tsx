import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { classes, staff, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { BulkExerciseForm } from "@/components/bulk-exercise-form";
export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["admin", "teacher"].includes(user.role)) redirect("/dashboard");
  const groups = await db.select().from(classes).where(eq(classes.status, "active"));
  const permitted = user.role === "admin" ? groups : await (async () => {
    const teacherRows = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.userId, user.id), eq(staff.status, "active")));
    return groups.filter((g) => teacherRows.some((t) => t.id === g.teacherId));
  })();
  const roster = await db.select({ id: students.id, name: students.name, classId: students.classId }).from(students).where(eq(students.status, "active"));
  return <main className="min-h-screen bg-gray-100 p-8"><BulkExerciseForm school="otrojah" groups={permitted.map((g) => ({ id: g.id, name: g.name, students: roster.filter((s) => s.classId === g.id) }))}/></main>;
}
