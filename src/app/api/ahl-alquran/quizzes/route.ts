import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aqHalaqas,
  aqUsers,
  aqQuizAttempts,
  aqQuizSessions,
  tajweedQuizAssignments,
  tajweedQuizItems,
  tajweedQuizLinks,
  tajweedQuizzes,
} from "@/db/schema";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { aqToday } from "@/lib/ahl-alquran/i18n";
import { itemAudioUrl, selectQuizItems, scoreAttempt, type AttemptAnswer } from "@/lib/tajweed-quiz";
import { checkTimeLimit, evaluateExamTiming, remainingSeconds, timingMessage } from "@/lib/tajweed-exam";
import {
  ensureQuizBank,
  listQuizItems,
  studentHalaqaIds,
  teacherHalaqaIds,
  teacherStudentIds,
} from "@/lib/tajweed-quiz-store";

/**
 * Lot 4.1 — API des questionnaires de Tajwid (adultes, Ahl Al-Quran).
 *
 * Workflow imposé par le client :
 *   1. la banque est semée en `draft` ;
 *   2. un **enseignant propose** (`action: "propose"`) ;
 *   3. la **direction publie** (`action: "approve"`) — seule à pouvoir le faire ;
 *   4. l'enseignant **impose** un questionnaire à une Halaqa (`action: "assign"`) ;
 *   5. l'élève passe (`start-attempt` / `submit-attempt`) ;
 *   6. l'enseignant corrige les réponses libres (`review-attempt`).
 *
 * Aucune réponse libre n'est notée automatiquement. Aucune donnée d'un élève ne
 * sort de son périmètre (Halaqa). Le Studio V5-6 n'est pas touché : le
 * questionnaire mesure la connaissance, pas la récitation.
 */

export const dynamic = "force-dynamic";

/**
 * Filet de sécurité, même convention que `QURAN_ASSESSMENT_ENABLED` côté Studio.
 * `QURAN_QUIZ_ENABLED=false` (ou `off`) ferme l'API des questionnaires sans
 * toucher au Studio : les deux colonnes du bulletin se coupent séparément.
 */
function quizEnabled(): boolean {
  const flag = (process.env.QURAN_QUIZ_ENABLED ?? "").trim().toLowerCase();
  return !(flag === "false" || flag === "off" || flag === "0");
}

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const SCHOOL = "ahl-alquran";

type Viewer = { id: number; role: string; name: string };

async function viewer(): Promise<Viewer | null> {
  const user = await getAqUser();
  if (!user) return null;
  return { id: user.id, role: user.role, name: user.name };
}

function isStaff(role: string) {
  return role === "admin" || role === "teacher";
}

/**
 * « Ce questionnaire m'est-il imposé ? »
 *
 * Trois façons d'imposer, et une seule question posée : la Halaqa de l'élève, lui
 * nommément, ou toute l'école. La troisième manquait : la direction publiait et
 * imposait, mais faute de Halaqa renseignée l'élève ne voyait rien — ni lui ni son
 * enseignant. Une ligne `halaqa_id` NULL **et** `student_id` NULL vaut désormais
 * « toute l'école ».
 */
type AssignmentRow = { halaqaId: number | null; studentId: number | null };

function coversStudent(row: AssignmentRow, studentId: number, halaqaIds: number[]) {
  if (row.studentId === studentId) return true;
  if (row.studentId !== null) return false; // imposé à un autre élève
  if (row.halaqaId !== null) return halaqaIds.includes(row.halaqaId);
  return true; // ni Halaqa ni élève : toute l'école
}

function assignmentLabel(row: { halaqaId: number | null; studentId: number | null; halaqaName: string | null }) {
  if (row.studentId !== null) return "élève nommé";
  if (row.halaqaId !== null) return row.halaqaName ?? "Halaqa";
  return "toute l'école";
}

export async function GET(request: Request) {
  const user = await viewer();
  if (!user) return fail("Unauthorized", 401);
  if (!quizEnabled()) return fail("Quizzes are disabled on this installation", 403);
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "bank";

  if (view === "bank") {
    if (!isStaff(user.role)) return fail("Only a teacher or the school management can open the bank", 403);
    await ensureQuizBank();
    // Le segment est explicite : la banque adulte ne doit jamais apparaître dans
    // un parcours enfant (Otrojah), et inversement.
    const segment = url.searchParams.get("segment") === "child" ? "child" : "adult";
    const items = (await listQuizItems(["draft", "proposed", "approved"])).filter((item) => item.segment === segment);
    return Response.json({ items, canPublish: user.role === "admin" });
  }

  if (view === "quiz") {
    const quizId = Number(url.searchParams.get("quizId"));
    const [quiz] = await db.select().from(tajweedQuizzes).where(eq(tajweedQuizzes.id, quizId)).limit(1);
    if (!quiz) return fail("Quiz not found", 404);
    if (quiz.status !== "published" && user.role === "student") return fail("Quiz not available", 404);

    // Un élève n'ouvre que ce qui lui a été imposé par son enseignant : un
    // questionnaire publié mais non affecté ne doit pas être accessible par URL.
    if (user.role === "student") {
      const mine = await studentHalaqaIds(user.id);
      const assignments = await db
        .select()
        .from(tajweedQuizAssignments)
        .where(and(eq(tajweedQuizAssignments.school, SCHOOL), eq(tajweedQuizAssignments.quizId, quizId)));
      if (!assignments.some((row) => coversStudent(row, user.id, mine))) {
        return fail("You can only open a quiz assigned to you", 403);
      }
    }

    const links = await db.select().from(tajweedQuizLinks).where(eq(tajweedQuizLinks.quizId, quizId));
    const items = links.length
      ? await db
          .select()
          .from(tajweedQuizItems)
          .where(inArray(tajweedQuizItems.id, links.map((link) => link.itemId)))
      : [];
    const ordered = links
      .sort((a, b) => a.position - b.position)
      .map((link) => items.find((item) => item.id === link.itemId))
      .filter((item): item is (typeof items)[number] => item !== undefined)
      // Un élève ne reçoit jamais la bonne réponse : elle est retirée ici, pas côté client.
      .map((item) => {
        // L'audio Al-Husary est public : il ne révèle pas la réponse.
        const withAudio = { ...item, audioUrl: itemAudioUrl(item) };
        if (user.role !== "student") return withAudio;
        // V5-6.18 : pour une association, la correction est dans `pairs.correct`.
        // On transmet les paires sans cet index, jamais l'index lui-même.
        const pairs = Array.isArray(item.pairs) ? item.pairs.map((pair) => ({ left: pair.left, right: pair.right })) : null;
        return { ...withAudio, pairs, correctIndex: null, answerText: null, explanation: null };
      });

    // V5-6.18 — Examen chronométré : le départ est enregistré CÔTÉ SERVEUR.
    // Rouvrir la page reprend le temps restant ; il ne redonne pas un délai neuf.
    let exam: { timeLimitSeconds: number; deadlineAt: string | null; remainingSeconds: number | null; serverNow: string } | null = null;
    // Seul l'élève a un chronomètre : un enseignant qui prévisualise ne doit pas
    // consommer une session, ni fausser le temps de qui que ce soit.
    if (quiz.timeLimitSeconds && quiz.timeLimitSeconds > 0 && user.role === "student") {
      const now = new Date();
      const [existing] = await db
        .select()
        .from(aqQuizSessions)
        .where(and(eq(aqQuizSessions.quizId, quizId), eq(aqQuizSessions.studentId, user.id)))
        .limit(1);
      let session = existing;
      if (!session) {
        const [created] = await db
          .insert(aqQuizSessions)
          .values({ quizId, studentId: user.id, startedAt: now, deadlineAt: new Date(now.getTime() + quiz.timeLimitSeconds * 1000) })
          .onConflictDoNothing()
          .returning();
        session = created ?? existing;
      }
      exam = {
        timeLimitSeconds: quiz.timeLimitSeconds,
        deadlineAt: session?.deadlineAt ? session.deadlineAt.toISOString() : null,
        // La durée de l'examen borne le compte à rebours : il ne peut pas offrir
        // une seconde de plus que ce qui a été fixé (voir `remainingSeconds`).
        remainingSeconds: remainingSeconds({ deadlineAt: session?.deadlineAt ?? null, now, limitSeconds: quiz.timeLimitSeconds }),
        serverNow: now.toISOString(),
      };
    }

    return Response.json({ quiz, items: ordered, exam });
  }

  if (view === "quizzes") {
    if (!isStaff(user.role)) return fail("Forbidden", 403);
    const quizzes = await db.select().from(tajweedQuizzes).where(eq(tajweedQuizzes.school, SCHOOL)).orderBy(desc(tajweedQuizzes.createdAt));
    const links = quizzes.length
      ? await db.select().from(tajweedQuizLinks).where(inArray(tajweedQuizLinks.quizId, quizzes.map((quiz) => quiz.id)))
      : [];
    const rows = await db.select().from(tajweedQuizAssignments).where(eq(tajweedQuizAssignments.school, SCHOOL));
    const scope = user.role === "admin" ? null : await teacherHalaqaIds(user.id);
    // Qui a créé quoi : sans cela, un enseignant ne peut pas distinguer un
    // questionnaire qu'il a imposé d'un questionnaire imposé par la direction.
    const creators = await db.select({ id: aqUsers.id, role: aqUsers.role, name: aqUsers.name }).from(aqUsers);
    const byId = new Map(creators.map((row) => [row.id, row]));
    return Response.json({
      quizzes: quizzes
        .map((quiz) => {
          const creator = quiz.createdBy ? byId.get(quiz.createdBy) : undefined;
          return {
            ...quiz,
            itemCount: links.filter((link) => link.quizId === quiz.id).length,
            creatorName: creator?.name ?? null,
            imposedByDirection: creator?.role === "admin",
            assignments: rows
              .filter((row) => row.quizId === quiz.id)
              .map((row) => ({ ...row, target: assignmentLabel(row) })),
          };
        })
        // Un enseignant voit ce qui le concerne : ses Halaqas, les élèves qu'il
        // suit, et ce que la direction a imposé à toute l'école.
        .filter((quiz) =>
          quiz.status === "published" &&
          (scope === null ||
            quiz.assignments.some(
              (row) => row.halaqaId === null || (row.halaqaId !== null && scope.includes(row.halaqaId)),
            )),
        ),
    });
  }

  if (view === "my-quizzes") {
    if (user.role !== "student") return fail("Only a student has assigned quizzes", 403);
    const halaqas = await studentHalaqaIds(user.id);
    const rows = await db.select().from(tajweedQuizAssignments).where(eq(tajweedQuizAssignments.school, SCHOOL));
    // Plus de sortie anticipée quand l'élève n'a pas de Halaqa : une imposition
    // « toute l'école » ou nominative doit rester visible même sans Halaqa.
    const mine = rows.filter((row) => coversStudent(row, user.id, halaqas));
    const quizzes = mine.length
      ? await db.select().from(tajweedQuizzes).where(inArray(tajweedQuizzes.id, [...new Set(mine.map((row) => row.quizId))]))
      : [];
    const attempts = await db.select().from(aqQuizAttempts).where(eq(aqQuizAttempts.studentId, user.id));
    return Response.json({
      quizzes: quizzes
        .filter((quiz) => quiz.status === "published")
        .map((quiz) => ({
          quiz,
          dueDate: mine.find((row) => row.quizId === quiz.id)?.dueDate ?? null,
          imposedOn: assignmentLabel(mine.find((row) => row.quizId === quiz.id) ?? { halaqaId: null, studentId: null, halaqaName: null }),
          attempt: attempts.find((attempt) => attempt.quizId === quiz.id) ?? null,
        })),
    });
  }

  if (view === "assignments") {
    if (!isStaff(user.role)) return fail("Forbidden", 403);
    const scope = user.role === "admin" ? null : await teacherHalaqaIds(user.id);
    const rows = await db.select().from(tajweedQuizAssignments).where(eq(tajweedQuizAssignments.school, SCHOOL));
    const visible = scope ? rows.filter((row) => row.halaqaId !== null && scope.includes(row.halaqaId)) : rows;
    return Response.json({ assignments: visible });
  }

  if (view === "attempts") {
    const rows = await db.select().from(aqQuizAttempts).orderBy(desc(aqQuizAttempts.submittedAt));
    if (user.role === "student") {
      return Response.json({ attempts: rows.filter((row) => row.studentId === user.id) });
    }
    if (user.role === "teacher") {
      const ids = new Set(await teacherStudentIds(user.id));
      return Response.json({ attempts: rows.filter((row) => ids.has(row.studentId)) });
    }
    return Response.json({ attempts: rows });
  }

  return fail("Unknown view");
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const user = await viewer();
  if (!user) return fail("Unauthorized", 401);
  if (!quizEnabled()) return fail("Quizzes are disabled on this installation", 403);
  const action = String(body.action ?? "");

  // ── 1. Semis de la banque (direction uniquement : c'est une écriture de masse) ──
  if (action === "seed") {
    if (user.role !== "admin") return fail("Only the school management can seed the bank", 403);
    const total = await ensureQuizBank();
    return Response.json({ total });
  }

  // ── 2. L'enseignant propose un item ; la direction publie ────────────────
  if (action === "propose" || action === "approve" || action === "archive") {
    const itemId = Number(body.itemId);
    if (!Number.isSafeInteger(itemId)) return fail("Invalid item");
    const [item] = await db.select().from(tajweedQuizItems).where(eq(tajweedQuizItems.id, itemId)).limit(1);
    if (!item) return fail("Item not found", 404);

    if (action === "propose") {
      if (!isStaff(user.role)) return fail("Forbidden", 403);
      // Un enseignant propose ; un administrateur peut aussi publier directement.
      const status = user.role === "admin" ? "approved" : "proposed";
      const [updated] = await db
        .update(tajweedQuizItems)
        .set({
          status,
          proposedBy: user.id,
          approvedBy: user.role === "admin" ? user.id : null,
          publishedBy: user.role === "admin" ? user.id : null,
          publishedAt: user.role === "admin" ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(tajweedQuizItems.id, itemId))
        .returning();
      return Response.json({ item: updated });
    }

    if (action === "approve") {
      if (user.role !== "admin") return fail("Only the school management can publish an item", 403);
      if (item.status === "draft") return fail("An item must be proposed by a teacher before publication", 409);
      const [updated] = await db
        .update(tajweedQuizItems)
        .set({ status: "approved", approvedBy: user.id, publishedBy: user.id, publishedAt: new Date(), updatedAt: new Date() })
        .where(eq(tajweedQuizItems.id, itemId))
        .returning();
      return Response.json({ item: updated });
    }

    if (user.role !== "admin") return fail("Only the school management can archive an item", 403);
    const [archived] = await db
      .update(tajweedQuizItems)
      .set({ status: "archived", updatedAt: new Date() })
      .where(eq(tajweedQuizItems.id, itemId))
      .returning();
    return Response.json({ item: archived });
  }

  // ── 2 bis. En lot : la direction publie tout, l'enseignant propose tout ──
  //
  // Demande du client (2026-11-26) : « proposer toutes les questions d'un seul
  // coup ». 140 items un par un, c'est 140 gestes — personne ne le fait. La règle
  // à deux temps ne change pas : un enseignant PROPOSE, la direction PUBLIE.
  if (action === "bulk-propose") {
    if (!isStaff(user.role)) return fail("Forbidden", 403);
    const isAdmin = user.role === "admin";
    const from = isAdmin ? ["draft", "proposed"] : ["draft"];
    const drafts = (await listQuizItems(from as ("draft" | "proposed")[])).filter((item) => item.segment === "adult");
    if (!drafts.length) {
      return Response.json({ updated: 0, status: isAdmin ? "approved" : "proposed", message: "Rien à traiter." });
    }
    const ids = drafts.map((item) => item.id);
    const nextStatus = isAdmin ? "approved" : "proposed";
    const [updated] = await db
      .update(tajweedQuizItems)
      .set({
        status: nextStatus,
        proposedBy: sql`coalesce(${tajweedQuizItems.proposedBy}, ${user.id})`,
        approvedBy: isAdmin ? user.id : null,
        publishedBy: isAdmin ? user.id : null,
        publishedAt: isAdmin ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(inArray(tajweedQuizItems.id, ids))
      .returning({ id: tajweedQuizItems.id });
    return Response.json({ updated: updated ? ids.length : 0, status: nextStatus });
  }

  // ── 3. Création d'un questionnaire à partir d'items PUBLIÉS ──────────────
  if (action === "create-quiz") {
    if (!isStaff(user.role)) return fail("Forbidden", 403);
    const count = Math.max(5, Math.min(25, Number(body.count) || 10));
    const rules = Array.isArray(body.rules) ? body.rules.map(String) : [];
    const approved = await listQuizItems(["approved"]);
    if (!approved.length) return fail("No published item yet: ask the school management to publish items first", 409);

    const chosen = selectQuizItems(
      approved.map((item) => ({
        signature: item.signature,
        format: item.format as never,
        rule: item.rule,
        variant: item.variant,
        topicSlug: item.topicSlug,
        difficulty: item.difficulty as 1 | 2 | 3,
        prompt: item.prompt,
        options: item.options,
        correctIndex: item.correctIndex,
        answerText: item.answerText ?? null,
        explanation: item.explanation,
        surah: item.surah,
        ayah: item.ayah,
        globalAyah: item.globalAyah,
        quranicWord: item.quranicWord,
        letter: item.letter,
        mora: item.mora,
      })),
      { count, rules },
    );
    if (!chosen.length) return fail("No published item matches these rules", 409);

    const title = String(body.title ?? "").trim().slice(0, 120) || `Questionnaire ${aqToday()}`;
    // V5-6.18 — durée facultative : 0 ou absente = questionnaire libre.
    const timeLimit = checkTimeLimit(body.timeLimitSeconds);
    if (!timeLimit.ok) return fail(timeLimit.message, 400);
    const [quiz] = await db
      .insert(tajweedQuizzes)
      .values({
        school: SCHOOL,
        title,
        segment: "adult",
        ruleFilter: { rules },
        status: "published",
        createdBy: user.id,
        timeLimitSeconds: timeLimit.seconds > 0 ? timeLimit.seconds : null,
      })
      .returning();

    const ids = chosen.map((item) => item.signature);
    const rows = await db
      .select({ id: tajweedQuizItems.id, signature: tajweedQuizItems.signature })
      .from(tajweedQuizItems)
      .where(inArray(tajweedQuizItems.signature, ids));
    await db.insert(tajweedQuizLinks).values(
      chosen.map((item, index) => ({
        quizId: quiz.id,
        itemId: rows.find((row) => row.signature === item.signature)!.id,
        position: index,
      })),
    );
    // Créer ET imposer en un seul geste : c'est le chemin normal de la direction,
    // et c'est ce qui manquait — publier des questions ne les rend visibles à
    // personne tant qu'aucun questionnaire ne les porte et que personne ne les impose.
    const imposeTo = String(body.imposeTo ?? "");
    let assignment = null;
    if (imposeTo === "school") {
      if (user.role !== "admin") return fail("Only the school management can impose on the whole school", 403);
      const [row] = await db
        .insert(tajweedQuizAssignments)
        .values({ school: SCHOOL, quizId: quiz.id, halaqaId: null, halaqaName: null, studentId: null, teacherId: user.id, dueDate: null, note: null })
        .returning();
      assignment = row;
    } else if (imposeTo) {
      const halaqaId = Number(imposeTo);
      if (!Number.isSafeInteger(halaqaId)) return fail("Invalid Halaqa");
      if (user.role === "teacher") {
        const mine = await teacherHalaqaIds(user.id);
        if (!mine.includes(halaqaId)) return fail("You can only assign a quiz to your own Halaqa", 403);
      }
      const [halaqa] = await db.select().from(aqHalaqas).where(eq(aqHalaqas.id, halaqaId)).limit(1);
      if (!halaqa) return fail("Halaqa not found", 404);
      const [row] = await db
        .insert(tajweedQuizAssignments)
        .values({ school: SCHOOL, quizId: quiz.id, halaqaId, halaqaName: halaqa.name, studentId: null, teacherId: user.id, dueDate: null, note: null })
        .returning();
      assignment = row;
    }

    return Response.json({ quiz, items: chosen.length, assignment }, { status: 201 });
  }

  // ── 4. L'enseignant impose le questionnaire à une Halaqa ────────────────
  if (action === "assign") {
    if (!isStaff(user.role)) return fail("Forbidden", 403);
    const quizId = Number(body.quizId);
    if (!Number.isSafeInteger(quizId)) return fail("Invalid quiz");
    const [quiz] = await db.select().from(tajweedQuizzes).where(eq(tajweedQuizzes.id, quizId)).limit(1);
    if (!quiz) return fail("Quiz not found", 404);

    const scope = String(body.scope ?? "");
    const dueDate = body.dueDate ? String(body.dueDate).slice(0, 10) : null;
    const note = body.note ? String(body.note).slice(0, 500) : null;

    // « Toute l'école » : réservé à la direction. Un enseignant n'impose qu'à ses
    // propres Halaqas — la règle d'isolation par Halaqa ne bouge pas.
    if (scope === "school") {
      if (user.role !== "admin") return fail("Only the school management can impose on the whole school", 403);
      const [assignment] = await db
        .insert(tajweedQuizAssignments)
        .values({ school: SCHOOL, quizId, halaqaId: null, halaqaName: null, studentId: null, teacherId: user.id, dueDate, note })
        .returning();
      return Response.json({ assignment }, { status: 201 });
    }

    // Plusieurs élèves nommés (V5-6.14) : un rattrapage ne vise pas toujours une
    // Halaqa entière. Chaque élève reçoit SA ligne d'imposition, ce qui permet de
    // suivre qui a rendu quoi, et de retirer l'imposition à un seul élève.
    const rawIds = Array.isArray(body.studentIds) ? body.studentIds : [];
    if (rawIds.length) {
      const studentIds = [...new Set(rawIds.map((value: unknown) => Number(value)))];
      if (studentIds.length > 200) return fail("Too many students in one assignment (200 max)");
      if (studentIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) return fail("Invalid student");
      if (user.role === "teacher") {
        const mine = await teacherStudentIds(user.id);
        const outside = studentIds.filter((id) => !mine.includes(id));
        if (outside.length) return fail(`These students are not in your Halaqas: ${outside.join(", ")}`, 403);
      }
      const existing = await db
        .select({ studentId: tajweedQuizAssignments.studentId })
        .from(tajweedQuizAssignments)
        .where(and(eq(tajweedQuizAssignments.quizId, quizId), inArray(tajweedQuizAssignments.studentId, studentIds)));
      const already = new Set(existing.map((row) => row.studentId).filter((id): id is number => id !== null));
      const targets = studentIds.filter((id) => !already.has(id));
      if (!targets.length) {
        return Response.json({ assignments: [], created: 0, skipped: studentIds.length }, { status: 200 });
      }
      const rows = await db
        .insert(tajweedQuizAssignments)
        .values(
          targets.map((studentId) => ({
            school: SCHOOL,
            quizId,
            halaqaId: null,
            halaqaName: null,
            studentId,
            teacherId: user.id,
            dueDate,
            note,
          })),
        )
        .returning();
      return Response.json({ assignments: rows, created: rows.length, skipped: studentIds.length - rows.length }, { status: 201 });
    }

    // Élève nommé : utile pour un rattrapage, sans créer une Halaqa d'une personne.
    const studentId = body.studentId === undefined || body.studentId === null ? null : Number(body.studentId);
    if (studentId !== null) {
      if (!Number.isSafeInteger(studentId)) return fail("Invalid student");
      if (user.role === "teacher") {
        const ids = await teacherStudentIds(user.id);
        if (!ids.includes(studentId)) return fail("This student is not in your Halaqa", 403);
      }
      const [assignment] = await db
        .insert(tajweedQuizAssignments)
        .values({ school: SCHOOL, quizId, halaqaId: null, halaqaName: null, studentId, teacherId: user.id, dueDate, note })
        .returning();
      return Response.json({ assignment }, { status: 201 });
    }

    const halaqaId = Number(body.halaqaId);
    if (!Number.isSafeInteger(halaqaId)) return fail("Invalid Halaqa: give a Halaqa, a student, or scope=school");
    const [halaqa] = await db.select().from(aqHalaqas).where(eq(aqHalaqas.id, halaqaId)).limit(1);
    if (!halaqa) return fail("Halaqa not found", 404);
    if (user.role === "teacher") {
      const mine = await teacherHalaqaIds(user.id);
      if (!mine.includes(halaqaId)) return fail("You can only assign a quiz to your own Halaqa", 403);
    }
    const [assignment] = await db
      .insert(tajweedQuizAssignments)
      .values({ school: SCHOOL, quizId, halaqaId, halaqaName: halaqa.name, teacherId: user.id, dueDate, note })
      .returning();
    return Response.json({ assignment }, { status: 201 });
  }

  // ── 5. Passation : l'élève soumet ses réponses ───────────────────────────
  if (action === "submit-attempt") {
    if (user.role !== "student") return fail("Only a student can submit an attempt", 403);
    const quizId = Number(body.quizId);
    const [quiz] = await db.select().from(tajweedQuizzes).where(eq(tajweedQuizzes.id, quizId)).limit(1);
    if (!quiz || quiz.status !== "published") return fail("Quiz not available", 404);

    const assigned = await db
      .select()
      .from(tajweedQuizAssignments)
      .where(and(eq(tajweedQuizAssignments.school, SCHOOL), eq(tajweedQuizAssignments.quizId, quizId)));
    const myHalaqas = await studentHalaqaIds(user.id);
    if (!assigned.some((row) => coversStudent(row, user.id, myHalaqas))) {
      return fail("This quiz has not been assigned to you", 403);
    }

    const links = await db.select().from(tajweedQuizLinks).where(eq(tajweedQuizLinks.quizId, quizId));
    const itemIds = links.map((link) => link.itemId);
    if (!itemIds.length) return fail("Empty quiz", 409);

    const raw = Array.isArray(body.answers) ? (body.answers as Record<string, unknown>[]) : [];
    const answers: AttemptAnswer[] = raw
      .map((entry) => ({
        itemId: Number(entry.itemId),
        choice: entry.choice === null || entry.choice === undefined ? null : Number(entry.choice),
        text: entry.text ? String(entry.text).slice(0, 2000) : undefined,
        // V5-6.18 — association : une case par paire de gauche, `null` si vide.
        pairs: Array.isArray(entry.pairs)
          ? (entry.pairs as unknown[]).map((value) => (value === null || value === undefined ? null : Number(value)))
              .map((value) => (value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null))
          : undefined,
      }))
      .filter((entry) => Number.isSafeInteger(entry.itemId) && itemIds.includes(entry.itemId));

    // La correction a besoin des paires : `scoreAttempt` ne reçoit que ce qui est
    // strictement nécessaire, jamais le texte de l'élève.
    const scoringItems = await db
      .select({ id: tajweedQuizItems.id, correctIndex: tajweedQuizItems.correctIndex, pairs: tajweedQuizItems.pairs })
      .from(tajweedQuizItems)
      .where(inArray(tajweedQuizItems.id, itemIds));
    const result = scoreAttempt(
      scoringItems.map((item) => ({ id: item.id, correctIndex: item.correctIndex, pairs: item.pairs })),
      answers,
    );

    // V5-6.18 — chronométrage : la copie est TOUJOURS conservée ; le dépassement
    // est signalé, jamais puni d'une perte de travail.
    const now = new Date();
    const [session] = await db
      .select()
      .from(aqQuizSessions)
      .where(and(eq(aqQuizSessions.quizId, quizId), eq(aqQuizSessions.studentId, user.id)))
      .limit(1);
    const timing = evaluateExamTiming({
      startedAt: session?.startedAt ?? null,
      submittedAt: now,
      limitSeconds: quiz.timeLimitSeconds ?? 0,
    });

    const halaqas = await studentHalaqaIds(user.id);
    const [attempt] = await db
      .insert(aqQuizAttempts)
      .values({
        quizId,
        studentId: user.id,
        halaqaId: halaqas[0] ?? null,
        answers,
        answersCount: result.answersCount,
        score: result.score,
        maxScore: result.maxScore,
        openPending: result.openPending,
        status: "submitted",
        durationSeconds: timing.durationSeconds,
        timedOut: timing.timedOut,
      })
      .returning();

    if (session) {
      await db.update(aqQuizSessions).set({ submittedAt: now }).where(eq(aqQuizSessions.id, session.id));
    } else if (quiz.timeLimitSeconds) {
      // Oubli de session (page ouverte avant la mise à jour) : on horodate le
      // départ à l'envoi plutôt que de perdre le travail de l'élève.
      await db
        .insert(aqQuizSessions)
        .values({ quizId, studentId: user.id, startedAt: now, submittedAt: now, deadlineAt: new Date(now.getTime() + quiz.timeLimitSeconds * 1000) })
        .onConflictDoNothing();
    }

    return Response.json({ attempt, timedOut: timing.timedOut, notice: timingMessage(timing) }, { status: 201 });
  }

  // ── 6. L'enseignant corrige les réponses libres ──────────────────────────
  if (action === "review-attempt") {
    if (!isStaff(user.role)) return fail("Forbidden", 403);
    const attemptId = Number(body.attemptId);
    const [attempt] = await db.select().from(aqQuizAttempts).where(eq(aqQuizAttempts.id, attemptId)).limit(1);
    if (!attempt) return fail("Attempt not found", 404);
    if (user.role === "teacher") {
      const ids = await teacherStudentIds(user.id);
      if (!ids.includes(attempt.studentId)) return fail("This student is not in your Halaqa", 403);
    }
    const extra = Math.max(0, Math.min(20, Number(body.score) || 0));
    const [updated] = await db
      .update(aqQuizAttempts)
      .set({
        status: "reviewed",
        reviewedBy: user.id,
        reviewedAt: new Date(),
        teacherNote: body.note ? String(body.note).slice(0, 1000) : null,
        // Les réponses ouvertes ajoutent des points au score, sans jamais en retirer.
        score: attempt.score + extra,
        openPending: 0,
      })
      .where(eq(aqQuizAttempts.id, attemptId))
      .returning();
    return Response.json({ attempt: updated });
  }

  return fail("Unknown action");
}
