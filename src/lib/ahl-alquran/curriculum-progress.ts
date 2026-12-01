import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqaTeachers, aqQuizAttempts, aqUsers, tajweedQuizItems } from "@/db/schema";
import { assessCurriculum } from "@/lib/tajweed-curriculum";

/**
 * V5-6.33 — Lecture de la progression de Tajwid, partagée par l'API et l'écran élève.
 *
 * Rien n'est stocké : tout se recalcule depuis les passations et la banque, donc
 * un acquis ne peut pas mentir. Les deux appelants (route + page serveur) lisent
 * forcément la même vérité.
 */

export async function progressFor(studentId: number) {
  const attempts = await db
    .select({ answers: aqQuizAttempts.answers })
    .from(aqQuizAttempts)
    .where(eq(aqQuizAttempts.studentId, studentId))
    .limit(500);

  const answers = attempts.flatMap((attempt) => (Array.isArray(attempt.answers) ? attempt.answers : []));
  const itemIds = [...new Set(answers.map((answer) => Number(answer.itemId)).filter((id) => Number.isSafeInteger(id)))];

  const items = itemIds.length
    ? await db
        .select({
          id: tajweedQuizItems.id,
          rule: tajweedQuizItems.rule,
          variant: tajweedQuizItems.variant,
          correctIndex: tajweedQuizItems.correctIndex,
          pairs: tajweedQuizItems.pairs,
        })
        .from(tajweedQuizItems)
        .where(inArray(tajweedQuizItems.id, itemIds))
    : [];

  return assessCurriculum({
    items: items.map((item) => ({
      id: item.id,
      rule: item.rule,
      variant: item.variant,
      correctIndex: item.correctIndex,
      pairs: item.pairs,
    })),
    answers: answers.map((answer) => ({
      itemId: Number(answer.itemId),
      choice: answer.choice === null || answer.choice === undefined ? null : Number(answer.choice),
      pairs: answer.pairs,
    })),
  });
}

/** Les élèves dont ce compte peut consulter la progression. */
export async function rosterFor(userId: number, admin: boolean) {
  if (admin) {
    const rows = await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(eq(aqUsers.role, "student"));
    return rows.sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }
  const links = await db
    .select({ halaqaId: aqHalaqaTeachers.halaqaId })
    .from(aqHalaqaTeachers)
    .where(eq(aqHalaqaTeachers.teacherId, userId));
  const halaqaIds = links.map((row) => Number(row.halaqaId));
  if (!halaqaIds.length) return [];
  const enrolments = await db
    .select({ studentId: aqEnrollments.studentId })
    .from(aqEnrollments)
    .where(and(eq(aqEnrollments.status, "active"), inArray(aqEnrollments.halaqaId, halaqaIds)));
  const studentIds = [...new Set(enrolments.map((row) => Number(row.studentId)))];
  if (!studentIds.length) return [];
  const rows = await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(inArray(aqUsers.id, studentIds));
  return rows.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
