import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqaTeachers, aqUsers } from "@/db/schema";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { progressFor, rosterFor } from "@/lib/ahl-alquran/curriculum-progress";
import { CURRICULUM } from "@/lib/tajweed-curriculum";

/**
 * V5-6.33 — Le programme de Tajwid, calculé depuis les vraies réponses.
 *
 * `GET /api/ahl-alquran/curriculum[?studentId=12]`
 *
 * Rien n'est stocké : la progression est recalculée à chaque appel à partir des
 * tentatives et de la banque. Un acquis n'est donc jamais un drapeau posé à la
 * main — il se vérifie en lisant la même table que le questionnaire.
 *
 * Périmètre, aligné sur celui des questionnaires :
 *  - un élève ne voit que **sa** progression ;
 *  - un enseignant voit les élèves de **ses** Halaqas ;
 *  - la direction voit tout ;
 *  - et personne d'autre n'obtient rien.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getAqUser();
  if (!user) return Response.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(request.url);
  const requested = url.searchParams.get("studentId");

  if (requested !== null && requested !== "") {
    const studentId = Number(requested);
    if (!Number.isSafeInteger(studentId) || studentId <= 0) {
      return Response.json({ error: "Invalid student" }, { status: 400 });
    }

    if (user.role !== "admin" && user.role !== "teacher" && studentId !== user.id) {
      // Un élève qui demande la progression d'un autre n'apprend rien d'utile.
      return Response.json({ error: "Forbidden: not your progression" }, { status: 403 });
    }

    if (user.role === "teacher") {
      const mine = await db
        .select({ halaqaId: aqEnrollments.halaqaId })
        .from(aqEnrollments)
        .where(and(eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")));
      const halaqaIds = mine.map((row) => Number(row.halaqaId)).filter((id) => Number.isSafeInteger(id));
      const links = halaqaIds.length
        ? await db
            .select({ halaqaId: aqHalaqaTeachers.halaqaId })
            .from(aqHalaqaTeachers)
            .where(
              and(
                eq(aqHalaqaTeachers.teacherId, user.id),
                inArray(aqHalaqaTeachers.halaqaId, halaqaIds),
              ),
            )
        : [];
      if (!links.length) {
        return Response.json({ error: "Forbidden: this student is outside your Halaqas" }, { status: 403 });
      }
    }

    const progress = await progressFor(studentId);
    const [profile] = await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(eq(aqUsers.id, studentId));
    return Response.json(
      { student: profile ?? { id: studentId, name: `#${studentId}` }, curriculum: CURRICULUM, progress },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Sans identifiant : l'élève voit la sienne, un enseignant doit nommer l'élève.
  if (user.role === "admin" || user.role === "teacher") {
    const roster = await rosterFor(user.id, user.role === "admin");
    return Response.json(
      { curriculum: CURRICULUM, students: roster },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const progress = await progressFor(user.id);
  return Response.json(
    { student: { id: user.id, name: user.name }, curriculum: CURRICULUM, progress },
    { headers: { "Cache-Control": "no-store" } },
  );
}
