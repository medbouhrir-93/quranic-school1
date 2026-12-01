import { NextRequest, NextResponse } from "next/server";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { payrollReminders, teacherPayroll } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";

export const dynamic = "force-dynamic";
type School = "otrojah" | "ahl-alquran";
async function authorize(school: School) {
  const user = school === "otrojah" ? await getCurrentUser() : await getAqUser();
  return user?.role === "admin";
}
async function handler(req: NextRequest, sync: boolean) {
  const school = req.nextUrl.searchParams.get("school");
  if (school !== "otrojah" && school !== "ahl-alquran") return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  if (!(await authorize(school))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (sync) {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.nextUrl.host) return NextResponse.json({ error: "Origin denied" }, { status: 403 });
  }
  try {
    const currentMonth = new Date().toISOString().slice(0, 7);
    if (sync) {
      // A due payroll entry from an earlier month creates a single persistent reminder.
      const due = await db.select({ id: teacherPayroll.id }).from(teacherPayroll).where(and(
        eq(teacherPayroll.school, school), eq(teacherPayroll.status, "due"), lt(teacherPayroll.period, currentMonth)
      ));
      for (const row of due) {
        await db.insert(payrollReminders).values({ school, payrollId: row.id }).onConflictDoNothing();
      }
      // Automatically resolve reminders once the corresponding payroll entry is paid.
      await db.update(payrollReminders).set({ active: false }).where(and(
        eq(payrollReminders.school, school),
        sql`${payrollReminders.payrollId} IN (SELECT id FROM teacher_payroll WHERE school = ${school} AND status = 'paid')`
      ));
    }
    const reminders = await db.select({ id: payrollReminders.id, payrollId: payrollReminders.payrollId, active: payrollReminders.active })
      .from(payrollReminders).where(and(eq(payrollReminders.school, school), eq(payrollReminders.active, true)));
    return NextResponse.json({ school, active: reminders.length, reminders }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Payroll reminder sync failed", error);
    return NextResponse.json({ error: "Reminder sync unavailable; check V5-A22 migration" }, { status: 503 });
  }
}
export async function GET(req: NextRequest) { return handler(req, false); }
export async function POST(req: NextRequest) { return handler(req, true); }
