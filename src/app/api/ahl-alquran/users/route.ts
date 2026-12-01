import { and, eq } from "drizzle-orm";
import { db, pool } from "@/db";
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
import { getAqUser, hashAqPassword, sanitizeAqUser, userCanManageHalaqas } from "@/lib/ahl-alquran/auth";
import { getAqData } from "@/lib/ahl-alquran/data";
import { recordChangeAudit } from "@/lib/audit-diff";

import { validateSchoolAccount, validateNewPassword } from "@/lib/school-user-validation";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Register a new Teacher or Adult Student in Ahl Al-Quran (optionally assigning to a Halaqa immediately). */
export async function POST(request: Request) {
  const user = await getAqUser();
  if (!user) return fail("Unauthorized", 401);
  if (!userCanManageHalaqas(user)) return fail("Administrator access required.", 403);

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    password?: string;
    role?: string;
    phone?: string;
    notes?: string;
    canManageHalaqas?: boolean;
    halaqaId?: number;
  };

  const account = validateSchoolAccount(body.name, body.email);
  const name = account?.name ?? "";
  const email = account?.email ?? "";
  const role = body.role === "teacher" ? "teacher" : "student";
  if (!name || !email) return fail("Name and email are required.");
  if (role === "teacher" && user.role !== "admin") {
    return fail("Only the administrator can register new teacher accounts.", 403);
  }

  const dup = await db.select({ id: aqUsers.id }).from(aqUsers).where(eq(aqUsers.email, email)).limit(1);
  if (dup.length) return fail("An account with this email already exists in Ahl Al-Quran.", 409);

  if (!validateNewPassword(body.password)) return fail("A password of at least 12 characters is required.");
  const passwordHash = hashAqPassword(body.password!);
  const [created] = await db
    .insert(aqUsers)
    .values({
      name,
      email,
      passwordHash,
      role,
      phone: body.phone?.trim() || null,
      notes: body.notes?.trim() || null,
      canManageHalaqas: user.role === "admin" && role === "teacher" ? Boolean(body.canManageHalaqas) : false,
      status: "active",
      language: "ar",
    })
    .returning();

  const halaqaId = Number(body.halaqaId);
  if (halaqaId) {
    const [halaqa] = await db.select().from(aqHalaqas).where(eq(aqHalaqas.id, halaqaId)).limit(1);
    if (halaqa) {
      if (role === "teacher") {
        await db.insert(aqHalaqaTeachers).values({ halaqaId: halaqa.id, teacherId: created.id }).onConflictDoNothing();
      } else {
        await db.insert(aqEnrollments).values({
          halaqaId: halaqa.id,
          halaqaName: halaqa.name,
          studentId: created.id,
          status: "active",
        });
      }
    }
  }

  await recordChangeAudit({
    school: "ahl-alquran",
    actorUserId: user.id,
    actorRole: user.role,
    action: role === "student" ? "aq_student.create" : "aq_teacher.create",
    entityType: role === "student" ? "aq_student" : "aq_teacher",
    entityId: created.id,
    before: null,
    after: created as unknown as Record<string, unknown>,
  });
  return Response.json({ created: sanitizeAqUser(created), data: await getAqData(user) }, { status: 201 });
}

/** Update a Teacher or Adult Student account (including granting/revoking teacher Halaqa management permission). */
export async function PATCH(request: Request) {
  const user = await getAqUser();
  if (!user || user.role !== "admin") return fail("Administrator access required.", 403);

  const body = (await request.json().catch(() => ({}))) as {
    id?: number;
    name?: string;
    email?: string;
    password?: string;
    phone?: string | null;
    notes?: string | null;
    status?: string;
    canManageHalaqas?: boolean;
  };

  const id = Number(body.id);
  if (!id) return fail("Valid user id required.");
  const [existing] = await db.select().from(aqUsers).where(eq(aqUsers.id, id)).limit(1);
  if (!existing) return fail("Account not found.", 404);
  if (existing.role === "admin") return fail("Administrator accounts are protected.", 403);

  const updates: Partial<typeof aqUsers.$inferInsert> = {};
  if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
  if (typeof body.email === "string" && body.email.trim()) updates.email = body.email.trim().toLowerCase();
  if (typeof body.password === "string" && body.password.length) {
    if (!validateNewPassword(body.password)) return fail("A password of at least 12 characters is required.");
    updates.passwordHash = hashAqPassword(body.password);
  }
  if ("phone" in body) updates.phone = body.phone?.trim() || null;
  if ("notes" in body) updates.notes = body.notes?.trim() || null;
  if (body.status === "active" || body.status === "inactive") updates.status = body.status;
  if (existing.role === "teacher" && typeof body.canManageHalaqas === "boolean") {
    updates.canManageHalaqas = body.canManageHalaqas;
  }

  try {
    const [updated] = await db.update(aqUsers).set(updates).where(eq(aqUsers.id, id)).returning();
    await recordChangeAudit({
      school: "ahl-alquran",
      actorUserId: user.id,
      actorRole: user.role,
      action: existing.role === "student" ? "aq_student.update" : "aq_teacher.update",
      entityType: existing.role === "student" ? "aq_student" : "aq_teacher",
      entityId: id,
      before: existing as unknown as Record<string, unknown>,
      after: updated as unknown as Record<string, unknown>,
      // Password changes are recorded as a fact, never as a value: the diff
      // helper already drops passwordHash, this metadata states it explicitly.
      metadata: typeof updates.passwordHash === "string" ? { passwordChanged: true } : {},
    });
    return Response.json({ updated: sanitizeAqUser(updated), data: await getAqData(user) });
  } catch {
    return fail("Could not update account (email may already be in use).", 400);
  }
}

/** Delete an unused Teacher or Student account (blocks deletion if historical records exist so history is preserved). */
export async function DELETE(request: Request) {
  const user = await getAqUser();
  if (!user || user.role !== "admin") return fail("Administrator access required.", 403);

  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!id || id === user.id) return fail("Cannot delete this account.", 400);

  const [existing] = await db.select().from(aqUsers).where(eq(aqUsers.id, id)).limit(1);
  if (!existing || existing.role === "admin") return fail("Account cannot be removed.", 400);
  const linked = await pool.query("SELECT 1 FROM migration_identity_map WHERE source_system = $1 AND source_user_id = $2 LIMIT 1", ["ahl-alquran", id]);
  if (linked.rowCount) return fail("Account linked to V3 cannot be deleted.", 403);

  const [att, prog, ev, tk, activeEnr] = await Promise.all([
    db.select({ id: aqAttendance.id }).from(aqAttendance).where(eq(aqAttendance.studentId, id)).limit(1),
    db.select({ id: aqProgress.id }).from(aqProgress).where(eq(aqProgress.studentId, id)).limit(1),
    db.select({ id: aqEvaluations.id }).from(aqEvaluations).where(eq(aqEvaluations.studentId, id)).limit(1),
    db.select({ id: aqTasks.id }).from(aqTasks).where(eq(aqTasks.studentId, id)).limit(1),
    db.select({ id: aqEnrollments.id }).from(aqEnrollments).where(and(eq(aqEnrollments.studentId, id), eq(aqEnrollments.status, "active"))).limit(1),
  ]);

  if (activeEnr.length) return fail("Remove the student from active Halaqas before deleting their account.", 400);
  if (att.length || prog.length || ev.length || tk.length) {
    return fail("This student has saved learning/attendance history. Deactivate the account instead of deleting.", 400);
  }

  await db.delete(aqUsers).where(eq(aqUsers.id, id));
  await recordChangeAudit({
    school: "ahl-alquran",
    actorUserId: user.id,
    actorRole: user.role,
    action: existing.role === "student" ? "aq_student.delete" : "aq_teacher.delete",
    entityType: existing.role === "student" ? "aq_student" : "aq_teacher",
    entityId: id,
    before: existing as unknown as Record<string, unknown>,
    after: null,
  });
  return Response.json({ deletedId: id, data: await getAqData(user) });
}
