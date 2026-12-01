import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { achievements, classes, dailyGoals, learningPlans, memorizations, notifications, staff, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { cleanResourceFields, resources } from "@/lib/resources";
import { localDate } from "@/lib/planner";
import { canAccessStudent } from "@/lib/student-access";
import { getEffectiveGroupIds } from "@/lib/school-access";
import { recordChangeAudit } from "@/lib/audit-diff";
import { normalizeMeetingUrl } from "@/lib/class-link";
import type { User } from "@/lib/types";

type Context = { params: Promise<{ resource: string }> };

/** Read permissions are deliberately independent from the generic resource write flags. */
async function readableRows(resource: string, user: User): Promise<unknown[] | null> {
  const config = resources[resource];
  if (!config) return null;
  if (user.role === "admin") return db.select().from(config.table).orderBy(desc(config.table.id));

  // These are school-wide informational resources, not individual records.
  if (["announcements", "events", "challenges"].includes(resource)) {
    return db.select().from(config.table).orderBy(desc(config.table.id));
  }

  const ownStudents = await db.select({ id: students.id, userId: students.userId, parentId: students.parentId, teacherId: students.teacherId, classId: students.classId }).from(students);
  const staffRows = user.role === "teacher"
    ? await db.select({ id: staff.id }).from(staff).where(and(eq(staff.userId, user.id), eq(staff.role, "teacher"), eq(staff.status, "active")))
    : [];
  const teacherIds = new Set(staffRows.map((row) => row.id));
  // V5: effective classes = permanent ∪ active temporary replacements.
  const classIds = new Set<number>(
    user.role === "teacher" ? await getEffectiveGroupIds("otrojah", user.id) : [],
  );

  const allowedStudentIds = new Set(ownStudents.filter((row) => {
    if (user.role === "teacher") return (row.teacherId !== null && teacherIds.has(row.teacherId)) || (row.classId !== null && classIds.has(row.classId));
    if (user.role === "parent") return row.parentId === user.id;
    if (user.role === "student") return row.userId === user.id;
    return false;
  }).map((row) => row.id));

  if (resource === "staff" || resource === "expenses") return [];
  if (resource === "classes") {
    // V5-6.42 — l'élève et son parent lisent la classe où ils vont : c'est de là
    // que part le lien de la réunion. Aucun autre rôle ne la voit.
    if (user.role === "teacher") {
      return (await db.select().from(classes)).filter((row) => classIds.has(row.id));
    }
    const classIdsOfMine = new Set<number>();
    for (const row of ownStudents) {
      if (row.classId === null) continue;
      const mine = user.role === "student" ? row.userId === user.id : user.role === "parent" ? row.parentId === user.id : false;
      if (mine) classIdsOfMine.add(row.classId);
    }
    if (!classIdsOfMine.size) return [];
    return (await db.select().from(classes)).filter((row) => classIdsOfMine.has(row.id));
  }
  if (resource === "students") {
    return (await db.select().from(students)).filter((row) => allowedStudentIds.has(row.id));
  }
  if (resource === "notifications") {
    const rows = await db.select().from(notifications);
    return rows.filter((row) => row.userId === user.id || (row.userId === null && row.studentId !== null && allowedStudentIds.has(row.studentId)));
  }
  if (resource === "payments" && user.role !== "parent" && user.role !== "student") return [];
  const studentScoped = ["memorizations", "revisions", "assignments", "evaluations", "attendance", "recordings", "payments", "achievements", "challengeEntries"];
  if (!studentScoped.includes(resource)) return [];
  const rows = await db.select().from(config.table).orderBy(desc(config.table.id));
  return rows.filter((item) => {
    const row = item as { studentId?: number | null; classId?: number | null };
    if (resource === "assignments" || resource === "challengeEntries") {
      if (row.studentId != null) return allowedStudentIds.has(row.studentId);
      return user.role === "teacher" && row.classId != null && classIds.has(row.classId);
    }
    return row.studentId != null && allowedStudentIds.has(row.studentId);
  });
}

export async function GET(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { resource } = await context.params;
  if (!resources[resource]) return Response.json({ error: "Unknown resource" }, { status: 404 });
  const rows = await readableRows(resource, user);
  return Response.json({ rows: rows ?? [] });
}

/**
 * V5-2: resources whose changes are written to the audit history.
 * Only administrative, school-level data is audited here; per-student didactic
 * records (memorizations, evaluations, ...) are high-volume and stay out of the
 * audit table by design.
 */
const AUDITED_RESOURCES: Record<string, { entityType: string; groupColumn?: "classId" }> = {
  students: { entityType: "student", groupColumn: "classId" },
  classes: { entityType: "class_group" },
  staff: { entityType: "staff" },
  payments: { entityType: "payment" },
  expenses: { entityType: "expense" },
};

/** Group (class) an audited row belongs to, when it has one. */
function auditGroupId(resource: string, row: Record<string, unknown> | null | undefined): number | null {
  const config = AUDITED_RESOURCES[resource];
  if (!config || !row) return null;
  const raw = config.entityType === "class_group" ? row.id : config.groupColumn ? row[config.groupColumn] : null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Never let an audit failure change the HTTP result of a successful write. */
async function auditResource(
  resource: string,
  action: "create" | "update" | "delete",
  user: User,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
) {
  const config = AUDITED_RESOURCES[resource];
  if (!config) return;
  const id = Number((after ?? before)?.id);
  await recordChangeAudit({
    school: "otrojah",
    actorUserId: user.id,
    actorRole: user.role,
    action: `${config.entityType}.${action}`,
    entityType: config.entityType,
    entityId: Number.isSafeInteger(id) && id > 0 ? id : null,
    groupId: auditGroupId(resource, after ?? before),
    before,
    after,
  });
}

/** Teacher writes must stay within the assigned students, classes and staff identity. */
const teacherWritable = new Set(["memorizations", "revisions", "assignments", "evaluations", "attendance", "recordings", "challengeEntries", "notifications"]);

async function teacherWriteAllowed(user: User, resource: string, values: Record<string, unknown>, existing?: Record<string, unknown>): Promise<boolean> {
  if (user.role !== "teacher") return false;
  // V5-6.42 — un enseignant organise sa séance : il ajoute, corrige ou efface
  // **le lien de la réunion** de la classe qu'il tient. Rien d'autre : ni le
  // nom, ni le niveau, ni l'enseignant, ni la suppression (réservée à la
  // direction). La liste des champs autorisés est celle de `class-link`.
  if (resource === "classes") {
    const { TEACHER_CLASS_FIELDS } = await import("@/lib/class-link");
    const allowed = new Set<string>(TEACHER_CLASS_FIELDS);
    if (!Object.keys(values).every((key) => allowed.has(key))) return false;
    const classId = Number(values.id ?? existing?.id);
    if (!Number.isSafeInteger(classId) || classId <= 0) return false;
    const { canTeachGroup } = await import("@/lib/school-access");
    return canTeachGroup("otrojah", user, classId);
  }
  if (!teacherWritable.has(resource)) return false;
  // V5.1 — une notification visée par compte (userId, sans élève) appartient à
  // son destinataire : un enseignant peut marquer les siennes comme lues sans
  // recevoir de 403 sur un bouton visible à l'écran.
  if (resource === "notifications") {
    const studentId = Number(values.studentId ?? existing?.studentId);
    const hasStudent = Number.isSafeInteger(studentId) && studentId > 0;
    if (!hasStudent) return Number(values.userId ?? existing?.userId) === user.id;
    return canAccessStudent(user, studentId);
  }
  const studentId = Number(values.studentId ?? existing?.studentId);
  if (!Number.isSafeInteger(studentId) || studentId <= 0 || !(await canAccessStudent(user, studentId))) return false;
  const [student] = await db.select({ classId: students.classId }).from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) return false;
  const teacherRows = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.userId, user.id), eq(staff.role, "teacher"), eq(staff.status, "active")));
  const teacherIds = new Set(teacherRows.map((row) => row.id));
  if ("teacherId" in values && !teacherIds.has(Number(values.teacherId))) return false;
  const classId = values.classId !== undefined ? Number(values.classId) : (existing?.classId == null ? null : Number(existing.classId));
  if (classId !== null) {
    if (!Number.isSafeInteger(classId) || classId <= 0 || student.classId !== classId) return false;
    const [assigned] = await db.select({ id: classes.id }).from(classes).where(eq(classes.id, classId)).limit(1);
    if (!assigned) return false;
    // V5: permanent ownership OR active temporary replacement for this class.
    const { canTeachGroup } = await import("@/lib/school-access");
    if (!(await canTeachGroup("otrojah", user, classId))) return false;
  }
  if (resource === "revisions") {
    const memorizationId = values.memorizationId !== undefined ? values.memorizationId : existing?.memorizationId;
    if (memorizationId != null) {
      const [memorization] = await db.select({ studentId: memorizations.studentId }).from(memorizations).where(eq(memorizations.id, Number(memorizationId))).limit(1);
      if (!memorization || memorization.studentId !== studentId) return false;
    }
  }
  return true;
}

/**
 * Link every teaching employee to a user account (idempotent). Never fails the
 * caller: the staff row is already saved, and the same repair can be replayed
 * from the attendance panel.
 */
/**
 * V5-6.42 — le lien de la réunion est validé là où il est écrit.
 *
 * Un champ libre finirait par contenir `javascript:` ou un lien coupé en deux ;
 * ce lien est ouvert par des enfants. On refuse donc à l'écriture plutôt que de
 * laisser la validation au seul navigateur, et on **normalise** ce qui passe.
 */
function cleanClassLink(resource: string, values: Record<string, unknown>): string | null {
  if (resource !== "classes" || !("meetingUrl" in values)) return null;
  const normalized = normalizeMeetingUrl(values.meetingUrl);
  if (normalized === undefined) return "Enter a valid meeting link (https://...).";
  values.meetingUrl = normalized;
  if ("whiteboardUrl" in values) {
    const board = normalizeMeetingUrl(values.whiteboardUrl);
    if (board === undefined) return "Enter a valid whiteboard link (https://...).";
    values.whiteboardUrl = board;
  }
  return null;
}

async function linkTeacherAccounts() {
  try {
    const { ensureTeacherAccounts } = await import("@/lib/school-access");
    await ensureTeacherAccounts("otrojah");
  } catch (error) {
    console.error("Teacher account link failed", error);
  }
}

export async function POST(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { resource } = await context.params;
  const config = resources[resource];
  if (!config) return Response.json({ error: "Unknown resource" }, { status: 404 });
  if (user.role !== "admin" && !(user.role === "teacher" && config.teacherWrite)) {
    return Response.json({ error: "Your role cannot create this resource." }, { status: 403 });
  }
  const values = cleanResourceFields(resource, await request.json());
  if (!values || !Object.keys(values).length) return Response.json({ error: "No valid fields supplied." }, { status: 400 });
  const linkError = cleanClassLink(resource, values);
  if (linkError) return Response.json({ error: linkError }, { status: 400 });
  if (user.role === "teacher" && !(await teacherWriteAllowed(user, resource, values))) return Response.json({ error: "Forbidden student or class." }, { status: 403 });
  if (resource === "students" && !values.admissionNo) values.admissionNo = `NQS-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
  if (resource === "students" && !values.joinedAt) values.joinedAt = localDate();
  if (resource === "payments" && !values.receiptNo) values.receiptNo = `NQS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  if (resource === "payments" && values.status === "paid" && !values.paidAt) values.paidAt = localDate();
  if (resource === "payments" && "sessionStart" in values && !values.sessionStart) values.sessionStart = null;
  if (resource === "announcements" && !values.authorId) values.authorId = user.id;
  try {
    const rows = await db.insert(config.table).values(values).returning();
    let plan = null;
    let goal = null;
    if (resource === "students") {
      const student = rows[0] as { id: number; level?: string };
      const dailyNewAyahs = student.level === "Advanced" ? 8 : student.level === "Intermediate" ? 5 : 3;
      plan = (await db.insert(learningPlans).values({ studentId: student.id, dailyNewAyahs, dailyRevisionAyahs: dailyNewAyahs * 3 }).returning())[0];
      goal = (await db.insert(dailyGoals).values({ studentId: student.id, date: localDate(), memorizationTarget: dailyNewAyahs, revisionTarget: dailyNewAyahs * 3 }).returning())[0];
    }
    await auditResource(resource, "create", user, null, rows[0] as Record<string, unknown>);
    // V5-3.2: a teacher added here must be able to own hours immediately.
    // Attendance is keyed on users.id, so we link (or create) the account now
    // instead of letting the row disappear from "Teacher attendance".
    if (resource === "staff") await linkTeacherAccounts();
    return Response.json({ row: rows[0], plan, goal }, { status: 201 });
  } catch (error) {
    console.error(`Create ${resource} failed`, error);
    return Response.json({ error: "Could not save this record. Check unique and required fields." }, { status: 400 });
  }
}

export async function PATCH(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { resource } = await context.params;
  const config = resources[resource];
  if (!config) return Response.json({ error: "Unknown resource" }, { status: 404 });
  if (user.role !== "admin" && !(user.role === "teacher" && config.teacherWrite)) {
    return Response.json({ error: "Your role cannot edit this resource." }, { status: 403 });
  }
  const body = await request.json() as Record<string, unknown>;
  const id = Number(body.id);
  if (!id) return Response.json({ error: "A valid id is required." }, { status: 400 });
  const values = cleanResourceFields(resource, body);
  if (!values) return Response.json({ error: "No valid fields supplied." }, { status: 400 });
  const linkError = cleanClassLink(resource, values);
  if (linkError) return Response.json({ error: linkError }, { status: 400 });
  if (user.role === "teacher") {
    const [existing] = await db.select().from(config.table).where(eq(config.table.id, id)).limit(1);
    if (!existing) return Response.json({ error: "Record not found." }, { status: 404 });
    // Deux questions distinctes : « cette fiche est-elle la sienne ? » (aucun
    // champ à juger, d'où `{}`) puis « a-t-il le droit d'écrire CES champs-là ? ».
    // Les confondre refusait un enseignant dès qu'il envoyait autre chose que le
    // lien — y compris la fiche entière qu'on venait de lui lire.
    if (!(await teacherWriteAllowed(user, resource, {}, existing as Record<string, unknown>)) || !(await teacherWriteAllowed(user, resource, values, existing as Record<string, unknown>))) return Response.json({ error: "Forbidden student or class." }, { status: 403 });
  }
  if (resource === "payments" && values.status === "paid" && !values.paidAt) values.paidAt = localDate();
  if (resource === "payments" && "sessionStart" in values && !values.sessionStart) values.sessionStart = null;
  const audited = Boolean(AUDITED_RESOURCES[resource]);
  const beforeRow = audited
    ? ((await db.select().from(config.table).where(eq(config.table.id, id)).limit(1))[0] as Record<string, unknown> | undefined)
    : undefined;
  try {
    const rows = await db.update(config.table).set(values).where(eq(config.table.id, id)).returning();
    if (!rows[0]) return Response.json({ error: "Record not found." }, { status: 404 });
    if (audited) await auditResource(resource, "update", user, beforeRow ?? null, rows[0] as Record<string, unknown>);
    // Renaming or re-mailing an employee may change the matching account.
    if (resource === "staff") await linkTeacherAccounts();
    let achievement = null;
    if (resource === "students") {
      const student = rows[0] as { id: number; name: string; parentId: number | null; admissionNo: string; memorizedPages: number };
      const completedJuz = Math.floor(student.memorizedPages / 20);
      if (completedJuz > 0 && student.memorizedPages < 604) {
        const certificateCode = `NQS-CERT-${student.admissionNo}-${completedJuz}J`;
        const existing = await db.select().from(achievements).where(eq(achievements.studentId, student.id));
        if (!existing.some((item) => item.certificateCode === certificateCode || item.title === `${completedJuz} Juz Milestone`)) {
          achievement = (await db.insert(achievements).values({ studentId: student.id, title: `${completedJuz} Juz Milestone`, type: "juz", description: `Completed ${completedJuz} ${completedJuz === 1 ? "Juz" : "Juz"} of teacher-verified Quran memorisation.`, points: completedJuz * 100, certificateCode }).returning())[0];
          if (student.parentId) await db.insert(notifications).values({ userId: student.parentId, studentId: student.id, title: `${completedJuz} Juz milestone`, body: `${student.name} reached ${completedJuz} Juz. A new digital certificate is ready.`, type: "milestone" });
        }
      }
      if (student.memorizedPages >= 604) {
        const certificateCode = `NQS-CERT-${student.admissionNo}-FULL-QURAN`;
        const existing = await db.select().from(achievements).where(eq(achievements.certificateCode, certificateCode)).limit(1);
        if (!existing.length) {
          achievement = (await db.insert(achievements).values({ studentId: student.id, title: "Full Quran Memorisation", type: "quran", description: "Completed memorisation of the entire Quran — a lifelong achievement.", points: 10000, certificateCode }).returning())[0];
          if (student.parentId) await db.insert(notifications).values({ userId: student.parentId, studentId: student.id, title: "Full Quran milestone", body: `${student.name} completed the entire Quran. A digital certificate has been generated.`, type: "milestone" });
        }
      }
    }
    return Response.json({ row: rows[0], achievement });
  } catch (error) {
    console.error(`Update ${resource} failed`, error);
    return Response.json({ error: "Could not update this record." }, { status: 400 });
  }
}

export async function DELETE(request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "Only an administrator can delete records." }, { status: 403 });
  const { resource } = await context.params;
  const config = resources[resource];
  if (!config) return Response.json({ error: "Unknown resource" }, { status: 404 });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!id) return Response.json({ error: "A valid id is required." }, { status: 400 });
  try {
    const beforeRow = AUDITED_RESOURCES[resource]
      ? ((await db.select().from(config.table).where(eq(config.table.id, id)).limit(1))[0] as Record<string, unknown> | undefined)
      : undefined;
    const rows = await db.delete(config.table).where(eq(config.table.id, id)).returning({ id: config.table.id });
    if (!rows[0]) return Response.json({ error: "Record not found." }, { status: 404 });
    await auditResource(resource, "delete", user, beforeRow ?? null, null);
    return Response.json({ ok: true, id });
  } catch (error) {
    console.error(`Delete ${resource} failed`, error);
    return Response.json({ error: "This record is still referenced. Archive it instead or remove linked records first." }, { status: 409 });
  }
}
