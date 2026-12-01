import { NextRequest, NextResponse } from "next/server";
import { and, eq, lt } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { schoolAuditLog, teacherReplacements } from "@/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Materialises expired replacements (status active -> expired) for reporting.
 * Access control NEVER depends on this cron: every request recomputes expiry
 * from startsAt/endsAt. Protected by REPLACEMENT_CRON_SECRET (>= 32 chars),
 * mirroring the payroll-reminder cron pattern.
 */
function authorized(request: NextRequest) {
  const expected = process.env.REPLACEMENT_CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  if (!expected || expected.length < 32 || !supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const now = new Date();
    const expired = await db
      .update(teacherReplacements)
      .set({ status: "expired" })
      .where(and(eq(teacherReplacements.status, "active"), lt(teacherReplacements.endsAt, now)))
      .returning({ id: teacherReplacements.id, school: teacherReplacements.school, groupId: teacherReplacements.groupId });
    for (const row of expired) {
      await db.insert(schoolAuditLog).values({
        school: row.school as "otrojah" | "ahl-alquran",
        actorUserId: null,
        actorRole: "system",
        action: "replacement.expire",
        entityType: "teacher_replacement",
        entityId: row.id,
        groupId: row.groupId,
        before: { status: "active" },
        after: { status: "expired" },
        metadata: { source: "cron" },
      });
    }
    return NextResponse.json({ expired: expired.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Replacement expiry cron failed", error);
    return NextResponse.json({ error: "Expiry sync unavailable" }, { status: 503 });
  }
}
