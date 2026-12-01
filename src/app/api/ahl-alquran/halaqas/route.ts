import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqaTeachers, aqHalaqas, aqUsers } from "@/db/schema";
import { getAqUser, userCanManageHalaqas, userCanTeachHalaqa } from "@/lib/ahl-alquran/auth";
import { getAqData } from "@/lib/ahl-alquran/data";
import { ensureAqSeeded } from "@/lib/ahl-alquran/seed";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const validMode = (value: unknown) => value === "onsite" || value === "online" || value === "hybrid";
function parseLink(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") ? url.toString() : undefined;
  } catch { return undefined; }
}


export async function GET() {
  const user = await getAqUser();
  if (!user) return fail("Unauthorized", 401);
  const data = await getAqData(user);
  return Response.json({ user, data });
}

/** Create a new independent Halaqa (name/number, schedule, optional description, teachers, students). */
export async function POST(request: Request) {
  const user = await getAqUser();
  if (!user) return fail("Unauthorized", 401);
  if (!userCanManageHalaqas(user)) {
    return fail("Only the administrator (or an explicitly authorized teacher) can create Halaqas.", 403);
  }
  await ensureAqSeeded();

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    schedule?: string;
    description?: string | null;
    teacherIds?: number[];
    studentIds?: number[];
    deliveryMode?: string;
    meetingUrl?: string | null;
    whiteboardUrl?: string | null;
  };

  if (body.deliveryMode !== undefined && !validMode(body.deliveryMode)) return fail("Invalid delivery mode.");
  const meetingUrl = parseLink(body.meetingUrl ?? null);
  const whiteboardUrl = parseLink(body.whiteboardUrl ?? null);
  if (meetingUrl === undefined || whiteboardUrl === undefined) return fail("Invalid meeting or whiteboard URL.");
  const name = (body.name ?? "").trim();
  if (!name) return fail("Halaqa name or number is required.");

  const schedule = (body.schedule ?? "").trim();
  const description = body.description?.trim() ? body.description.trim() : null;

  const [created] = await db
    .insert(aqHalaqas)
    .values({
      name,
      schedule,
      description,
      deliveryMode: body.deliveryMode ?? "onsite",
      meetingUrl,
      whiteboardUrl,
      status: "active",
      createdBy: user.id,
    })
    .returning();

  const teacherIds = [...new Set((Array.isArray(body.teacherIds) ? body.teacherIds : []).map(Number).filter(Boolean))];
  if (user.role === "teacher" && !teacherIds.includes(user.id)) {
    teacherIds.push(user.id);
  }
  if (teacherIds.length) {
    const validTeachers = await db.select({ id: aqUsers.id }).from(aqUsers).where(eq(aqUsers.role, "teacher"));
    const allowedSet = new Set(validTeachers.map((t) => t.id));
    const rows = teacherIds.filter((id) => allowedSet.has(id)).map((teacherId) => ({ halaqaId: created.id, teacherId }));
    if (rows.length) await db.insert(aqHalaqaTeachers).values(rows).onConflictDoNothing();
  }

  const studentIds = [...new Set((Array.isArray(body.studentIds) ? body.studentIds : []).map(Number).filter(Boolean))];
  if (studentIds.length) {
    const validStudents = await db.select({ id: aqUsers.id }).from(aqUsers).where(eq(aqUsers.role, "student"));
    const allowedSet = new Set(validStudents.map((s) => s.id));
    const rows = studentIds
      .filter((id) => allowedSet.has(id))
      .map((studentId) => ({ halaqaId: created.id, halaqaName: created.name, studentId, status: "active" }));
    if (rows.length) await db.insert(aqEnrollments).values(rows);
  }

  const data = await getAqData(user);
  return Response.json({ halaqa: created, data }, { status: 201 });
}

/** Edit Halaqa, archive/restore, manage teachers (assign/replace/remove), manage students (enroll/remove/transfer). */
export async function PATCH(request: Request) {
  const user = await getAqUser();
  if (!user) return fail("Unauthorized", 401);
  const canManage = userCanManageHalaqas(user);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? "update");
  // V5-6.42 — l'enseignant de la halaqa a le droit d'écrire **le lien** ; tout le
  // reste (nom, horaire, statut, enseignants, élèves) exige la direction.
  if (!canManage && action !== "update") {
    return fail("Only the administrator (or an explicitly authorized teacher) can manage Halaqas.", 403);
  }
  const halaqaId = Number(body.halaqaId ?? body.id);
  if (!halaqaId) return fail("Valid halaqaId is required.");

  const [halaqa] = await db.select().from(aqHalaqas).where(eq(aqHalaqas.id, halaqaId)).limit(1);
  if (!halaqa) return fail("Halaqa not found.", 404);

  // V5-6.42 — l'enseignant de la halaqa écrit **le lien de la réunion** : il
  // l'ajoute, le corrige, l'efface. Le reste de la fiche (nom, horaire, statut,
  // enseignants, élèves) demeure la décision de la direction. Un enseignant
  // d'une autre halaqa n'a rien à y faire.
  if (action === "update" && !canManage) {
    const onlyLink = Object.keys(body).every((key) =>
      ["action", "halaqaId", "id", "meetingUrl", "deliveryMode", "whiteboardUrl"].includes(key),
    );
    if (!onlyLink) {
      return fail("A teacher can only change the meeting link of the Halaqas they teach.", 403);
    }
    if (!(await userCanTeachHalaqa(user, halaqaId))) {
      return fail("This Halaqa is not yours.", 403);
    }
  }

  if (action === "update") {
    if ("deliveryMode" in body && !validMode(body.deliveryMode)) return fail("Invalid delivery mode.");
    const meetingUrl = "meetingUrl" in body ? parseLink(body.meetingUrl) : null;
    const whiteboardUrl = "whiteboardUrl" in body ? parseLink(body.whiteboardUrl) : null;
    if (meetingUrl === undefined || whiteboardUrl === undefined) return fail("Invalid meeting or whiteboard URL.");
    const updates: Partial<typeof aqHalaqas.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) return fail("Halaqa name cannot be empty.");
      updates.name = trimmed;
    }
    if (typeof body.schedule === "string") updates.schedule = body.schedule.trim();
    if ("deliveryMode" in body) updates.deliveryMode = body.deliveryMode as "onsite" | "online" | "hybrid";
    if ("meetingUrl" in body) updates.meetingUrl = meetingUrl;
    if ("whiteboardUrl" in body) updates.whiteboardUrl = whiteboardUrl;
    if ("description" in body) {
      updates.description = typeof body.description === "string" && body.description.trim() ? body.description.trim() : null;
    }
    if (body.status === "active" || body.status === "archived") {
      updates.status = body.status;
    }
    const [updated] = await db.update(aqHalaqas).set(updates).where(eq(aqHalaqas.id, halaqaId)).returning();
    // Update active enrollment label if Halaqa was renamed (keeps past ended enrollments intact)
    if (updates.name && updates.name !== halaqa.name) {
      await db
        .update(aqEnrollments)
        .set({ halaqaName: updates.name })
        .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.status, "active")));
    }
    return Response.json({ halaqa: updated, data: await getAqData(user) });
  }

  if (action === "assign-teacher") {
    const teacherId = Number(body.teacherId);
    const [teacher] = await db
      .select({ id: aqUsers.id })
      .from(aqUsers)
      .where(and(eq(aqUsers.id, teacherId), eq(aqUsers.role, "teacher")))
      .limit(1);
    if (!teacher) return fail("Teacher not found.", 404);
    await db.insert(aqHalaqaTeachers).values({ halaqaId, teacherId }).onConflictDoNothing();
    return Response.json({ data: await getAqData(user) });
  }

  if (action === "remove-teacher") {
    const teacherId = Number(body.teacherId);
    await db
      .delete(aqHalaqaTeachers)
      .where(and(eq(aqHalaqaTeachers.halaqaId, halaqaId), eq(aqHalaqaTeachers.teacherId, teacherId)));
    return Response.json({ data: await getAqData(user) });
  }

  if (action === "replace-teacher") {
    const oldTeacherId = Number(body.oldTeacherId);
    const newTeacherId = Number(body.newTeacherId);
    if (!oldTeacherId || !newTeacherId) return fail("Select both current and replacement teacher.");
    const [teacher] = await db
      .select({ id: aqUsers.id })
      .from(aqUsers)
      .where(and(eq(aqUsers.id, newTeacherId), eq(aqUsers.role, "teacher")))
      .limit(1);
    if (!teacher) return fail("Replacement teacher not found.", 404);
    await db
      .delete(aqHalaqaTeachers)
      .where(and(eq(aqHalaqaTeachers.halaqaId, halaqaId), eq(aqHalaqaTeachers.teacherId, oldTeacherId)));
    await db.insert(aqHalaqaTeachers).values({ halaqaId, teacherId: newTeacherId }).onConflictDoNothing();
    return Response.json({ data: await getAqData(user) });
  }

  if (action === "enroll-student") {
    const studentId = Number(body.studentId);
    const [student] = await db
      .select({ id: aqUsers.id })
      .from(aqUsers)
      .where(and(eq(aqUsers.id, studentId), eq(aqUsers.role, "student")))
      .limit(1);
    if (!student) return fail("Student not found.", 404);
    const existingActive = await db
      .select({ id: aqEnrollments.id })
      .from(aqEnrollments)
      .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")))
      .limit(1);
    if (!existingActive.length) {
      await db.insert(aqEnrollments).values({
        halaqaId,
        halaqaName: halaqa.name,
        studentId,
        status: "active",
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
      });
    }
    return Response.json({ data: await getAqData(user) });
  }

  if (action === "remove-student") {
    const studentId = Number(body.studentId);
    // Mark enrollment removed — never deletes student account or attendance/progress records!
    await db
      .update(aqEnrollments)
      .set({
        status: "removed",
        endedAt: new Date(),
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
      })
      .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")));
    return Response.json({ data: await getAqData(user) });
  }

  if (action === "transfer-student") {
    const studentId = Number(body.studentId);
    const targetHalaqaId = Number(body.targetHalaqaId);
    if (!studentId || !targetHalaqaId || targetHalaqaId === halaqaId) {
      return fail("Choose a different destination Halaqa.");
    }
    const [target] = await db.select().from(aqHalaqas).where(eq(aqHalaqas.id, targetHalaqaId)).limit(1);
    if (!target) return fail("Destination Halaqa not found.", 404);

    // 1. Close current active enrollment as transferred (audit history kept; learning & attendance untouched)
    await db
      .update(aqEnrollments)
      .set({
        status: "transferred",
        transferredToHalaqaId: target.id,
        transferredToName: target.name,
        endedAt: new Date(),
        note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
      })
      .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")));

    // 2. Ensure active enrollment in destination Halaqa (supports case where student was already also enrolled there)
    const alreadyInTarget = await db
      .select({ id: aqEnrollments.id })
      .from(aqEnrollments)
      .where(and(eq(aqEnrollments.halaqaId, target.id), eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")))
      .limit(1);
    if (!alreadyInTarget.length) {
      await db.insert(aqEnrollments).values({
        halaqaId: target.id,
        halaqaName: target.name,
        studentId,
        status: "active",
      });
    }
    return Response.json({ data: await getAqData(user) });
  }

  return fail("Unsupported Halaqa action.");
}

/** Delete an empty Halaqa. Preserves all student accounts, teacher accounts, and historical records. */
export async function DELETE(request: Request) {
  const user = await getAqUser();
  if (!user) return fail("Unauthorized", 401);
  if (!userCanManageHalaqas(user)) {
    return fail("Only the administrator (or an explicitly authorized teacher) can delete Halaqas.", 403);
  }

  const halaqaId = Number(new URL(request.url).searchParams.get("id"));
  if (!halaqaId) return fail("Valid Halaqa id is required.");

  const [halaqa] = await db.select().from(aqHalaqas).where(eq(aqHalaqas.id, halaqaId)).limit(1);
  if (!halaqa) return fail("Halaqa not found.", 404);

  const activeStudents = await db
    .select({ id: aqEnrollments.id })
    .from(aqEnrollments)
    .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.status, "active")));

  if (activeStudents.length > 0) {
    return fail("Only an empty Halaqa can be deleted. Transfer or remove its students first, or archive the Halaqa.", 400);
  }

  // Foreign keys on aq_attendance, aq_progress, aq_evaluations, aq_tasks, aq_enrollments are ON DELETE SET NULL,
  // and `halaqa_name` preserves the historical name forever. Teacher & student accounts in aq_users are untouched.
  await db.delete(aqHalaqas).where(eq(aqHalaqas.id, halaqaId));
  return Response.json({ deletedId: halaqaId, data: await getAqData(user) });
}
