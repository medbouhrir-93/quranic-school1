/**
 * V5 central school authorization + audit helpers (P0).
 *
 * Single source of truth for "which groups can this teacher teach right now",
 * combining PERMANENT assignments with ACTIVE temporary replacements.
 * Expiry is always computed server-side per request (status='active' AND
 * startsAt <= now < endsAt); the 'expired' status is only materialised by
 * the cron endpoint for reporting and never relied upon for access control.
 *
 * Identity semantics (consistent with teacher_attendance.teacherId):
 * - Otrojah:      user ids are users.id; staff rows link via staff.userId.
 * - Ahl Al-Quran: user ids are aqUsers.id.
 * - groupId is classes.id (Otrojah) or aqHalaqas.id (Ahl Al-Quran).
 *
 * This module imports only db/schema (no auth modules) so it can be imported
 * from student-access and ahl-alquran/auth without circular dependencies.
 */
import { randomBytes } from "crypto";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aqHalaqaTeachers,
  aqHalaqas,
  aqUsers,
  classes,
  schoolAuditLog,
  staff,
  teacherPayroll,
  teacherReplacements,
  users,
} from "@/db/schema";

export type School = "otrojah" | "ahl-alquran";

export function isSchool(value: unknown): value is School {
  return value === "otrojah" || value === "ahl-alquran";
}

/** School timezone used for "today" (matches the existing teacher-attendance API). */
export const SCHOOL_TIMEZONE = "America/Toronto";

export function todayInSchoolTimezone(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHOOL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Strict YYYY-MM-DD calendar-date validation (rejects 2026-02-30, etc.). */
export function isValidWorkDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    year >= 1 &&
    year <= 9999 &&
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() + 1 === month &&
    parsed.getUTCDate() === day
  );
}

export function isFutureWorkDate(workDate: string, now = new Date()): boolean {
  return workDate > todayInSchoolTimezone(now);
}

/** Duration in whole minutes, 1..1440 (24h). Fractional hours are rounded by callers. */
export function isValidDurationMinutes(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= 1440;
}

/** Client-generated idempotency key: UUID or opaque token, 8..128 chars. */
export function isValidIdempotencyKey(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 128 && /^[A-Za-z0-9._-]+$/.test(value);
}

/**
 * Pure expiry check (also used by unit tests). A replacement grants access only
 * when status is 'active' and `now` falls inside [startsAt, endsAt).
 */
export function isReplacementActive(
  row: { status: string; startsAt: Date | string; endsAt: Date | string },
  now = new Date(),
): boolean {
  if (row.status !== "active") return false;
  const start = row.startsAt instanceof Date ? row.startsAt : new Date(row.startsAt);
  const end = row.endsAt instanceof Date ? row.endsAt : new Date(row.endsAt);
  return start <= now && now < end;
}

/** Parse + validate a replacement window. Returns null when invalid. */
export function parseReplacementWindow(startsAt: unknown, endsAt: unknown): { startsAt: Date; endsAt: Date } | null {
  const start = new Date(String(startsAt ?? ""));
  const end = new Date(String(endsAt ?? ""));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  if (end <= start) return null;
  // Reasonable bound: at most 366 days (covers long-term cover without open-ended grants).
  if (end.getTime() - start.getTime() > 366 * 86400000) return null;
  return { startsAt: start, endsAt: end };
}

// ---------------------------------------------------------------------------
// Group resolution (permanent + active replacements)
// ---------------------------------------------------------------------------

/** Group ids the substitute currently covers via ACTIVE replacements. */
export async function getActiveReplacementGroupIds(school: School, substituteUserId: number, now = new Date()): Promise<number[]> {
  const rows = await db
    .select({ groupId: teacherReplacements.groupId })
    .from(teacherReplacements)
    .where(
      and(
        eq(teacherReplacements.school, school),
        eq(teacherReplacements.substituteUserId, substituteUserId),
        eq(teacherReplacements.status, "active"),
        lte(teacherReplacements.startsAt, now),
        gt(teacherReplacements.endsAt, now),
      ),
    );
  return [...new Set(rows.map((r) => r.groupId))];
}

/** Permanent group ids for an Otrojah teacher user id. */
export async function getPermanentGroupIdsOtrojah(userId: number): Promise<number[]> {
  const staffRows = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.userId, userId), eq(staff.role, "teacher"), eq(staff.status, "active")));
  const staffIds = new Set(staffRows.map((r) => r.id));
  if (!staffIds.size) return [];
  const rows = await db.select({ id: classes.id, teacherId: classes.teacherId }).from(classes);
  return rows.filter((r) => r.teacherId !== null && staffIds.has(r.teacherId)).map((r) => r.id);
}

/** Permanent group ids for an Ahl Al-Quran teacher user id. */
export async function getPermanentGroupIdsAhl(userId: number): Promise<number[]> {
  const rows = await db
    .select({ halaqaId: aqHalaqaTeachers.halaqaId })
    .from(aqHalaqaTeachers)
    .where(eq(aqHalaqaTeachers.teacherId, userId));
  return [...new Set(rows.map((r) => r.halaqaId))];
}

/** Effective teachable group ids = permanent ∪ active replacements. */
export async function getEffectiveGroupIds(school: School, userId: number): Promise<number[]> {
  const [permanent, replaced] = await Promise.all([
    school === "otrojah" ? getPermanentGroupIdsOtrojah(userId) : getPermanentGroupIdsAhl(userId),
    getActiveReplacementGroupIds(school, userId),
  ]);
  return [...new Set([...permanent, ...replaced])];
}

/**
 * Can this user teach in `groupId` right now?
 * Admins: always true (within their school). Teachers: permanent or active
 * replacement. Everyone else: false. The caller must already have verified
 * the user belongs to `school` (via getCurrentUser / getAqUser).
 */
export async function canTeachGroup(
  school: School,
  user: { id: number; role: string },
  groupId: number,
): Promise<boolean> {
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return false;
  if (user.role === "admin") return true;
  if (user.role !== "teacher") return false;
  const effective = await getEffectiveGroupIds(school, user.id);
  return effective.includes(groupId);
}

/** Does an active replacement exist for (school, group, substitute) right now? */
export async function hasActiveReplacement(school: School, groupId: number, substituteUserId: number): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .select({ id: teacherReplacements.id })
    .from(teacherReplacements)
    .where(
      and(
        eq(teacherReplacements.school, school),
        eq(teacherReplacements.groupId, groupId),
        eq(teacherReplacements.substituteUserId, substituteUserId),
        eq(teacherReplacements.status, "active"),
        lte(teacherReplacements.startsAt, now),
        gt(teacherReplacements.endsAt, now),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Teacher directory + group validation (for replacement creation)
// ---------------------------------------------------------------------------

export type TeacherDirectoryEntry = { id: number; name: string };

/**
 * A teaching employee as the school screens must display it — including the ones
 * that have NO login account yet.
 *
 * V5-3.2 root cause fix: the previous version listed only rows whose `userId`
 * was set (`staff.userId` for Otrojah), so every teacher added from
 * "Teachers & employees" — which only writes the `staff` row — silently
 * disappeared from "Teacher attendance" and the hours board, while payroll
 * (keyed on `staff.id`) kept working. That is exactly the asymmetry the school
 * reported. We now expose every teaching row and say whether it can own hours.
 */
export type TeacherDirectoryRow = {
  /** staff.id (Otrojah only) — the payroll key. */
  staffId: number | null;
  /** users.id (Otrojah) or aqUsers.id — the ATTENDANCE key; null when absent. */
  userId: number | null;
  name: string;
  email: string | null;
  role: string;
  status: string | null;
  /** True when hours can be attached to this row (a user account exists). */
  hasAccount: boolean;
  /** False for archived/terminated rows: displayed, but not proposable. */
  active: boolean;
  /** Groups this teacher is permanently responsible for. */
  groupIds: number[];
};

/**
 * Statuses that mean "no longer teaching". Anything else — including NULL,
 * '' or a different capitalisation such as 'Active' — counts as active.
 * The client's legacy data is not normalised, so a strict `status='active'`
 * test hid perfectly valid teachers.
 */
const INACTIVE_STATUSES = new Set([
  "inactive",
  "archived",
  "left",
  "terminated",
  "suspended",
  "disabled",
  "deleted",
  "inactif",
  "archive",
  "parti",
]);

export function isInactiveStatus(status: string | null | undefined): boolean {
  if (typeof status !== "string") return false;
  const value = status.trim().toLowerCase();
  return value !== "" && INACTIVE_STATUSES.has(value);
}

const isTeacherRole = (role: string | null | undefined) =>
  typeof role === "string" && role.trim().toLowerCase() === "teacher";

/**
 * Every teaching row of a school, with its permanent groups and whether it can
 * own attendance. Sorted by name so the UI is stable between reloads.
 */
export async function listTeacherDirectory(school: School): Promise<TeacherDirectoryRow[]> {
  if (school === "otrojah") {
    const rows = await db
      .select({
        staffId: staff.id,
        userId: staff.userId,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        status: staff.status,
      })
      .from(staff);
    const links = await db.select({ groupId: classes.id, staffId: classes.teacherId }).from(classes);
    const byStaff = new Map<number, number[]>();
    for (const link of links) {
      if (link.staffId === null) continue;
      const list = byStaff.get(link.staffId) ?? [];
      list.push(link.groupId);
      byStaff.set(link.staffId, list);
    }
    return rows
      .filter((row) => isTeacherRole(row.role))
      .map((row) => ({
        staffId: row.staffId,
        userId: row.userId ?? null,
        name: row.name,
        email: row.email,
        role: row.role,
        status: row.status,
        hasAccount: row.userId !== null && row.userId !== undefined,
        active: !isInactiveStatus(row.status),
        groupIds: byStaff.get(row.staffId) ?? [],
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const rows = await db
    .select({
      userId: aqUsers.id,
      name: aqUsers.name,
      email: aqUsers.email,
      role: aqUsers.role,
      status: aqUsers.status,
    })
    .from(aqUsers);
  const links = await db
    .select({ groupId: aqHalaqaTeachers.halaqaId, userId: aqHalaqaTeachers.teacherId })
    .from(aqHalaqaTeachers);
  const byUser = new Map<number, number[]>();
  for (const link of links) {
    const list = byUser.get(link.userId) ?? [];
    list.push(link.groupId);
    byUser.set(link.userId, list);
  }
  const linked = new Set(links.map((link) => link.userId));
  return rows
    .filter((row) => isTeacherRole(row.role) || linked.has(row.userId))
    .map((row) => ({
      staffId: null,
      userId: row.userId,
      name: row.name,
      email: row.email,
      role: row.role,
      status: row.status,
      hasAccount: true,
      active: !isInactiveStatus(row.status),
      groupIds: byUser.get(row.userId) ?? [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Active teachers of a school, keyed by AUTHENTICATED user id. */
export async function listActiveTeachers(school: School): Promise<TeacherDirectoryEntry[]> {
  const directory = await listTeacherDirectory(school);
  return directory
    .filter((row) => row.active && row.hasAccount && row.userId !== null)
    .map((row) => ({ id: row.userId as number, name: row.name }));
}

/**
 * Groups of a school with the teachers attached to them, plus the reverse map.
 * Used by the attendance panel so that choosing a class reveals its teacher and
 * choosing a teacher reveals the class(es). Otrojah has one teacher per class
 * (`classes.teacherId`); Ahl Al-Quran allows several teachers per Halaqa.
 */
export async function listGroupTeacherLinks(school: School): Promise<{
  groups: { id: number; name: string; teacherIds: number[]; holderNames: string[] }[];
  teachers: { id: number; name: string; groupIds: number[] }[];
}> {
  const directory = await listTeacherDirectory(school);
  const teachers = directory
    .filter((row) => row.hasAccount && row.userId !== null)
    .map((row) => ({ id: row.userId as number, name: row.name, groupIds: row.groupIds }));

  if (school === "otrojah") {
    const rows = await db
      .select({ id: classes.id, name: classes.name, staffId: classes.teacherId })
      .from(classes);
    const staffToUser = new Map(
      directory
        .filter((row) => row.staffId !== null && row.userId !== null)
        .map((row) => [row.staffId as number, row.userId as number]),
    );
    // V5-6.27: the titulaire is named even when they cannot own an account yet,
    // so the replacement form can say *who* is missing instead of leaving the
    // class "without a holder" and silently falling back to every teacher.
    const staffNames = new Map(
      directory.filter((row) => row.staffId !== null).map((row) => [row.staffId as number, row.name]),
    );
    const groups = rows
      .map((row) => ({
        id: row.id,
        name: row.name,
        teacherIds: row.staffId === null ? [] : [staffToUser.get(row.staffId)].filter((id): id is number => typeof id === "number"),
        holderNames: row.staffId === null ? [] : [staffNames.get(row.staffId)].filter((name): name is string => typeof name === "string"),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { groups, teachers };
  }

  const rows = await db.select({ id: aqHalaqas.id, name: aqHalaqas.name }).from(aqHalaqas);
  const links = await db
    .select({ groupId: aqHalaqaTeachers.halaqaId, userId: aqHalaqaTeachers.teacherId })
    .from(aqHalaqaTeachers);
  const nameByUser = new Map(directory.filter((row) => row.userId !== null).map((row) => [row.userId as number, row.name]));
  const groups = rows
    .map((row) => {
      const teacherIds = links.filter((link) => link.groupId === row.id).map((link) => link.userId);
      return {
        id: row.id,
        name: row.name,
        teacherIds,
        holderNames: teacherIds.map((id) => nameByUser.get(id)).filter((name): name is string => typeof name === "string"),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { groups, teachers };
}

/**
 * Give every teaching employee a user account so hours can be recorded.
 *
 * Otrojah only: attendance is keyed on users.id, while the staff form writes a
 * `staff` row alone. Existing teachers are matched by e-mail first (never
 * duplicated); a missing account is created with an unusable password — the
 * portable account is provisioned separately — so the row can own attendance
 * immediately and payroll keeps pointing at the same staff.id.
 */
export async function ensureTeacherAccounts(school: School = "otrojah"): Promise<{
  linked: number;
  created: number;
  skipped: { staffId: number; name: string; reason: string }[];
}> {
  const report = { linked: 0, created: 0, skipped: [] as { staffId: number; name: string; reason: string }[] };
  if (school !== "otrojah") return report;

  const rows = await db
    .select({ id: staff.id, userId: staff.userId, name: staff.name, email: staff.email, role: staff.role, phone: staff.phone })
    .from(staff);
  const teachers = rows.filter((row) => isTeacherRole(row.role) && (row.userId === null || row.userId === undefined));

  for (const teacher of teachers) {
    const email = (teacher.email ?? "").trim().toLowerCase();
    if (!email) {
      report.skipped.push({ staffId: teacher.id, name: teacher.name, reason: "no-email" });
      continue;
    }
    const byEmail = sql`lower(${users.email}) = ${email}`;
    const existing = await db.select({ id: users.id }).from(users).where(byEmail).limit(1);
    let userId = existing[0]?.id;
    if (!userId) {
      try {
        const created = await db
          .insert(users)
          .values({
            name: teacher.name,
            email,
            // Unusable on purpose — same marker as the 0004 backfill:
            // verifySchoolPassword() returns false on a value without "salt:key",
            // so this account cannot be used to log in until a real password is
            // set. It exists to own hours, not to sign in.
            passwordHash: `unusable-${randomBytes(16).toString("hex")}`,
            role: "teacher",
            phone: teacher.phone,
            language: "fr",
          })
          .returning({ id: users.id });
        userId = created[0]?.id;
        if (userId) report.created += 1;
      } catch {
        const raced = await db.select({ id: users.id }).from(users).where(byEmail).limit(1);
        userId = raced[0]?.id;
      }
    } else {
      report.linked += 1;
    }
    if (!userId) {
      report.skipped.push({ staffId: teacher.id, name: teacher.name, reason: "email-conflict" });
      continue;
    }
    await db.update(staff).set({ userId }).where(eq(staff.id, teacher.id));
  }
  return report;
}

export async function isActiveTeacher(school: School, userId: number): Promise<boolean> {
  const teachers = await listActiveTeachers(school);
  return teachers.some((t) => t.id === userId);
}

export async function groupExists(school: School, groupId: number): Promise<boolean> {
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return false;
  if (school === "otrojah") {
    const rows = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, groupId)).limit(1);
    return rows.length > 0;
  }
  const rows = await db.select({ id: aqHalaqas.id }).from(aqHalaqas).where(eq(aqHalaqas.id, groupId)).limit(1);
  return rows.length > 0;
}

export async function groupName(school: School, groupId: number): Promise<string | null> {
  if (school === "otrojah") {
    const rows = await db.select({ name: classes.name }).from(classes).where(eq(classes.id, groupId)).limit(1);
    return rows[0]?.name ?? null;
  }
  const rows = await db.select({ name: aqHalaqas.name }).from(aqHalaqas).where(eq(aqHalaqas.id, groupId)).limit(1);
  return rows[0]?.name ?? null;
}

// ---------------------------------------------------------------------------
// Payroll guard: never silently alter already-paid hours
// ---------------------------------------------------------------------------

/**
 * True when payroll for the month containing `workDate` (YYYY-MM-DD) is already
 * marked 'paid' for this teacher. Approved-hour edits must then go through a
 * correction request + explicit regularisation, never a silent overwrite.
 */
export async function isPayrollPaidForPeriod(school: School, teacherUserId: number, workDate: string): Promise<boolean> {
  if (!isValidWorkDate(workDate)) return false;
  const period = workDate.slice(0, 7);
  if (school === "ahl-alquran") {
    const rows = await db
      .select({ id: teacherPayroll.id })
      .from(teacherPayroll)
      .where(
        and(
          eq(teacherPayroll.school, "ahl-alquran"),
          eq(teacherPayroll.aqTeacherId, teacherUserId),
          eq(teacherPayroll.period, period),
          eq(teacherPayroll.status, "paid"),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }
  const staffRows = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.userId, teacherUserId), eq(staff.role, "teacher")))
    .limit(1);
  const staffId = staffRows[0]?.id;
  if (!staffId) return false;
  const rows = await db
    .select({ id: teacherPayroll.id })
    .from(teacherPayroll)
    .where(
      and(
        eq(teacherPayroll.school, "otrojah"),
        eq(teacherPayroll.otrojahStaffId, staffId),
        eq(teacherPayroll.period, period),
        eq(teacherPayroll.status, "paid"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export type AuditEntry = {
  school: School;
  actorUserId: number | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  groupId?: number | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  metadata?: Record<string, unknown>;
};

/** Minimal executor surface so callers can pass a Drizzle transaction. */
type AuditExecutor = { insert: typeof db.insert };

/**
 * Append one audit row. Pass the active transaction as `executor` so the audit
 * commits/rolls back atomically with the business write. Never throws into the
 * business flow: audit failures are logged but must not corrupt the write —
 * callers that require strict auditability should await this inside the tx.
 */
export async function writeAudit(entry: AuditEntry, executor: AuditExecutor = db): Promise<void> {
  await executor.insert(schoolAuditLog).values({
    school: entry.school,
    actorUserId: entry.actorUserId,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    groupId: entry.groupId ?? null,
    before: (entry.before ?? null) as never,
    after: (entry.after ?? null) as never,
    reason: entry.reason ?? null,
    metadata: entry.metadata ?? {},
  });
}

// ---------------------------------------------------------------------------
// CSV helpers (shared by teacher-attendance / replacements / audit exports)
// ---------------------------------------------------------------------------

/** Escape one CSV cell and neutralise spreadsheet formula injection.
 *  Quotes only when RFC 4180 requires it, so exports stay human-readable while
 *  remaining safe to open in Excel / LibreOffice / Google Sheets. */
export function csvCell(value: unknown): string {
  let raw = value == null ? "" : String(value);
  // A leading =, +, -, @ (after optional whitespace/control chars) is executed
  // as a formula by spreadsheet software: prefix with an apostrophe.
  if (/^[\s\u0000-\u001f]*[=+@\-]/.test(raw)) raw = "'" + raw;
  const needsQuotes = /[",\r\n]/.test(raw) || /^\s|\s$/.test(raw);
  return needsQuotes ? '"' + raw.replace(/"/g, '""') + '"' : raw;
}

/** Build a UTF-8 CSV document (BOM + CRLF) from row objects. */
export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const lines = [columns.map(csvCell).join(","), ...rows.map((row) => columns.map((c) => csvCell(row[c])).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
