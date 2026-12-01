import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attendance, dailyGoals, hifzWeekPlans, hifzWeekSessions, memorizations, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { writeAudit } from "@/lib/school-access";
import { learningPlans } from "@/db/schema";
import {
  DAY_LABELS_FR,
  checkWeekPlan,
  isRealDate,
  pendingSessions,
  planStatusLabel,
  proposeWeek,
  weekDates,
  weekProgress,
  weekStartOf,
  type SessionKind,
  type WeekSession,
} from "@/lib/hifz-week";

/**
 * V5-6.20 — Plan hebdomadaire Hifz / Muraja'a.
 *
 * `GET  /api/hifz-week?studentId=12[&weekStart=2026-11-21]`
 *        la semaine d'un élève : plan, séances, avancement, et — s'il n'y a rien —
 *        une **proposition** prête à être ajustée.
 * `GET  /api/hifz-week?classId=3&weekStart=…`
 *        le tableau du dimanche soir : où en est chaque élève de la classe.
 * `POST /api/hifz-week` actions : `save`, `publish`, `close`, `complete-session`.
 *
 * Ce que la route garantit :
 *  - **Rien n'est visible avant publication.** Un brouillon n'existe que pour la
 *    direction et l'enseignant de l'élève ; une famille ne voit la semaine
 *    qu'une fois publiée (même principe que les questionnaires et les absences) ;
 *  - **Une semaine, une seule ligne** : replanifier met à jour, ne duplique pas ;
 *  - **Ce qui est publié ne se réécrit pas en silence** : publier une semaine
 *    déjà publiée renvoie 409, il faut la clôturer d'abord ;
 *  - marquer une séance faite **alimente les objectifs du jour** de l'élève,
 *    pour que les écrans existants (aujourd'hui, séries) continuent de bouger ;
 *  - tout est journalisé avec la semaine et l'élève.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

async function loadStudent(studentId: number) {
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  return student ?? null;
}

/** Droit de lire : personnel pour sa classe ; famille seulement si publié. */
async function canRead(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>, studentId: number) {
  if (user.role === "admin") return true;
  if (user.role === "teacher") return canAccessStudent(user, studentId, "learning");
  return canAccessStudent(user, studentId, "learning");
}

async function canWrite(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>, studentId: number) {
  if (user.role === "admin") return true;
  if (user.role === "teacher") return canAccessStudent(user, studentId, "learning");
  // Une famille ne rédige pas la semaine : elle la lit publiée.
  return false;
}

function sanitizeSessions(raw: unknown): WeekSession[] | null {
  if (!Array.isArray(raw)) return null;
  const allowed: SessionKind[] = ["hifz", "murajaa", "rest"];
  const sessions: WeekSession[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return null;
    const row = entry as Record<string, unknown>;
    const dayIndex = Number(row.dayIndex);
    const kind = String(row.kind) as SessionKind;
    if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) return null;
    if (!allowed.includes(kind)) return null;
    const number = (value: unknown) => (value === null || value === undefined || value === "" ? null : Number(value));
    const surahNumber = number(row.surahNumber);
    const fromAyah = number(row.fromAyah);
    const toAyah = number(row.toAyah);
    const targetAyahs = Number(row.targetAyahs ?? 0);
    if (!Number.isFinite(targetAyahs) || targetAyahs < 0) return null;
    if (surahNumber !== null && (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114)) return null;
    sessions.push({
      dayIndex,
      kind,
      surahNumber,
      fromAyah: fromAyah === null ? null : Math.round(fromAyah),
      toAyah: toAyah === null ? null : Math.round(toAyah),
      targetAyahs: Math.round(targetAyahs),
      label: String(row.label ?? "").slice(0, 120),
      status: "scheduled",
    });
  }
  return sessions;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const requestedWeek = url.searchParams.get("weekStart");
  const weekStart = requestedWeek && isRealDate(requestedWeek) ? weekStartOf(requestedWeek) : weekStartOf(isoToday());
  const dates = weekDates(weekStart);

  // Vue classe : le tableau du dimanche soir.
  const classId = Number(url.searchParams.get("classId"));
  if (Number.isSafeInteger(classId) && classId > 0) {
    if (user.role !== "admin" && user.role !== "teacher") {
      return Response.json({ error: "Le tableau de la classe est réservé au personnel." }, { status: 403 });
    }
    const roster = await db
      .select({ id: students.id, name: students.name, level: students.level })
      .from(students)
      .where(eq(students.classId, classId));
    if (!roster.length) return Response.json({ weekStart, dates, rows: [] });
    const ids = roster.map((row) => row.id);
    const plans = await db
      .select()
      .from(hifzWeekPlans)
      .where(and(eq(hifzWeekPlans.weekStart, weekStart), inArray(hifzWeekPlans.studentId, ids)));
    const planIds = plans.map((plan) => plan.id);
    const sessions = planIds.length
      ? await db.select().from(hifzWeekSessions).where(inArray(hifzWeekSessions.planId, planIds))
      : [];
    const rows = roster.map((student) => {
      const plan = plans.find((entry) => entry.studentId === student.id) ?? null;
      const own = plan ? sessions.filter((session) => session.planId === plan.id) : [];
      return {
        studentId: student.id,
        name: student.name,
        level: student.level,
        planId: plan?.id ?? null,
        status: plan?.status ?? null,
        statusLabel: plan ? planStatusLabel(plan.status) : "Rien de préparé",
        progress: weekProgress(own),
        pending: pendingSessions(own, 6).length,
      };
    });
    return Response.json({ weekStart, dates, rows });
  }

  const studentId = Number(url.searchParams.get("studentId"));
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return Response.json({ error: "studentId requis (ou classId pour la vue d'ensemble)." }, { status: 400 });
  }
  const student = await loadStudent(studentId);
  if (!student) return Response.json({ error: "Élève introuvable." }, { status: 404 });
  if (!(await canRead(user, studentId))) return Response.json({ error: "Forbidden" }, { status: 403 });

  const [plan] = await db
    .select()
    .from(hifzWeekPlans)
    .where(and(eq(hifzWeekPlans.studentId, studentId), eq(hifzWeekPlans.weekStart, weekStart)))
    .limit(1);

  const isFamily = user.role === "parent" || user.role === "student";
  if (isFamily && (!plan || plan.status !== "published")) {
    // La famille ne doit pas même savoir qu'un brouillon existe.
    return Response.json({
      weekStart,
      dates,
      student: { id: student.id, name: student.name, level: student.level },
      plan: null,
      sessions: [],
      progress: weekProgress([]),
      pending: 0,
      // Forme de réponse constante : `proposal` existe toujours, à `null` quand
      // il n'y a rien à proposer. Un champ qui disparaît casse les écrans.
      proposal: null,
      visible: false,
      message: "La semaine n'a pas encore été publiée par l'enseignant.",
    });
  }

  const sessions = plan ? await db.select().from(hifzWeekSessions).where(eq(hifzWeekSessions.planId, plan.id)) : [];

  let proposal = null;
  if (!plan && !isFamily) {
    const memories = await db.select().from(memorizations).where(eq(memorizations.studentId, studentId));
    const attendanceRows = await db.select({ status: attendance.status }).from(attendance).where(eq(attendance.studentId, studentId));
    const [learning] = await db.select().from(learningPlans).where(eq(learningPlans.studentId, studentId)).limit(1);
    const averageMastery = memories.length ? memories.reduce((sum, row) => sum + row.mastery, 0) / memories.length : 50;
    const attendanceRate = attendanceRows.length
      ? Math.round((attendanceRows.filter((row) => row.status === "present" || row.status === "late").length / attendanceRows.length) * 100)
      : 100;
    proposal = proposeWeek({
      level: student.level,
      sessionsPerWeek: learning?.sessionsPerWeek ?? 5,
      dailyNewAyahs: learning?.dailyNewAyahs ?? 3,
      averageMastery,
      attendanceRate,
    });
  }

  return Response.json({
    weekStart,
    dates,
    student: { id: student.id, name: student.name, level: student.level },
    plan: plan
      ? {
          id: plan.id,
          status: plan.status,
          statusLabel: planStatusLabel(plan.status),
          newAyahTarget: plan.newAyahTarget,
          revisionAyahTarget: plan.revisionAyahTarget,
          focus: plan.focus,
          note: plan.note,
        }
      : null,
    sessions: sessions
      .slice()
      .sort((a, b) => a.dayIndex - b.dayIndex || a.kind.localeCompare(b.kind))
      .map((session) => ({
        id: session.id,
        dayIndex: session.dayIndex,
        dayLabel: DAY_LABELS_FR[session.dayIndex] ?? `Jour ${session.dayIndex}`,
        kind: session.kind,
        surahNumber: session.surahNumber,
        fromAyah: session.fromAyah,
        toAyah: session.toAyah,
        targetAyahs: session.targetAyahs,
        label: session.label,
        status: session.status,
        note: session.note,
      })),
    progress: weekProgress(sessions),
    pending: pendingSessions(sessions, 6).length,
    proposal,
    visible: true,
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const action = String(body.action ?? "");
  const studentId = Number(body.studentId);
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return Response.json({ error: "studentId requis." }, { status: 400 });
  }
  const student = await loadStudent(studentId);
  if (!student) return Response.json({ error: "Élève introuvable." }, { status: 404 });
  if (!(await canWrite(user, studentId))) {
    return Response.json({ error: "Seule l'équipe pédagogique prépare une semaine." }, { status: 403 });
  }

  const rawWeek = String(body.weekStart ?? "");
  if (!isRealDate(rawWeek)) return Response.json({ error: "weekStart doit être une date réelle (AAAA-MM-JJ)." }, { status: 400 });
  const weekStart = weekStartOf(rawWeek);
  if (weekStart !== rawWeek.trim()) {
    return Response.json({ error: `La semaine commence un samedi : utilisez ${weekStart}.` }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(hifzWeekPlans)
    .where(and(eq(hifzWeekPlans.studentId, studentId), eq(hifzWeekPlans.weekStart, weekStart)))
    .limit(1);

  if (action === "save") {
    const sessions = sanitizeSessions(body.sessions);
    if (!sessions) return Response.json({ error: "Séances invalides : jour, type et cible sont attendus." }, { status: 400 });
    if (existing?.status === "published") {
      return Response.json({ error: "Cette semaine est déjà publiée : clôturez-la avant de la modifier." }, { status: 409 });
    }
    if (existing?.status === "closed") {
      return Response.json({ error: "Cette semaine est clôturée : elle ne se réécrit plus." }, { status: 409 });
    }
    const check = checkWeekPlan({ sessions });
    if (!check.ok) return Response.json({ error: check.errors[0], errors: check.errors }, { status: 400 });

    const row = await db.transaction(async (tx) => {
      const [plan] = existing
        ? await tx
            .update(hifzWeekPlans)
            .set({
              newAyahTarget: check.newAyahTarget,
              revisionAyahTarget: check.revisionAyahTarget,
              focus: body.focus ? String(body.focus).slice(0, 200) : existing.focus,
              note: body.note === undefined ? existing.note : String(body.note).slice(0, 500),
            })
            .where(eq(hifzWeekPlans.id, existing.id))
            .returning()
        : await tx
            .insert(hifzWeekPlans)
            .values({
              studentId,
              weekStart,
              status: "draft",
              newAyahTarget: check.newAyahTarget,
              revisionAyahTarget: check.revisionAyahTarget,
              focus: body.focus ? String(body.focus).slice(0, 200) : null,
              note: body.note ? String(body.note).slice(0, 500) : null,
              createdBy: user.id,
            })
            .returning();

      // On remplace les séances : un brouillon se réécrit entièrement, ce qui
      // évite les moitiés de semaine qui traînent après un changement d'avis.
      await tx.delete(hifzWeekSessions).where(eq(hifzWeekSessions.planId, plan.id));
      if (sessions.length) {
        await tx.insert(hifzWeekSessions).values(
          sessions.map((session) => ({
            planId: plan.id,
            dayIndex: session.dayIndex,
            kind: session.kind,
            surahNumber: session.surahNumber,
            fromAyah: session.fromAyah,
            toAyah: session.toAyah,
            targetAyahs: session.targetAyahs,
            label: session.label || null,
          })),
        );
      }
      return plan;
    });

    await writeAudit({
      school: SCHOOL,
      actorUserId: user.id,
      actorRole: user.role,
      action: existing ? "hifz_week.update" : "hifz_week.create",
      entityType: "hifz_week_plan",
      entityId: row.id,
      after: { weekStart, status: row.status, newAyahTarget: check.newAyahTarget },
      metadata: { studentId, sessions: sessions.length },
    });

    return Response.json({ plan: row, message: existing ? "Brouillon mis à jour." : "Brouillon créé." }, { status: existing ? 200 : 201 });
  }

  if (!existing) {
    return Response.json({ error: "Aucune semaine préparée pour cette date." }, { status: 404 });
  }

  if (action === "publish") {
    if (existing.status === "published") return Response.json({ error: "Cette semaine est déjà publiée." }, { status: 409 });
    const sessions = await db.select().from(hifzWeekSessions).where(eq(hifzWeekSessions.planId, existing.id));
    if (!sessions.length) return Response.json({ error: "Impossible de publier une semaine sans séance." }, { status: 400 });
    const check = checkWeekPlan({
      sessions: sessions.map((session) => ({
        dayIndex: session.dayIndex,
        kind: session.kind as SessionKind,
        surahNumber: session.surahNumber,
        fromAyah: session.fromAyah,
        toAyah: session.toAyah,
        targetAyahs: session.targetAyahs,
        label: session.label ?? "",
        status: session.status as WeekSession["status"],
      })),
    });
    if (!check.ok) return Response.json({ error: check.errors[0], errors: check.errors }, { status: 400 });

    const [row] = await db
      .update(hifzWeekPlans)
      .set({ status: "published", publishedBy: user.id, publishedAt: new Date(), newAyahTarget: check.newAyahTarget, revisionAyahTarget: check.revisionAyahTarget })
      .where(eq(hifzWeekPlans.id, existing.id))
      .returning();

    await writeAudit({
      school: SCHOOL,
      actorUserId: user.id,
      actorRole: user.role,
      action: "hifz_week.publish",
      entityType: "hifz_week_plan",
      entityId: row.id,
      before: { status: existing.status },
      after: { status: "published" },
      metadata: { studentId, weekStart },
    });

    return Response.json({ plan: row, message: `Semaine du ${weekStart} publiée : la famille la voit maintenant.` });
  }

  if (action === "close") {
    if (existing.status === "closed") return Response.json({ error: "Cette semaine est déjà clôturée." }, { status: 409 });
    const [row] = await db.update(hifzWeekPlans).set({ status: "closed" }).where(eq(hifzWeekPlans.id, existing.id)).returning();
    await writeAudit({
      school: SCHOOL,
      actorUserId: user.id,
      actorRole: user.role,
      action: "hifz_week.close",
      entityType: "hifz_week_plan",
      entityId: row.id,
      before: { status: existing.status },
      after: { status: "closed" },
      metadata: { studentId, weekStart },
    });
    return Response.json({ plan: row, message: "Semaine clôturée : elle reste consultable, elle ne se réécrit plus." });
  }

  if (action === "complete-session") {
    const sessionId = Number(body.sessionId);
    if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return Response.json({ error: "sessionId invalide." }, { status: 400 });
    const [session] = await db.select().from(hifzWeekSessions).where(eq(hifzWeekSessions.id, sessionId)).limit(1);
    if (!session) return Response.json({ error: "Séance introuvable." }, { status: 404 });
    if (session.planId !== existing.id) return Response.json({ error: "Cette séance n'appartient pas à cette semaine." }, { status: 400 });
    if (session.kind === "rest") return Response.json({ error: "Un jour de repos n'a rien à valider." }, { status: 400 });

    const status = body.status === "missed" ? "missed" : body.status === "scheduled" ? "scheduled" : "done";
    const note = body.note === undefined ? session.note : String(body.note).slice(0, 500);

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(hifzWeekSessions)
        .set({ status, completedAt: status === "done" ? new Date() : null, note })
        .where(eq(hifzWeekSessions.id, sessionId))
        .returning();

      // Alimenter l'objectif du jour : les écrans « aujourd'hui » et la série de
      // l'élève continuent de bouger sans second geste de l'enseignant.
      if (status === "done") {
        const day = weekDates(weekStart)[session.dayIndex];
        const amount = session.targetAyahs;
        const [goal] = await tx
          .select()
          .from(dailyGoals)
          .where(and(eq(dailyGoals.studentId, studentId), eq(dailyGoals.date, day)))
          .limit(1);
        if (goal) {
          await tx
            .update(dailyGoals)
            .set(
              session.kind === "hifz"
                ? { memorizedCompleted: sql`${dailyGoals.memorizedCompleted} + ${amount}` }
                : { revisedCompleted: sql`${dailyGoals.revisedCompleted} + ${amount}` },
            )
            .where(eq(dailyGoals.id, goal.id));
        } else {
          await tx.insert(dailyGoals).values({
            studentId,
            date: day,
            memorizationTarget: session.kind === "hifz" ? amount : 0,
            revisionTarget: session.kind === "murajaa" ? amount : 0,
            memorizedCompleted: session.kind === "hifz" ? amount : 0,
            revisedCompleted: session.kind === "murajaa" ? amount : 0,
          });
        }
      }
      return row;
    });

    await writeAudit({
      school: SCHOOL,
      actorUserId: user.id,
      actorRole: user.role,
      action: "hifz_week.session",
      entityType: "hifz_week_session",
      entityId: sessionId,
      before: { status: session.status },
      after: { status },
      metadata: { studentId, weekStart, dayIndex: session.dayIndex, kind: session.kind },
    });

    return Response.json({ session: updated, message: status === "done" ? "Séance marquée faite." : status === "missed" ? "Séance marquée manquée." : "Séance remise à prévue." });
  }

  return Response.json({ error: "Action inconnue : save, publish, close ou complete-session." }, { status: 400 });
}
