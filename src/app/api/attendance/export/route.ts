import { and, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { attendance, classes, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getEffectiveGroupIds, writeAudit } from "@/lib/school-access";
import { buildMonthlyReport, isValidPeriod, periodBounds, reportToCsv } from "@/lib/attendance-report";

/**
 * V5.4 — Export du registre de présence d'un mois.
 *
 * `GET /api/attendance/export?period=2026-11[&classId=12]`
 *
 * Ce que la route garantit :
 *  - un enseignant n'obtient QUE les classes où il enseigne réellement, remplacements
 *    actifs compris (`getEffectiveGroupIds`) ; une classe hors de son périmètre est
 *    refusée (403) au lieu d'être silencieusement ignorée ;
 *  - un élève, un parent ou un assistant n'obtient rien (403) ;
 *  - le fichier est un CSV UTF-8 (BOM) ouvrable directement dans Excel ;
 *  - l'export est journalisé (`school_audit_log`) : un fichier nominatif qui sort
 *    du système doit laisser une trace.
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

  // Périmètre : tout pour la direction, ses classes pour un enseignant.
  const allClasses = await db.select({ id: classes.id, name: classes.name }).from(classes);
  const allowedClassIds =
    user.role === "admin"
      ? allClasses.map((entry) => entry.id)
      : await getEffectiveGroupIds(SCHOOL, user.id);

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

  if (!scope.length) {
    // Aucune classe : un fichier vide serait trompeur, un refus est honnête.
    return Response.json({ error: "No class in your scope" }, { status: 403 });
  }

  const learners = await db
    .select({ id: students.id, name: students.name, classId: students.classId, status: students.status })
    .from(students)
    .where(inArray(students.classId, scope));

  const rows = learners.length
    ? await db
        .select({
          studentId: attendance.studentId,
          classId: attendance.classId,
          date: attendance.date,
          status: attendance.status,
          notes: attendance.notes,
        })
        .from(attendance)
        .where(
          and(
            inArray(
              attendance.studentId,
              learners.map((learner) => learner.id),
            ),
            gte(attendance.date, bounds.from),
            lte(attendance.date, bounds.to),
          ),
        )
    : [];

  const report = buildMonthlyReport({
    period,
    rows,
    students: learners.map((learner) => ({
      id: learner.id,
      name: learner.name,
      classId: learner.classId,
      status: learner.status,
    })),
    classes: allClasses.filter((entry) => scope.includes(entry.id)),
  });

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "attendance.export",
    entityType: "attendance",
    entityId: 0,
    metadata: {
      period,
      classIds: scope,
      students: report.students.length,
      rows: report.totals.recorded,
    },
  });

  const fileName = `presences-${period}${requested ? `-classe-${requested}` : ""}.csv`;
  return new Response("\uFEFF" + reportToCsv(report), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
