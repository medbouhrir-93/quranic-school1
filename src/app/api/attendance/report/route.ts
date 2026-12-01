import { and, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { attendance, classes, students } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getEffectiveGroupIds } from "@/lib/school-access";
import { buildMonthlyReport, classSummary, isValidPeriod, periodBounds } from "@/lib/attendance-report";

/**
 * V5-6.26 — Les présences d'un mois, à l'écran.
 *
 * `GET /api/attendance/report?period=2026-11[&classId=12]`
 *
 * Le fichier CSV existait (V5-6.12) mais obligeait la direction à ouvrir un
 * tableur pour répondre à une question simple : « combien d'absences en
 * novembre ? ». Cette route sert la même donnée, en JSON, pour un écran.
 *
 * Ce qu'elle garantit, exactement comme l'export :
 *  - un enseignant ne voit QUE les classes où il enseigne réellement
 *    (`getEffectiveGroupIds`, remplacements actifs compris) ; une classe hors
 *    périmètre est refusée (403), jamais silencieusement ignorée ;
 *  - une famille n'obtient rien : le registre d'une classe entière ne la regarde pas ;
 *  - la même fonction pure (`buildMonthlyReport`) construit le rapport du CSV et
 *    celui de l'écran : les deux ne peuvent pas diverger.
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
    students: learners.map((learner) => ({ id: learner.id, name: learner.name, classId: learner.classId, status: learner.status })),
    classes: allClasses.filter((entry) => scope.includes(entry.id)),
  });

  // Les classes du périmètre apparaissent même sans présence enregistrée : une
  // classe absente de la liste laisserait croire qu'elle n'existe pas.
  const summaries = classSummary(report);
  const known = new Set(summaries.map((entry) => entry.className));
  for (const entry of allClasses.filter((row) => scope.includes(row.id))) {
    if (!known.has(entry.name)) {
      summaries.push({
        classId: entry.id,
        className: entry.name,
        students: 0,
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        recorded: 0,
        rate: null,
      });
    }
  }

  return Response.json(
    {
      period: report.period,
      from: report.from,
      to: report.to,
      classes: summaries,
      students: report.students,
      totals: report.totals,
      classIds: scope,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
