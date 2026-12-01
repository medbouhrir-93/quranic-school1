import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { aqUsers, staff, teacherAttendance, teacherPayroll } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import {
  canTeachGroup,
  isFutureWorkDate,
  isPayrollPaidForPeriod,
  isValidDurationMinutes,
  isValidIdempotencyKey,
  isValidWorkDate,
  ensureTeacherAccounts,
  listActiveTeachers,
  listGroupTeacherLinks,
  listTeacherDirectory,
  todayInSchoolTimezone,
  toCsv,
  writeAudit,
  type School,
} from "@/lib/school-access";
import { addDays, formatHours, mondayOf, monthOf, monthRange, summarizeHours, type HoursRecord } from "@/lib/teacher-hours";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400, extra?: Record<string, unknown>) =>
  Response.json({ error, ...extra }, { status });

async function identity(school: School) {
  const user = school === "otrojah" ? await getCurrentUser() : await getAqUser();
  if (!user || !["admin", "teacher"].includes(user.role)) return null;
  return { id: user.id, role: user.role as "admin" | "teacher" };
}

/**
 * Groups the caller may record hours for, each carrying the teacher(s) attached
 * to it so the panel can link the two selects in both directions (V5-3.2).
 */
async function groupsFor(school: School, userId: number, admin: boolean) {
  const { groups } = await listGroupTeacherLinks(school);
  if (admin) return groups;
  // V5: permanent ∪ active replacements (expiry computed server-side).
  const { getEffectiveGroupIds } = await import("@/lib/school-access");
  const effective = new Set(await getEffectiveGroupIds(school, userId));
  return groups.filter((group) => effective.has(group.id));
}

/**
 * Name lookup for the rows we display. The directory covers everyone who can
 * own hours today (including teachers promoted through a Halaqa or a freshly
 * provisioned account); the raw tables are unioned in so that hours recorded by
 * someone who has since left still render with a name instead of `#42`.
 */
async function teacherNames(school: School) {
  const names = new Map<number, string>();
  for (const row of await listTeacherDirectory(school)) {
    if (row.userId !== null) names.set(row.userId, row.name);
  }
  if (school === "otrojah") {
    for (const row of await db.select({ id: staff.userId, name: staff.name }).from(staff)) {
      if (row.id !== null && !names.has(row.id)) names.set(row.id, row.name);
    }
  } else {
    for (const row of await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers)) {
      if (!names.has(row.id)) names.set(row.id, row.name);
    }
  }
  return [...names].map(([id, name]) => ({ id, name }));
}

function minutesOf(r: { durationMinutes: number | null; checkIn: Date; checkOut: Date | null }): number {
  if (r.durationMinutes) return r.durationMinutes;
  if (r.checkOut) return Math.max(0, Math.round((r.checkOut.getTime() - r.checkIn.getTime()) / 60000));
  return 0;
}

/**
 * V5-3 — weekly board / monthly statement.
 *
 * Returns a teacher × day matrix instead of a flat list, so the UI can draw the
 * board without re-aggregating 2000 rows in the browser. Teachers only ever see
 * their own row (the record query is already scoped above by role).
 */
async function summary(request: Request) {
  const url = new URL(request.url);
  const school = url.searchParams.get("school");
  if (school !== "otrojah" && school !== "ahl-alquran") return bad("Invalid school");
  const user = await identity(school);
  if (!user) return bad("Forbidden", 403);

  // The client may pass an explicit window, an anchor date (week containing it)
  // or a period "YYYY-MM" (whole month). With nothing at all the server uses the
  // school's current date, so the panel never needs a clock during render.
  let from = url.searchParams.get("from") ?? "";
  let to = url.searchParams.get("to") ?? "";
  const period = url.searchParams.get("period");
  const anchor = url.searchParams.get("anchor");
  if ((!from || !to) && period) {
    const range = monthRange(period);
    if (!range) return bad("Invalid period (expected YYYY-MM)");
    from = range.from;
    to = range.to;
  }
  if ((!from || !to) && anchor && isValidWorkDate(anchor)) {
    const start = mondayOf(anchor);
    from = start;
    to = addDays(start, 6);
  }
  if (!from || !to) {
    const start = mondayOf(todayInSchoolTimezone());
    from = start;
    to = addDays(start, 6);
  }
  // Strict calendar validation: "2026-13-01" must be rejected *before* the day
  // loop below, otherwise an invalid date would never advance.
  if (!isValidWorkDate(from) || !isValidWorkDate(to) || from > to) {
    return bad("from and to must be valid ISO dates with from <= to");
  }

  const conditions = [
    eq(teacherAttendance.school, school),
    gte(teacherAttendance.workDate, from),
    lte(teacherAttendance.workDate, to),
  ];
  if (user.role === "teacher") conditions.push(eq(teacherAttendance.teacherId, user.id));
  const teacherFilter = Number(url.searchParams.get("teacherId"));
  if (user.role === "admin" && Number.isSafeInteger(teacherFilter) && teacherFilter > 0) {
    conditions.push(eq(teacherAttendance.teacherId, teacherFilter));
  }

  const records = await db.select().from(teacherAttendance).where(and(...conditions)).limit(5000);
  const hoursRecords: HoursRecord[] = records.map((record) => ({
    teacherId: record.teacherId,
    workDate: record.workDate ?? new Date(record.checkIn).toISOString().slice(0, 10),
    status: record.status,
    minutes: record.durationMinutes ?? 0,
    correctionPending: record.correctionPending,
  }));

  // Days of the requested window, built from the range itself (no clock read).
  const days: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) days.push(cursor);
  // Bound the window: a board or a statement never needs more than two months.
  if (days.length > 62) return bad("Window too large (62 days maximum)");

  const names = await teacherNames(school);
  const nameMap = new Map(names.filter((row) => row.id !== null).map((row) => [row.id, row.name]));
  const activeTeachers = await listActiveTeachers(school);
  const teacherIds = user.role === "admin" ? activeTeachers.map((teacher) => teacher.id) : [user.id];

  const summaryData = summarizeHours(hoursRecords, days, teacherIds);

  // Payroll status for every month touched by the window (a week can straddle
  // two months, and a paid month freezes its hours).
  const periods = [...new Set(days.map((day) => monthOf(day)))];
  const payrollRows = await db
    .select()
    .from(teacherPayroll)
    .where(and(eq(teacherPayroll.school, school), inArray(teacherPayroll.period, periods)));
  const payroll = payrollRows.map((row) => ({
    teacherId: (school === "otrojah" ? row.otrojahStaffId : row.aqTeacherId) ?? null,
    period: row.period,
    status: row.status,
    amount: row.amount,
    paidAt: row.paidAt,
  }));

  if (url.searchParams.get("format") === "csv") {
    const columns = ["teacherId", "teacherName", "date", "approvedHours", "pendingHours", "corrections"];
    const rows = summaryData.teachers.flatMap((teacher) =>
      teacher.days.map((cell) => ({
        teacherId: teacher.teacherId,
        teacherName: nameMap.get(teacher.teacherId) ?? `#${teacher.teacherId}`,
        date: cell.date,
        approvedHours: formatHours(cell.approvedMinutes),
        pendingHours: formatHours(cell.pendingMinutes),
        corrections: cell.corrections,
      })),
    );
    const csv = toCsv(columns, rows);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="teacher-hours-${school}-${from}_${to}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return Response.json(
    {
      from,
      to,
      periods,
      days: summaryData.days,
      teachers: summaryData.teachers.map((row) => ({
        ...row,
        teacherName: nameMap.get(row.teacherId) ?? `#${row.teacherId}`,
        approvedHours: formatHours(row.approvedMinutes),
        pendingHours: formatHours(row.pendingMinutes),
      })),
      totals: { ...summaryData.totals, approvedHours: formatHours(summaryData.totals.approvedMinutes) },
      payroll,
      // V5-3 journal: every correction request still open in the window, so the
      // admin board and the "demandes de correction" tab share one request.
      corrections: records
        .filter((record) => record.correctionPending)
        .map((record) => ({
          id: record.id,
          teacherId: record.teacherId,
          teacherName: nameMap.get(record.teacherId) ?? `#${record.teacherId}`,
          groupId: record.groupId,
          workDate: record.workDate ?? new Date(record.checkIn).toISOString().slice(0, 10),
          durationMinutes: record.durationMinutes ?? 0,
          correctionReason: record.correctionReason,
          correctionRequestedAt: record.correctionRequestedAt,
        })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

async function get(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("view") === "summary") return summary(request);
  const school = url.searchParams.get("school");
  if (school !== "otrojah" && school !== "ahl-alquran") return bad("Invalid school");
  const user = await identity(school);
  if (!user) return bad("Forbidden", 403);
  const available = await groupsFor(school, user.id, user.role === "admin");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const teacherFilter = url.searchParams.get("teacherId");
  const conditions = [eq(teacherAttendance.school, school)];
  if (user.role === "teacher") conditions.push(eq(teacherAttendance.teacherId, user.id));
  else if (teacherFilter) conditions.push(eq(teacherAttendance.teacherId, Number(teacherFilter)));
  if (from && isValidWorkDate(from)) conditions.push(gte(teacherAttendance.workDate, from));
  if (to && isValidWorkDate(to)) conditions.push(lte(teacherAttendance.workDate, to));
  const records = await db
    .select()
    .from(teacherAttendance)
    .where(and(...conditions))
    .orderBy(desc(teacherAttendance.checkIn))
    .limit(2000);
  const names = await teacherNames(school);
  const nameMap = new Map(names.filter((r) => r.id !== null).map((r) => [r.id, r.name]));
  const groupMap = new Map(available.map((g) => [g.id, g.name]));
  const enriched = records.map((r) => ({
    ...r,
    teacherName: nameMap.get(r.teacherId) ?? `#${r.teacherId}`,
    groupName: groupMap.get(r.groupId) ?? `#${r.groupId}`,
  }));

  if (url.searchParams.get("format") === "csv") {
    const columns = [
      "id", "school", "teacherId", "teacherName", "groupId", "groupName", "workDate",
      "durationMinutes", "hours", "status", "declaredBy", "reviewedBy", "reviewedAt",
      "reviewNote", "correctionPending", "cancelReason", "checkIn",
    ];
    const csv = toCsv(
      columns,
      enriched.map((r) => ({
        ...r,
        hours: minutesOf(r) ? (minutesOf(r) / 60).toFixed(2) : "",
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : "",
        checkIn: r.checkIn ? new Date(r.checkIn).toISOString() : "",
      })),
    );
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="teacher-attendance-${school}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  // Teacher directory: every teaching row, whether or not it already owns hours.
  // `unlinked` lists the ones still missing an account, so the panel can offer a
  // one-click repair instead of letting them vanish from the list.
  const directory = user.role === "admin" ? await listTeacherDirectory(school) : [];
  const teachers = directory
    .filter((row) => row.hasAccount && row.userId !== null)
    .map((row) => ({
      id: row.userId as number,
      name: row.name,
      groupIds: row.groupIds,
      active: row.active,
      staffId: row.staffId,
    }));
  const unlinked = directory
    .filter((row) => !row.hasAccount)
    .map((row) => ({ staffId: row.staffId, name: row.name, email: row.email }));

  return Response.json(
    {
      groups: available,
      teachers: user.role === "admin" ? teachers : [],
      unlinked,
      records: enriched,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

type Body = {
  school?: string;
  action?: string;
  groupId?: number;
  recordId?: number;
  note?: string;
  reason?: string;
  teacherId?: number;
  workDate?: string;
  minutes?: number;
  idempotencyKey?: string;
  allowDuplicate?: boolean;
};

async function findExactDuplicate(school: School, teacherId: number, groupId: number, workDate: string, minutes: number, excludeId?: number) {
  const rows = await db
    .select()
    .from(teacherAttendance)
    .where(
      and(
        eq(teacherAttendance.school, school),
        eq(teacherAttendance.teacherId, teacherId),
        eq(teacherAttendance.groupId, groupId),
        eq(teacherAttendance.workDate, workDate),
        eq(teacherAttendance.durationMinutes, minutes),
        inArray(teacherAttendance.status, ["pending", "approved"]),
      ),
    )
    .limit(5);
  return rows.find((r) => r.id !== excludeId) ?? null;
}

async function post(request: Request) {
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || (body.school !== "otrojah" && body.school !== "ahl-alquran")) return bad("Invalid school");
  const school = body.school;
  const user = await identity(school);
  if (!user) return bad("Forbidden", 403);
  const action = body.action;

  // ── Repair: give every teaching employee the account hours need ──────────────
  // "Teachers & employees" only writes the staff row, while attendance is keyed
  // on users.id. Until this runs, such a teacher is invisible here and cannot be
  // paid by the hour. Idempotent: existing accounts are matched by e-mail.
  if (action === "repair-teacher-accounts") {
    if (user.role !== "admin") return bad("Only management can repair accounts", 403);
    const report = await ensureTeacherAccounts(school);
    await writeAudit({
      school,
      actorUserId: user.id,
      actorRole: user.role,
      action: "teacher_attendance.repair_accounts",
      entityType: "staff",
      entityId: 0,
      before: null,
      after: report,
    });
    return Response.json({ report });
  }

  // ── Declare / Edit ──────────────────────────────────────────────────────────
  if (action === "declare" || action === "edit") {
    const editing = action === "edit";
    // Load the target record first when editing: an admin correcting a row may
    // omit teacherId, in which case the record's own teacher is used.
    let existing: typeof teacherAttendance.$inferSelect | undefined;
    if (editing) {
      const recordId = Number(body.recordId);
      if (!Number.isSafeInteger(recordId) || recordId <= 0) return bad("Invalid record");
      [existing] = await db
        .select()
        .from(teacherAttendance)
        .where(and(eq(teacherAttendance.school, school), eq(teacherAttendance.id, recordId)))
        .limit(1);
      if (!existing) return bad("Record not found", 404);
    }
    const teacherId =
      user.role === "admin" ? Number(body.teacherId ?? existing?.teacherId) : user.id;
    const groupId = Number(body.groupId ?? existing?.groupId);
    const minutes = Number(body.minutes);
    const workDate = body.workDate ?? "";
    const note = String(body.note ?? "").slice(0, 500);
    if (!isValidWorkDate(workDate)) return bad("Invalid date");
    if (!isValidDurationMinutes(minutes)) return bad("Invalid duration");
    if (isFutureWorkDate(workDate)) return bad("Future dates are not allowed");
    if (!Number.isSafeInteger(teacherId) || teacherId <= 0) return bad("Invalid teacher");
    const activeTeachers = await listActiveTeachers(school);
    if (!activeTeachers.some((t) => t.id === teacherId)) return bad("Invalid teacher");
    if (!(await canTeachGroup(school, { id: teacherId, role: "teacher" }, groupId))) {
      return bad("Teacher not assigned to group", 403);
    }
    const idempotencyKey = body.idempotencyKey ?? null;
    if (idempotencyKey !== null && !isValidIdempotencyKey(idempotencyKey)) return bad("Invalid idempotency key");

    if (editing && existing) {
      const recordId = existing.id;
      if (existing.status === "cancelled") return bad("Cancelled records cannot be edited", 409);
      if (user.role === "teacher") {
        if (existing.teacherId !== user.id) return bad("Forbidden", 403);
        if (existing.status !== "pending") return bad("Only pending hours can be edited. Request a correction instead.", 409);
      }
      // Payroll guard: never silently alter already-paid approved hours.
      if (existing.status === "approved" && (await isPayrollPaidForPeriod(school, existing.teacherId, existing.workDate ?? workDate))) {
        return bad("Payroll for this month is already paid. Hours cannot be changed directly; use a correction request and regularisation.", 409);
      }
      const duplicate = await findExactDuplicate(school, teacherId, groupId, workDate, minutes, recordId);
      if (duplicate && body.allowDuplicate !== true) {
        return bad("An identical session already exists for this teacher, group, date and duration.", 409, { duplicateOf: duplicate.id });
      }
      const nextStatus = user.role === "admin" ? (existing.status === "rejected" ? "pending" : existing.status) : "pending";
      const values = {
        teacherId,
        groupId,
        workDate,
        durationMinutes: minutes,
        status: nextStatus,
        reviewNote: note || existing.reviewNote,
        correctionPending: false,
        correctionRequestedBy: null,
        correctionRequestedAt: null,
        correctionReason: null,
      };
      const updated = await db.transaction(async (tx) => {
        const rows: (typeof teacherAttendance.$inferSelect)[] = await tx
          .update(teacherAttendance)
          .set(values)
          .where(and(eq(teacherAttendance.school, school), eq(teacherAttendance.id, recordId)))
          .returning();
        await writeAudit(
          {
            school,
            actorUserId: user.id,
            actorRole: user.role,
            action: "teacher_attendance.edit",
            entityType: "teacher_attendance",
            entityId: recordId,
            groupId,
            before: { teacherId: existing.teacherId, groupId: existing.groupId, workDate: existing.workDate, durationMinutes: existing.durationMinutes, status: existing.status },
            after: { teacherId, groupId, workDate, durationMinutes: minutes, status: nextStatus },
            reason: note || null,
          },
          tx,
        );
        return rows[0] ?? null;
      });
      return updated ? Response.json({ record: updated }) : bad("Record not found", 404);
    }

    // Declare: idempotent retry returns the existing row.
    if (idempotencyKey) {
      const [existing] = await db
        .select()
        .from(teacherAttendance)
        .where(and(eq(teacherAttendance.school, school), eq(teacherAttendance.teacherId, teacherId), eq(teacherAttendance.idempotencyKey, idempotencyKey)))
        .limit(1);
      if (existing) return Response.json({ record: existing, deduplicated: true });
    }
    const duplicate = await findExactDuplicate(school, teacherId, groupId, workDate, minutes);
    if (duplicate && body.allowDuplicate !== true) {
      return bad("An identical session already exists for this teacher, group, date and duration. Resubmit with allowDuplicate=true only if this is a genuinely separate identical session.", 409, { duplicateOf: duplicate.id });
    }
    const values = {
      school,
      teacherId,
      groupId,
      workDate,
      durationMinutes: minutes,
      status: user.role === "admin" ? "approved" : "pending",
      reviewedBy: user.role === "admin" ? user.id : null,
      reviewedAt: user.role === "admin" ? new Date() : null,
      reviewNote: note,
      idempotencyKey,
      declaredBy: user.id,
    };
    try {
      const record = await db.transaction(async (tx) => {
        const rows: (typeof teacherAttendance.$inferSelect)[] = await tx.insert(teacherAttendance).values(values).returning();
        await writeAudit(
          {
            school,
            actorUserId: user.id,
            actorRole: user.role,
            action: "teacher_attendance.declare",
            entityType: "teacher_attendance",
            entityId: rows[0].id,
            groupId,
            after: { teacherId, groupId, workDate, durationMinutes: minutes, status: values.status },
            reason: note || null,
            metadata: { idempotencyKey, onBehalf: teacherId !== user.id },
          },
          tx,
        );
        return rows[0] ?? null;
      });
      if (!record) return bad("Unable to record attendance", 500);
      return Response.json({ record }, { status: 201 });
    } catch (error) {
      // Concurrent retry with the same key: return the winner instead of 500.
      const cause = error as { code?: string; cause?: { code?: string } };
      if (idempotencyKey && (cause?.code === "23505" || cause?.cause?.code === "23505")) {
        const [existing] = await db
          .select()
          .from(teacherAttendance)
          .where(and(eq(teacherAttendance.school, school), eq(teacherAttendance.teacherId, teacherId), eq(teacherAttendance.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existing) return Response.json({ record: existing, deduplicated: true });
      }
      throw error;
    }
  }

  // ── Record-scoped actions ───────────────────────────────────────────────────
  const recordId = Number(body.recordId);
  if (!Number.isSafeInteger(recordId) || recordId <= 0) return bad("Invalid record");
  const [record] = await db
    .select()
    .from(teacherAttendance)
    .where(and(eq(teacherAttendance.id, recordId), eq(teacherAttendance.school, school)))
    .limit(1);
  if (!record) return bad("Record not found", 404);
  const note = String(body.note ?? body.reason ?? "").slice(0, 500);

  if (action === "approve" || action === "reject") {
    if (user.role !== "admin") return bad("Only management can review", 403);
    if ((!record.checkOut && !record.durationMinutes) || record.status !== "pending") {
      return bad("Only completed pending sessions can be reviewed", 409);
    }
    const nextStatus = action === "approve" ? "approved" : "rejected";
    const updated = await db.transaction(async (tx) => {
      const rows: (typeof teacherAttendance.$inferSelect)[] = await tx
        .update(teacherAttendance)
        .set({ status: nextStatus, reviewedBy: user.id, reviewedAt: new Date(), reviewNote: note })
        .where(and(eq(teacherAttendance.id, recordId), eq(teacherAttendance.status, "pending")))
        .returning();
      if (rows[0]) {
        await writeAudit(
          {
            school,
            actorUserId: user.id,
            actorRole: user.role,
            action: `teacher_attendance.${action}`,
            entityType: "teacher_attendance",
            entityId: recordId,
            groupId: record.groupId,
            before: { status: record.status },
            after: { status: nextStatus },
            reason: note || null,
          },
          tx,
        );
      }
      return rows[0] ?? null;
    });
    if (!updated) return bad("Already reviewed", 409);
    return Response.json({ record: updated });
  }

  if (action === "cancel") {
    if (user.role !== "admin") return bad("Only management can cancel", 403);
    if (!note) return bad("A cancellation reason is required");
    if (record.status === "cancelled" || record.status === "rejected") return bad("Record cannot be cancelled", 409);
    if (record.status === "approved" && record.workDate && (await isPayrollPaidForPeriod(school, record.teacherId, record.workDate))) {
      return bad("Payroll for this month is already paid. Cancellation requires regularisation, not a silent delete.", 409);
    }
    const updated = await db.transaction(async (tx) => {
      const rows: (typeof teacherAttendance.$inferSelect)[] = await tx
        .update(teacherAttendance)
        .set({ status: "cancelled", cancelledAt: new Date(), cancelledBy: user.id, cancelReason: note, correctionPending: false })
        .where(eq(teacherAttendance.id, recordId))
        .returning();
      await writeAudit(
        {
          school,
          actorUserId: user.id,
          actorRole: user.role,
          action: "teacher_attendance.cancel",
          entityType: "teacher_attendance",
          entityId: recordId,
          groupId: record.groupId,
          before: { status: record.status },
          after: { status: "cancelled" },
          reason: note,
        },
        tx,
      );
      return rows[0] ?? null;
    });
    if (!updated) return bad("Record not found", 404);
    return Response.json({ record: updated });
  }

  if (action === "request-correction") {
    if (user.role !== "teacher" || record.teacherId !== user.id) return bad("Forbidden", 403);
    if (record.status !== "approved") return bad("Only approved hours need a correction request. Edit pending hours directly.", 409);
    if (!note) return bad("A correction reason is required");
    if (record.correctionPending) return Response.json({ record, deduplicated: true });
    const updated = await db.transaction(async (tx) => {
      const rows: (typeof teacherAttendance.$inferSelect)[] = await tx
        .update(teacherAttendance)
        .set({ correctionPending: true, correctionRequestedBy: user.id, correctionRequestedAt: new Date(), correctionReason: note })
        .where(eq(teacherAttendance.id, recordId))
        .returning();
      await writeAudit(
        {
          school,
          actorUserId: user.id,
          actorRole: user.role,
          action: "teacher_attendance.request_correction",
          entityType: "teacher_attendance",
          entityId: recordId,
          groupId: record.groupId,
          before: { correctionPending: false },
          after: { correctionPending: true },
          reason: note,
        },
        tx,
      );
      return rows[0] ?? null;
    });
    if (!updated) return bad("Record not found", 404);
    return Response.json({ record: updated });
  }

  if (action === "resolve-correction") {
    // V5-3: the administrator adjusts the declared hours WITH a written reason.
    // Unlike `edit`, this is allowed on an approved row (that is the point of the
    // correction flow) but never on a month whose payroll is already paid, and it
    // always clears the correction flag inside the same transaction.
    if (user.role !== "admin") return bad("Only management can resolve correction requests", 403);
    const minutes = Number(body.minutes);
    if (!isValidDurationMinutes(minutes)) return bad("Invalid corrected duration");
    const note = String(body.note ?? "").trim().slice(0, 500);
    if (note.length < 3) return bad("A resolution reason is required");
    const recordId = Number(body.recordId);
    if (!Number.isSafeInteger(recordId) || recordId <= 0) return bad("Invalid record");
    const [record] = await db
      .select()
      .from(teacherAttendance)
      .where(and(eq(teacherAttendance.school, school), eq(teacherAttendance.id, recordId)))
      .limit(1);
    if (!record) return bad("Record not found", 404);
    if (record.status !== "approved") return bad("Only approved hours go through the correction flow", 409);
    if (!record.correctionPending) return bad("No pending correction request", 409);
    const workDate = record.workDate ?? new Date(record.checkIn).toISOString().slice(0, 10);
    if (await isPayrollPaidForPeriod(school, record.teacherId, workDate)) {
      return bad("Payroll for this month is already paid: use an explicit regularisation instead", 409);
    }
    const updated = await db.transaction(async (tx) => {
      const rows: (typeof teacherAttendance.$inferSelect)[] = await tx
        .update(teacherAttendance)
        .set({
          durationMinutes: minutes,
          correctionPending: false,
          reviewNote: note,
          reviewedBy: user.id,
          reviewedAt: new Date(),
        })
        .where(eq(teacherAttendance.id, recordId))
        .returning();
      await writeAudit(
        {
          school,
          actorUserId: user.id,
          actorRole: user.role,
          action: "teacher_attendance.resolve_correction",
          entityType: "teacher_attendance",
          entityId: recordId,
          groupId: record.groupId,
          before: { durationMinutes: record.durationMinutes, correctionPending: true },
          after: { durationMinutes: minutes, correctionPending: false },
          reason: note,
          metadata: { requestedReason: record.correctionReason ?? null },
        },
        tx,
      );
      return rows[0] ?? null;
    });
    if (!updated) return bad("Record not found", 404);
    return Response.json({ record: updated });
  }

  if (action === "reject-correction") {
    if (user.role !== "admin") return bad("Only management can resolve correction requests", 403);
    if (!record.correctionPending) return bad("No pending correction request", 409);
    const updated = await db.transaction(async (tx) => {
      const rows: (typeof teacherAttendance.$inferSelect)[] = await tx
        .update(teacherAttendance)
        .set({ correctionPending: false, reviewNote: note || record.reviewNote })
        .where(eq(teacherAttendance.id, recordId))
        .returning();
      await writeAudit(
        {
          school,
          actorUserId: user.id,
          actorRole: user.role,
          action: "teacher_attendance.reject_correction",
          entityType: "teacher_attendance",
          entityId: recordId,
          groupId: record.groupId,
          before: { correctionPending: true },
          after: { correctionPending: false },
          reason: note || null,
        },
        tx,
      );
      return rows[0] ?? null;
    });
    if (!updated) return bad("Record not found", 404);
    return Response.json({ record: updated });
  }

  return bad("Invalid action");
}

function failure(error: unknown) {
  console.error("Teacher attendance", error);
  const cause = error as { code?: string; cause?: { code?: string } };
  if (cause?.code === "23505" || cause?.cause?.code === "23505") return bad("Duplicate attendance declaration", 409);
  return bad("Unable to process attendance", 500);
}

export async function GET(request: Request) {
  try {
    return await get(request);
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    return await post(request);
  } catch (error) {
    return failure(error);
  }
}
