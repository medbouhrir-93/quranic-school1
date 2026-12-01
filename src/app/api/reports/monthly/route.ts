import { and, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { attendance, classes, evaluations, revisions, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getEffectiveGroupIds } from "@/lib/school-access";
import { isValidPeriod, periodBounds } from "@/lib/attendance-report";
import { buildConsolidatedReport, consolidatedToCsv } from "@/lib/monthly-consolidated";

/**
 * V5-6.29 — Rapport mensuel consolidé (point V6.4).
 *
 * `GET /api/reports/monthly?period=2026-11[&classId=12][&format=csv]`
 *
 * Un seul appel pour la phrase que la direction prononce en réunion : « ce
 * mois-ci, quelles classes vont bien, et quels élèves faut-il voir ? ». Présence,
 * évaluations, révisions : les trois colonnes sont assemblées ici plutôt que dans
 * trois onglets.
 *
 * Le périmètre est **celui du registre** (`api/attendance/report`) : direction =
 * toutes les classes, enseignant = celles où il enseigne réellement, remplacements
 * actifs compris ; une classe hors périmètre est refusée (403) et non ignorée ;
 * une famille n'obtient rien.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !["admin", "teacher"].includes(user.role)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const period = (url.searchParams.get("period") ?? "").trim();
  if (!isValidPeriod(period)) {
    return Response.json({ error: "Invalid period, expected YYYY-MM" }, { status: 400 });
  }
  const bounds = periodBounds(period);
  if (!bounds) return Response.json({ error: "Invalid period" }, { status: 400 });

  const allClasses = await db.select({ id: classes.id, name: classes.name }).from(classes);
  const allowedClassIds =
    user.role === "admin" ? allClasses.map((entry) => entry.id) : await getEffectiveGroupIds(SCHOOL, user.id);

  const requested = url.searchParams.get("classId");
  let scope = allowedClassIds;
  if (requested !== null && requested !== "") {
    const classId = Number(requested);
    if (!Number.isSafeInteger(classId) || classId <= 0) {
      return Response.json({ error: "Invalid class" }, { status: 400 });
    }
    if (!allowedClassIds.includes(classId)) {
      return Response.json({ error: "Forbidden: this class is outside your scope" }, { status: 403 });
    }
    scope = [classId];
  }
  if (!scope.length) return Response.json({ error: "No class in your scope" }, { status: 403 });

  const learners = await db
    .select({ id: students.id, name: students.name, classId: students.classId })
    .from(students)
    .where(inArray(students.classId, scope));
  const studentIds = learners.map((learner) => learner.id);

  const attendanceRows = studentIds.length
    ? await db
        .select({
          studentId: attendance.studentId,
          classId: attendance.classId,
          date: attendance.date,
          status: attendance.status,
        })
        .from(attendance)
        .where(
          and(
            inArray(attendance.studentId, studentIds),
            gte(attendance.date, bounds.from),
            lte(attendance.date, bounds.to),
          ),
        )
    : [];

  const evaluationRows = studentIds.length
    ? await db
        .select({
          studentId: evaluations.studentId,
          date: evaluations.scheduledFor,
          status: evaluations.status,
          score: evaluations.score,
          tajweed: evaluations.tajweed,
          fluency: evaluations.fluency,
        })
        .from(evaluations)
        .where(
          and(
            inArray(evaluations.studentId, studentIds),
            gte(evaluations.scheduledFor, bounds.from),
            lte(evaluations.scheduledFor, bounds.to),
          ),
        )
    : [];

  const revisionRows = studentIds.length
    ? await db
        .select({
          studentId: revisions.studentId,
          date: revisions.scheduledFor,
          completedAt: revisions.completedAt,
          result: revisions.result,
        })
        .from(revisions)
        .where(
          and(
            inArray(revisions.studentId, studentIds),
            gte(revisions.scheduledFor, bounds.from),
            lte(revisions.scheduledFor, bounds.to),
          ),
        )
    : [];

  const report = buildConsolidatedReport({
    period,
    students: learners,
    classes: allClasses.filter((entry) => scope.includes(entry.id)),
    attendanceRows,
    evaluations: evaluationRows,
    revisions: revisionRows.map((row) => ({
      studentId: row.studentId,
      date: row.date,
      // Une révision est « faite » quand elle a une date de fin ou un résultat :
      // une révision planifiée puis oubliée ne doit pas gonfler le compteur.
      completed: row.completedAt !== null || (row.result ?? "").trim() !== "",
    })),
  });

  if (url.searchParams.get("format") === "csv") {
    return new Response(consolidatedToCsv(report), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="rapport-mensuel-${period}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return Response.json({ ...report, classIds: scope }, { headers: { "Cache-Control": "no-store" } });
}
