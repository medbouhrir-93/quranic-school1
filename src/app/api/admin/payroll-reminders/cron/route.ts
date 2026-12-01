import { NextRequest, NextResponse } from "next/server";
import { and, eq, lt, sql } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { payrollReminders, teacherPayroll } from "@/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function authorized(request: NextRequest) {
  const expected = process.env.PAYROLL_CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  if (!expected || expected.length < 32 || !supplied) return false;
  const a = Buffer.from(expected), b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const currentMonth = new Date().toISOString().slice(0, 7);
  try {
    const due = await db.select({ id: teacherPayroll.id, school: teacherPayroll.school })
      .from(teacherPayroll).where(and(eq(teacherPayroll.status, "due"), lt(teacherPayroll.period, currentMonth)));
    let created = 0;
    for (const row of due) {
      if (row.school !== "otrojah" && row.school !== "ahl-alquran") continue;
      const inserted = await db.insert(payrollReminders)
        .values({ school: row.school, payrollId: row.id })
        .onConflictDoNothing().returning({ id: payrollReminders.id });
      created += inserted.length;
    }
    // Stop active reminders for paid records or entries no longer due.
    const resolved = await db.update(payrollReminders).set({ active: false })
      .where(and(eq(payrollReminders.active, true), sql`NOT EXISTS (
        SELECT 1 FROM teacher_payroll tp
        WHERE tp.id = ${payrollReminders.payrollId}
          AND tp.school = ${payrollReminders.school}
          AND tp.status = 'due' AND tp.period < ${currentMonth}
      )`)).returning({ id: payrollReminders.id });
    return NextResponse.json({ created, resolved: resolved.length, overdue: due.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Scheduled payroll reminder sync failed", error);
    return NextResponse.json({ error: "Reminder sync unavailable" }, { status: 503 });
  }
}
