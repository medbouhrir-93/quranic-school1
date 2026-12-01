import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { academicYears } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { checkAcademicYear, nextYearLabel, yearStatusLabel } from "@/lib/academic-year";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.17 — Années scolaires.
 *
 * `GET   /api/academic-years` : liste (tout le personnel, lecture seule).
 * `POST  /api/academic-years` : créer une année « préparée » (direction).
 * `PATCH /api/academic-years` : ouvrir ou clôturer une année (direction).
 *
 * Ce que la route garantit :
 *  - **une seule année active** : ouvrir une année alors qu'une autre est active
 *    est refusé en nommant l'année en cours, au lieu de laisser PostgreSQL
 *    renvoyer une erreur d'index incompréhensible ;
 *  - une année ne peut pas **chevaucher** une autre (deux rentrées sur les mêmes
 *    dates rendraient tous les comptages faux) ;
 *  - le libellé est **unique** : deux « 2026-2027 » ne peuvent pas coexister ;
 *  - ouvrir ou clôturer est **journalisé** (qui, quand, quelle année) ;
 *  - une année clôturée ne se rouvre pas par mégarde : il faut la rouvrir
 *    explicitement, acte tracé.
 */
export const dynamic = "force-dynamic";

const SCHOOL = "otrojah";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!["admin", "teacher", "staff"].includes(user.role)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const years = await db.select().from(academicYears).where(eq(academicYears.school, SCHOOL)).orderBy(desc(academicYears.startsOn));
  return Response.json({ years, nextLabel: nextYearLabel(years) });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Seule la direction crée une année scolaire." }, { status: 403 });
  }

  let body: { label?: string; startsOn?: string; endsOn?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const existing = await db.select().from(academicYears).where(eq(academicYears.school, SCHOOL));
  const check = checkAcademicYear({
    label: String(body.label ?? ""),
    startsOn: String(body.startsOn ?? ""),
    endsOn: String(body.endsOn ?? ""),
    existing,
  });
  if (!check.ok) {
    return Response.json({ error: check.message, code: check.code }, { status: 409 });
  }

  const [row] = await db
    .insert(academicYears)
    .values({ school: SCHOOL, label: check.label, startsOn: check.startsOn, endsOn: check.endsOn, status: "draft" })
    .returning();

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: "academic_year.create",
    entityType: "academic_year",
    entityId: row.id,
    after: { label: row.label, startsOn: row.startsOn, endsOn: row.endsOn, status: row.status },
  });

  return Response.json({ row, message: `Année « ${row.label} » préparée. Ouvrez-la quand la rentrée est prête.` }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Seule la direction ouvre ou clôture une année." }, { status: 403 });
  }

  let body: { id?: number; status?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const id = Number(body.id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Invalid year id." }, { status: 400 });
  if (body.status !== "active" && body.status !== "closed") {
    return Response.json({ error: "Statut attendu : « active » ou « closed »." }, { status: 400 });
  }

  const [year] = await db.select().from(academicYears).where(eq(academicYears.id, id)).limit(1);
  if (!year) return Response.json({ error: "Année introuvable." }, { status: 404 });

  if (body.status === "active") {
    const [current] = await db.select().from(academicYears).where(eq(academicYears.status, "active")).limit(1);
    if (current && current.id !== year.id) {
      return Response.json(
        {
          error: `L'année « ${current.label} » est encore active. Clôturez-la d'abord : deux années ne peuvent pas être ouvertes en même temps.`,
          code: "another_year_active",
          activeYearId: current.id,
        },
        { status: 409 },
      );
    }
  }

  const [updated] = await db.update(academicYears).set({ status: body.status }).where(eq(academicYears.id, id)).returning();

  await writeAudit({
    school: SCHOOL,
    actorUserId: user.id,
    actorRole: user.role,
    action: `academic_year.${body.status === "active" ? "open" : "close"}`,
    entityType: "academic_year",
    entityId: id,
    before: { status: year.status },
    after: { status: updated.status },
    metadata: { label: updated.label },
  });

  return Response.json({ row: updated, message: `${updated.label} : ${yearStatusLabel(updated.status).toLowerCase()}.` });
}
