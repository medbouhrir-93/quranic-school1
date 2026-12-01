import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqaTeachers, aqQuizAttempts, aqUsers, tajweedQuizItems } from "@/db/schema";
import { buildQuizBank, type QuizItem } from "@/lib/tajweed-quiz";

/**
 * Semis et lecture de la banque de questionnaires.
 *
 * Le semis est **idempotent** : chaque item porte une `signature` stable, et
 * l'insertion se fait en `ON CONFLICT DO NOTHING` sur `(school, signature)`.
 * Conséquence recherchée : relancer le seed après une mise à jour du moteur
 * ajoute les nouveaux items et ne touche jamais à l'état de validation déjà
 * donné par les enseignants (un item publié reste publié).
 */

const SCHOOL = "ahl-alquran";

export async function ensureQuizBank(): Promise<number> {
  const bank = buildQuizBank();
  if (!bank.length) return 0;

  const rows = bank.map((item) => ({
    school: SCHOOL,
    segment: "adult" as const,
    format: item.format,
    topicSlug: item.topicSlug,
    rule: item.rule,
    variant: item.variant,
    difficulty: item.difficulty,
    prompt: item.prompt,
    options: item.options,
    correctIndex: item.correctIndex,
    // V5-6.18 : les paires de l'association voyagent avec l'item. Aucun autre
    // format n'en a : la colonne reste nulle, ce qui rend le filtre explicite.
    pairs: item.pairs ?? null,
    answerText: item.answerText,
    explanation: item.explanation,
    surah: item.surah,
    ayah: item.ayah,
    globalAyah: item.globalAyah,
    quranicWord: item.quranicWord,
    letter: item.letter,
    mora: item.mora,
    evidence: "expected_only" as const,
    source: "generated",
    status: "draft" as const,
    signature: item.signature,
  }));

  // Insertion par lots : une seule requête par 50 items, sans verrou long.
  //
  // `onConflictDoUpdate` et non `DoNothing` : la signature d'un item ne dépend que
  // de sa POSITION (sourate, verset, mot, règle, variante), pas de son texte.
  // Sans mise à jour, une correction de traduction n'aurait jamais atteint les
  // installations déjà semées — l'école aurait gardé les anciens libellés pour
  // toujours. On rafraîchit donc le TEXTE, et le texte seul : `status`,
  // `proposed_by`, `approved_by` et `published_at` ne sont jamais touchés, donc un
  // item publié reste publié et un brouillon reste un brouillon.
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    await db
      .insert(tajweedQuizItems)
      .values(chunk)
      .onConflictDoUpdate({
        target: [tajweedQuizItems.school, tajweedQuizItems.signature],
        set: {
          prompt: sql`excluded.prompt`,
          options: sql`excluded.options`,
          correctIndex: sql`excluded.correct_index`,
          pairs: sql`excluded.pairs`,
          answerText: sql`excluded.answer_text`,
          explanation: sql`excluded.explanation`,
          difficulty: sql`excluded.difficulty`,
          rule: sql`excluded.rule`,
          variant: sql`excluded.variant`,
          topicSlug: sql`excluded.topic_slug`,
          surah: sql`excluded.surah`,
          ayah: sql`excluded.ayah`,
          globalAyah: sql`excluded.global_ayah`,
          quranicWord: sql`excluded.quranic_word`,
          letter: sql`excluded.letter`,
          mora: sql`excluded.mora`,
          updatedAt: new Date(),
        },
      });
  }

  // Ménage : un item généré, encore en brouillon, dont la signature a disparu de
  // la banque courante (question remplacée) serait un doublon fantôme. On ne
  // supprime QUE des brouillons générés : jamais un item proposé ou publié, qui
  // porte une décision humaine.
  const signatures = rows.map((row) => row.signature);
  await db.delete(tajweedQuizItems).where(
    and(
      eq(tajweedQuizItems.school, SCHOOL),
      eq(tajweedQuizItems.status, "draft"),
      eq(tajweedQuizItems.source, "generated"),
      notInArray(tajweedQuizItems.signature, signatures),
    ),
  );

  const [count] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(tajweedQuizItems)
    .where(eq(tajweedQuizItems.school, SCHOOL));
  return count?.n ?? 0;
}

/** Items de la banque, filtrés par statut (jamais tous les brouillons pour un élève). */
export async function listQuizItems(statuses: ("draft" | "proposed" | "approved" | "archived")[]) {
  if (!statuses.length) return [];
  return db
    .select()
    .from(tajweedQuizItems)
    .where(and(eq(tajweedQuizItems.school, SCHOOL), inArray(tajweedQuizItems.status, statuses)))
    .orderBy(tajweedQuizItems.format, tajweedQuizItems.id);
}

/**
 * Périmètre d'un enseignant : les élèves de ses Halaqas. Mêmes règles que le
 * Studio (V5-3.2/V5-6) — un enseignant sans Halaqa ne voit rien, jamais tout.
 */
export async function teacherStudentIds(teacherId: number): Promise<number[]> {
  const halaqas = (
    await db.select({ id: aqHalaqaTeachers.halaqaId }).from(aqHalaqaTeachers).where(eq(aqHalaqaTeachers.teacherId, teacherId))
  ).map((row) => row.id);
  if (!halaqas.length) return [];
  const enrolled = await db.select().from(aqEnrollments).where(eq(aqEnrollments.status, "active"));
  return [...new Set(enrolled.filter((row) => row.halaqaId !== null && halaqas.includes(row.halaqaId)).map((row) => row.studentId))];
}

export async function teacherHalaqaIds(teacherId: number): Promise<number[]> {
  return (
    await db.select({ id: aqHalaqaTeachers.halaqaId }).from(aqHalaqaTeachers).where(eq(aqHalaqaTeachers.teacherId, teacherId))
  ).map((row) => row.id);
}

export async function studentHalaqaIds(studentId: number): Promise<number[]> {
  const rows = await db.select().from(aqEnrollments).where(eq(aqEnrollments.studentId, studentId));
  return [...new Set(rows.filter((row) => row.status === "active" && row.halaqaId !== null).map((row) => row.halaqaId as number))];
}

export async function findAdultUser(id: number) {
  const [user] = await db.select().from(aqUsers).where(eq(aqUsers.id, id)).limit(1);
  return user ?? null;
}

export async function listAttemptsForStudent(studentId: number) {
  return db.select().from(aqQuizAttempts).where(eq(aqQuizAttempts.studentId, studentId)).orderBy(aqQuizAttempts.submittedAt);
}

export type { QuizItem };
