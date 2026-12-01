import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  aqAttendance,
  aqEnrollments,
  aqEvaluations,
  aqHalaqas,
  aqProgress,
  aqTasks,
} from "@/db/schema";
import { getAqUser, studentInHalaqa, userCanTeachHalaqa } from "@/lib/ahl-alquran/auth";
import { getAqData } from "@/lib/ahl-alquran/data";
import { aqToday } from "@/lib/ahl-alquran/i18n";
import { isValidWorkDate, writeAudit } from "@/lib/school-access";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Record attendance (bulk), Quran progress (recitation/hifz/morajaa), evaluations, or assign tasks. */
export async function POST(request: Request) {
  const user = await getAqUser();
  if (!user) return fail("Unauthorized", 401);
  if (user.role === "student") return fail("Only teachers and administrators can record Halaqa entries.", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = String(body.kind ?? "");
  const halaqaId = Number(body.halaqaId);
  if (!halaqaId) return fail("halaqaId is required.");

  if (!(await userCanTeachHalaqa(user, halaqaId))) {
    return fail("You do not have access to this Halaqa.", 403);
  }

  const [halaqa] = await db.select().from(aqHalaqas).where(eq(aqHalaqas.id, halaqaId)).limit(1);
  if (!halaqa) return fail("Halaqa not found.", 404);

  if (kind === "attendance") {
    const date = typeof body.date === "string" && body.date ? body.date : aqToday();
    if (!isValidWorkDate(date)) return fail("Invalid attendance date.", 400);
    const entries = Array.isArray(body.entries)
      ? (body.entries as { studentId?: number; status?: string; note?: string }[])
      : [];
    if (!entries.length) return fail("No attendance records supplied.");

    // Validate the entire batch before any write: never accept students from another Halaqa.
    const studentIds = entries.map((entry) => Number(entry.studentId));
    if (studentIds.some((id) => !Number.isSafeInteger(id) || id <= 0) || new Set(studentIds).size !== studentIds.length) return fail("Invalid or duplicate student in attendance batch.", 400);
    const activeEnrollments = await db.select({ studentId: aqEnrollments.studentId }).from(aqEnrollments).where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.status, "active")));
    const activeIds = new Set(activeEnrollments.map((row) => row.studentId));
    if (studentIds.some((id) => !activeIds.has(id))) return fail("Student is not actively enrolled in this Halaqa.", 403);

    // V5: idempotent upsert on (halaqa, student, date) via the unique index from
    // migration 0001. Retries update the same row; concurrent batches cannot
    // create duplicates. Each write is audited in the same transaction.
    await db.transaction(async (tx) => {
      for (const entry of entries) {
        const studentId = Number(entry.studentId);
        if (!studentId) continue;
        const status = ["present", "late", "excused", "absent"].includes(String(entry.status))
          ? String(entry.status)
          : "present";
        const note = typeof entry.note === "string" && entry.note.trim() ? entry.note.trim() : null;
        const before = (await tx.select().from(aqAttendance).where(and(eq(aqAttendance.halaqaId, halaqaId), eq(aqAttendance.studentId, studentId), eq(aqAttendance.date, date))).limit(1))[0];
        const [saved] = await tx.insert(aqAttendance).values({
          halaqaId,
          halaqaName: halaqa.name,
          studentId,
          recordedBy: user.id,
          date,
          status,
          note,
        }).onConflictDoUpdate({
          target: [aqAttendance.halaqaId, aqAttendance.studentId, aqAttendance.date],
          set: { status, note, recordedBy: user.id },
        }).returning();
        await writeAudit(
          {
            school: "ahl-alquran",
            actorUserId: user.id,
            actorRole: user.role,
            action: before ? "attendance.update" : "attendance.create",
            entityType: "aq_attendance",
            entityId: saved.id,
            groupId: halaqaId,
            before: before ? { status: before.status, note: before.note } : null,
            after: { status, note },
            metadata: { studentId, date },
          },
          tx,
        );
      }
    });
    return Response.json({ data: await getAqData(user) });
  }

  if (kind === "progress") {
    const studentId = Number(body.studentId);
    const surah = String(body.surah ?? "").trim();
    if (!studentId || !surah) return fail("Student and Surah are required.");
    if (!(await studentInHalaqa(studentId, halaqaId))) {
      return fail("Student is not actively enrolled in this Halaqa.", 400);
    }
    const type = ["recitation", "hifz", "morajaa"].includes(String(body.type)) ? String(body.type) : "hifz";
    const fromAyah = Math.max(1, Number(body.fromAyah) || 1);
    const toAyah = Math.max(fromAyah, Number(body.toAyah) || fromAyah);
    const pages = Math.max(0, Number(body.pages) || 0);
    const rating = ["excellent", "good", "needs_review"].includes(String(body.rating)) ? String(body.rating) : "good";
    const date = typeof body.date === "string" && body.date ? body.date : aqToday();
    const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;

    await db.insert(aqProgress).values({
      halaqaId,
      halaqaName: halaqa.name,
      studentId,
      teacherId: user.id,
      type,
      surah,
      fromAyah,
      toAyah,
      pages,
      rating,
      notes,
      date,
    });
    return Response.json({ data: await getAqData(user) }, { status: 201 });
  }

  if (kind === "evaluation") {
    const studentId = Number(body.studentId);
    const passage = String(body.passage ?? "").trim();
    const feedback = String(body.feedback ?? "").trim();
    if (!studentId || !passage || !feedback) return fail("Student, passage, and feedback are required.");
    if (!(await studentInHalaqa(studentId, halaqaId))) {
      return fail("Student is not actively enrolled in this Halaqa.", 400);
    }
    const score = Math.max(0, Math.min(100, Number(body.score ?? 85)));
    const rating = ["excellent", "good", "needs_support"].includes(String(body.rating))
      ? String(body.rating)
      : score >= 90 ? "excellent" : score >= 75 ? "good" : "needs_support";
    const date = typeof body.date === "string" && body.date ? body.date : aqToday();

    await db.insert(aqEvaluations).values({
      halaqaId,
      halaqaName: halaqa.name,
      studentId,
      teacherId: user.id,
      passage,
      score,
      rating,
      feedback,
      date,
    });
    return Response.json({ data: await getAqData(user) }, { status: 201 });
  }

  if (kind === "task") {
    const title = String(body.title ?? "").trim();
    const passage = String(body.passage ?? "").trim();
    if (!title || !passage) return fail("Task title and Quran passage are required.");
    const type = ["recitation", "hifz", "morajaa"].includes(String(body.type)) ? String(body.type) : "hifz";
    const instructions = typeof body.instructions === "string" && body.instructions.trim() ? body.instructions.trim() : null;
    const dueDate = typeof body.dueDate === "string" && body.dueDate ? body.dueDate : null;

    let targetStudentIds: number[] = [];
    if (body.target === "all") {
      const enrolled = await db
        .select({ studentId: aqEnrollments.studentId })
        .from(aqEnrollments)
        .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.status, "active")));
      targetStudentIds = [...new Set(enrolled.map((e) => e.studentId))];
    } else if (body.target === "selected") {
      const requested = Array.isArray(body.studentIds) ? body.studentIds.map(Number) : [];
      if (!requested.length || requested.length > 500 || requested.some((id) => !Number.isSafeInteger(id) || id <= 0) || new Set(requested).size !== requested.length) return fail("Provide unique valid student IDs.");
      const enrolled = await db.select({ studentId: aqEnrollments.studentId }).from(aqEnrollments)
        .where(and(eq(aqEnrollments.halaqaId, halaqaId), eq(aqEnrollments.status, "active")));
      const allowed = new Set(enrolled.map((e) => e.studentId));
      if (requested.some((id) => !allowed.has(id))) return fail("All students must be actively enrolled in this Halaqa.", 403);
      targetStudentIds = requested;
    } else {
      const sid = Number(body.studentId);
      if (sid && (await studentInHalaqa(sid, halaqaId))) targetStudentIds = [sid];
    }
    if (!targetStudentIds.length) return fail("Select at least one active student in this Halaqa.");

    await db.insert(aqTasks).values(
      targetStudentIds.map((studentId) => ({
        halaqaId,
        halaqaName: halaqa.name,
        studentId,
        teacherId: user.id,
        type,
        title,
        passage,
        instructions,
        dueDate,
        status: "pending",
      })),
    );
    return Response.json({ data: await getAqData(user) }, { status: 201 });
  }

  return fail("Unknown record type.");
}

/** Update a task status (students can complete their own tasks; teachers/admins can update tasks/progress/evaluations). */
export async function PATCH(request: Request) {
  const user = await getAqUser();
  if (!user) return fail("Unauthorized", 401);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = String(body.kind ?? "");
  const id = Number(body.id);
  if (!id) return fail("Valid record id required.");

  if (kind === "task") {
    const [task] = await db.select().from(aqTasks).where(eq(aqTasks.id, id)).limit(1);
    if (!task) return fail("Task not found.", 404);

    if (user.role === "student") {
      if (task.studentId !== user.id) return fail("Forbidden.", 403);
      const nextStatus = body.status === "completed" ? "completed" : "pending";
      await db
        .update(aqTasks)
        .set({
          status: nextStatus,
          completedAt: nextStatus === "completed" ? new Date() : null,
          studentNote: typeof body.studentNote === "string" ? body.studentNote.trim() || null : task.studentNote,
        })
        .where(eq(aqTasks.id, id));
      return Response.json({ data: await getAqData(user) });
    }

    if (task.halaqaId === null ? user.role !== "admin" : !(await userCanTeachHalaqa(user, task.halaqaId))) return fail("Forbidden.", 403);
    const updates: Partial<typeof aqTasks.$inferInsert> = {};
    if (typeof body.title === "string" && body.title.trim()) updates.title = body.title.trim();
    if (typeof body.passage === "string" && body.passage.trim()) updates.passage = body.passage.trim();
    if ("instructions" in body) updates.instructions = typeof body.instructions === "string" ? body.instructions.trim() || null : null;
    if ("dueDate" in body) updates.dueDate = typeof body.dueDate === "string" && body.dueDate ? body.dueDate : null;
    if (body.status === "completed" || body.status === "pending") {
      updates.status = body.status;
      updates.completedAt = body.status === "completed" ? new Date() : null;
    }
    await db.update(aqTasks).set(updates).where(eq(aqTasks.id, id));
    return Response.json({ data: await getAqData(user) });
  }

  if (user.role === "student") return fail("Forbidden.", 403);

  if (kind === "progress") {
    const [row] = await db.select().from(aqProgress).where(eq(aqProgress.id, id)).limit(1);
    if (!row) return fail("Record not found.", 404);
    if (row.halaqaId === null ? user.role !== "admin" : !(await userCanTeachHalaqa(user, row.halaqaId))) return fail("Forbidden.", 403);
    await db
      .update(aqProgress)
      .set({
        type: ["recitation", "hifz", "morajaa"].includes(String(body.type)) ? String(body.type) : row.type,
        surah: typeof body.surah === "string" && body.surah.trim() ? body.surah.trim() : row.surah,
        fromAyah: body.fromAyah ? Math.max(1, Number(body.fromAyah)) : row.fromAyah,
        toAyah: body.toAyah ? Math.max(1, Number(body.toAyah)) : row.toAyah,
        pages: body.pages !== undefined ? Math.max(0, Number(body.pages)) : row.pages,
        rating: ["excellent", "good", "needs_review"].includes(String(body.rating)) ? String(body.rating) : row.rating,
        notes: "notes" in body ? (typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null) : row.notes,
        date: typeof body.date === "string" && body.date ? body.date : row.date,
      })
      .where(eq(aqProgress.id, id));
    return Response.json({ data: await getAqData(user) });
  }

  if (kind === "evaluation") {
    const [row] = await db.select().from(aqEvaluations).where(eq(aqEvaluations.id, id)).limit(1);
    if (!row) return fail("Evaluation not found.", 404);
    if (row.halaqaId === null ? user.role !== "admin" : !(await userCanTeachHalaqa(user, row.halaqaId))) return fail("Forbidden.", 403);
    const score = body.score !== undefined ? Math.max(0, Math.min(100, Number(body.score))) : row.score;
    await db
      .update(aqEvaluations)
      .set({
        passage: typeof body.passage === "string" && body.passage.trim() ? body.passage.trim() : row.passage,
        score,
        rating: ["excellent", "good", "needs_support"].includes(String(body.rating)) ? String(body.rating) : row.rating,
        feedback: typeof body.feedback === "string" && body.feedback.trim() ? body.feedback.trim() : row.feedback,
        date: typeof body.date === "string" && body.date ? body.date : row.date,
      })
      .where(eq(aqEvaluations.id, id));
    return Response.json({ data: await getAqData(user) });
  }

  return fail("Unknown record type.");
}

/** Delete an accidental entry (restricted to the Halaqa's assigned teacher or admin). */
export async function DELETE(request: Request) {
  const user = await getAqUser();
  if (!user || user.role === "student") return fail("Forbidden.", 403);

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") ?? "";
  const id = Number(url.searchParams.get("id"));
  if (!id) return fail("Valid id required.");

  if (kind === "progress") {
    const [row] = await db.select().from(aqProgress).where(eq(aqProgress.id, id)).limit(1);
    if (!row) return fail("Not found.", 404);
    if (row.halaqaId === null ? user.role !== "admin" : !(await userCanTeachHalaqa(user, row.halaqaId))) return fail("Forbidden.", 403);
    await db.delete(aqProgress).where(eq(aqProgress.id, id));
  } else if (kind === "evaluation") {
    const [row] = await db.select().from(aqEvaluations).where(eq(aqEvaluations.id, id)).limit(1);
    if (!row) return fail("Not found.", 404);
    if (row.halaqaId === null ? user.role !== "admin" : !(await userCanTeachHalaqa(user, row.halaqaId))) return fail("Forbidden.", 403);
    await db.delete(aqEvaluations).where(eq(aqEvaluations.id, id));
  } else if (kind === "task") {
    const [row] = await db.select().from(aqTasks).where(eq(aqTasks.id, id)).limit(1);
    if (!row) return fail("Not found.", 404);
    if (row.halaqaId === null ? user.role !== "admin" : !(await userCanTeachHalaqa(user, row.halaqaId))) return fail("Forbidden.", 403);
    await db.delete(aqTasks).where(eq(aqTasks.id, id));
  } else if (kind === "attendance") {
    const [row] = await db.select().from(aqAttendance).where(eq(aqAttendance.id, id)).limit(1);
    if (!row) return fail("Not found.", 404);
    if (row.halaqaId === null ? user.role !== "admin" : !(await userCanTeachHalaqa(user, row.halaqaId))) return fail("Forbidden.", 403);
    await db.delete(aqAttendance).where(eq(aqAttendance.id, id));
  } else {
    return fail("Unknown kind.");
  }

  return Response.json({ data: await getAqData(user) });
}
