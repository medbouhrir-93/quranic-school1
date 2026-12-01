import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, classes, memorizations, revisions, staff, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { PedagogyDashboard } from "@/components/pedagogy-dashboard";
export const dynamic = "force-dynamic";
export default async function Page() {
 const user = await getCurrentUser();
 if (!user) redirect("/login");
 if (!["admin","teacher"].includes(user.role)) redirect("/dashboard");
 const groups = await db.select().from(classes).where(eq(classes.status,"active"));
 const linked = user.role === "teacher" ? await db.select({id:staff.id}).from(staff).where(and(eq(staff.userId,user.id),eq(staff.status,"active"))) : [];
 const allowed = groups.filter(g => user.role === "admin" || linked.some(t => t.id === g.teacherId));
 const allowedIds = new Set(allowed.map(g=>g.id));
 const roster = (await db.select().from(students).where(eq(students.status,"active"))).filter(s=>s.classId !== null && allowedIds.has(s.classId));
 const [tasks,memory,review] = await Promise.all([db.select().from(assignments),db.select().from(memorizations),db.select().from(revisions)]);
 const today = new Date().toISOString().slice(0,10);
 const rows = roster.map(s=>{
  const ownTasks = tasks.filter(t=>t.studentId===s.id && t.classId===s.classId);
  const ownMemory = memory.filter(m=>m.studentId===s.id);
  const ownReview = review.filter(r=>r.studentId===s.id);
  const complete = ownTasks.filter(t=>["completed","graded","submitted"].includes(t.status)).length;
  return {name:s.name,group:allowed.find(g=>g.id===s.classId)?.name??"—",hifz:ownMemory.length,review:ownReview.filter(r=>r.completedAt!==null).length,tasks:ownTasks.length,completed:complete,overdue:ownTasks.filter(t=>t.dueDate<today && !["completed","graded","submitted"].includes(t.status)).length,attendance:"—",detail:`${ownReview.filter(r=>r.completedAt===null && r.scheduledFor<=today).length} révision(s) à faire`};
 });
 return <PedagogyDashboard school="Otrojah" rows={rows} exercisesUrl="/otrojah/exercises"/>;
}
