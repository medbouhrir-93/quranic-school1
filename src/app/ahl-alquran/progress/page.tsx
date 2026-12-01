import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aqAttendance, aqEnrollments, aqHalaqas, aqHalaqaTeachers, aqProgress, aqTasks, aqUsers } from "@/db/schema";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { PedagogyDashboard } from "@/components/pedagogy-dashboard";
export const dynamic = "force-dynamic";
export default async function Page() {
 const user = await getAqUser();
 if (!user) redirect("/ahl-alquran/login");
 if (!["admin","teacher"].includes(user.role)) redirect("/ahl-alquran");
 const groups = await db.select().from(aqHalaqas).where(eq(aqHalaqas.status,"active"));
 const links = user.role==="teacher" ? await db.select().from(aqHalaqaTeachers).where(eq(aqHalaqaTeachers.teacherId,user.id)) : [];
 const allowed = groups.filter(g=>user.role==="admin"||links.some(l=>l.halaqaId===g.id));
 const ids = new Set(allowed.map(g=>g.id));
 const [enrollments,people,progress,tasks,attendance] = await Promise.all([
  db.select().from(aqEnrollments).where(eq(aqEnrollments.status,"active")),db.select().from(aqUsers).where(and(eq(aqUsers.role,"student"),eq(aqUsers.status,"active"))),db.select().from(aqProgress),db.select().from(aqTasks),db.select().from(aqAttendance)]);
 const names = new Map(people.map(p=>[p.id,p.name]));
 const today = new Date().toISOString().slice(0,10);
 const rows = enrollments.filter(e=>e.halaqaId!==null&&ids.has(e.halaqaId)&&names.has(e.studentId)).map(e=>{
  const ownProgress = progress.filter(p=>p.studentId===e.studentId&&p.halaqaId===e.halaqaId);
  const ownTasks = tasks.filter(t=>t.studentId===e.studentId&&t.halaqaId===e.halaqaId);
  const ownAttendance = attendance.filter(a=>a.studentId===e.studentId&&a.halaqaId===e.halaqaId).sort((a,b)=>b.date.localeCompare(a.date));
  return {name:names.get(e.studentId)??"—",group:allowed.find(g=>g.id===e.halaqaId)?.name??"—",hifz:ownProgress.filter(p=>p.type==="hifz").length,review:ownProgress.filter(p=>p.type==="morajaa").length,tasks:ownTasks.length,completed:ownTasks.filter(t=>t.status==="completed").length,overdue:ownTasks.filter(t=>t.status!=="completed"&&!!t.dueDate&&t.dueDate<today).length,attendance:ownAttendance[0]?`${ownAttendance[0].status} (${ownAttendance[0].date})`:"—",detail:`${ownProgress.filter(p=>p.rating==="needs_review").length} passage(s) à revoir`};
 });
 return <PedagogyDashboard school="Ahl Al-Quran" rows={rows} exercisesUrl="/ahl-alquran/exercises"/>;
}
