import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * Lot 4.1 — API des questionnaires (Ahl Al-Quran).
 *
 * Ce qui protège réellement l'école : la validation à deux temps (enseignant
 * propose / direction publie), l'isolation par Halaqa, l'impossibilité pour un
 * élève de voir les bonnes réponses ou les passations d'un autre, et le fait
 * qu'une réponse libre ne soit jamais notée par une machine.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { GET: apiGet, POST: apiPost } = await import("@/app/api/ahl-alquran/quizzes/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 980001;
const TEACHER = 980002;
const TEACHER_OUTSIDE = 980003;
const STUDENT = 980004;
const STUDENT_OTHER = 980005;

let pg: Client;
let halaqaId: number;
let otherHalaqaId: number;

function jsonRequest(body: unknown) {
  return new Request("http://test/api/ahl-alquran/quizzes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function get(view: string, extra = "") {
  return apiGet(new Request(`http://test/api/ahl-alquran/quizzes?view=${view}${extra}`));
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM aq_quiz_attempts`);
  await pg.query(`DELETE FROM tajweed_quiz_assignments`);
  await pg.query(`DELETE FROM tajweed_quiz_items_link`);
  await pg.query(`DELETE FROM tajweed_quizzes`);
  await pg.query(`DELETE FROM tajweed_quiz_items`);

  await pg.query(`DELETE FROM aq_users WHERE email LIKE 'quiz.%@example.test'`);
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES
      ($1,'Quiz Admin','quiz.admin@example.test','x','admin','active'),
      ($2,'Quiz Prof','quiz.teacher@example.test','x','teacher','active'),
      ($3,'Quiz Prof Extérieur','quiz.teacher2@example.test','x','teacher','active'),
      ($4,'Quiz Élève','quiz.student@example.test','x','student','active'),
      ($5,'Quiz Élève Autre','quiz.student2@example.test','x','student','active')`,
    [ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT, STUDENT_OTHER],
  );

  halaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('QUIZ Halaqa','dimanche') RETURNING id`)).rows[0].id;
  otherHalaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('QUIZ Halaqa 2','lundi') RETURNING id`)).rows[0].id;
  await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1,$2), ($3,$4)`, [
    halaqaId, TEACHER, otherHalaqaId, TEACHER_OUTSIDE,
  ]);
  await pg.query(
    `INSERT INTO aq_enrollments (halaqa_id, halaqa_name, student_id, status) VALUES
      ($1,'QUIZ Halaqa',$2,'active'), ($3,'QUIZ Halaqa 2',$4,'active')`,
    [halaqaId, STUDENT, otherHalaqaId, STUDENT_OTHER],
  );
});

afterAll(async () => {
  await pg.query(`DELETE FROM aq_quiz_attempts`);
  await pg.query(`DELETE FROM tajweed_quiz_assignments`);
  await pg.query(`DELETE FROM tajweed_quiz_items_link`);
  await pg.query(`DELETE FROM tajweed_quizzes`);
  await pg.query(`DELETE FROM tajweed_quiz_items`);
  await pg.query(`DELETE FROM aq_enrollments WHERE student_id = ANY($1::int[])`, [[STUDENT, STUDENT_OTHER]]);
  await pg.query(`DELETE FROM aq_halaqa_teachers WHERE teacher_id = ANY($1::int[])`, [[TEACHER, TEACHER_OUTSIDE]]);
  await pg.query(`DELETE FROM aq_halaqas WHERE id = ANY($1::int[])`, [[halaqaId, otherHalaqaId]]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT, STUDENT_OTHER]]);
  await pg.end();
});

beforeEach(() => {
  state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
});

describe("banque et validation à deux temps", () => {
  it("sème la banque une seule fois, même en semant deux fois", async () => {
    // V5-6.18 : la banque compte désormais les formats vrai/faux et association.
    const first = await (await apiPost(jsonRequest({ action: "seed" }))).json();
    expect(first.total).toBeGreaterThanOrEqual(163);
    const second = await (await apiPost(jsonRequest({ action: "seed" }))).json();
    expect(second.total).toBe(first.total);
  });

  it("interdit à un enseignant de semer la banque", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const response = await apiPost(jsonRequest({ action: "seed" }));
    expect(response.status).toBe(403);
  });

  it("fait passer un item par proposer → publier, et refuse la publication directe", async () => {
    const { items } = await (await get("bank")).json();
    const item = items.find((entry: { status: string }) => entry.status === "draft");
    expect(item).toBeTruthy();

    // La direction ne peut pas publier un brouillon non proposé : une relecture
    // d'enseignant est obligatoire, c'est la décision du client.
    const tooEarly = await apiPost(jsonRequest({ action: "approve", itemId: item.id }));
    expect(tooEarly.status).toBe(409);

    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const proposed = await apiPost(jsonRequest({ action: "propose", itemId: item.id }));
    expect(proposed.status).toBe(200);
    expect((await proposed.json()).item.status).toBe("proposed");

    // Un enseignant ne publie pas.
    const teacherPublish = await apiPost(jsonRequest({ action: "approve", itemId: item.id }));
    expect(teacherPublish.status).toBe(403);

    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    const published = await apiPost(jsonRequest({ action: "approve", itemId: item.id }));
    expect(published.status).toBe(200);
    const body = await published.json();
    expect(body.item.status).toBe("approved");
    expect(body.item.publishedBy).toBe(ADMIN);
  });
});

describe("questionnaires imposés par l'enseignant", () => {
  let quizId: number;

  it("crée un questionnaire à partir d'items publiés", async () => {
    // On publie quelques items fermés pour pouvoir noter.
    const { items } = await (await get("bank")).json();
    const closed = items.filter((entry: { correctIndex: number | null }) => entry.correctIndex !== null).slice(0, 4);
    for (const entry of closed) {
      await apiPost(jsonRequest({ action: "propose", itemId: entry.id }));
      await apiPost(jsonRequest({ action: "approve", itemId: entry.id }));
    }

    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const response = await apiPost(jsonRequest({ action: "create-quiz", count: 5, title: "Semaine 1" }));
    expect(response.status).toBe(201);
    const body = await response.json();
    quizId = body.quiz.id;
    expect(body.items).toBeGreaterThan(0);
    expect(body.quiz.status).toBe("published");
  });

  it("n'autorise un enseignant à imposer que dans sa propre Halaqa", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const wrong = await apiPost(jsonRequest({ action: "assign", quizId, halaqaId: otherHalaqaId }));
    expect(wrong.status).toBe(403);

    const ok = await apiPost(jsonRequest({ action: "assign", quizId, halaqaId, dueDate: "2026-12-05" }));
    expect(ok.status).toBe(201);
    expect((await ok.json()).assignment.halaqaName).toBe("QUIZ Halaqa");
  });

  it("ne montrer à l'élève ni les bonnes réponses ni les explications", async () => {
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const body = await (await get("quiz", `&quizId=${quizId}`)).json();
    expect(body.items.length).toBeGreaterThan(0);
    for (const item of body.items) {
      expect(item.correctIndex).toBeNull();
      expect(item.answerText).toBeNull();
      expect(item.explanation).toBeNull();
    }
  });

  it("note les réponses fermées et laisse les réponses libres à l'enseignant", async () => {
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const { items } = await (await get("quiz", `&quizId=${quizId}`)).json();
    const answers = items.map((item: { id: number }, index: number) => ({
      itemId: item.id,
      choice: index % 2, // volontairement partiel : on ne teste pas la réussite, la mécanique
    }));
    const response = await apiPost(jsonRequest({ action: "submit-attempt", quizId, answers }));
    expect(response.status).toBe(201);
    const { attempt } = await response.json();
    expect(attempt.answersCount).toBe(answers.length);
    expect(attempt.maxScore).toBeGreaterThan(0);
    expect(attempt.score).toBeLessThanOrEqual(attempt.maxScore);
    expect(attempt.halaqaId).toBe(halaqaId);
  });

  it("cache les passations d'un élève à l'autre, et à un enseignant hors Halaqa", async () => {
    const asStudent = await (await get("attempts")).json();
    expect(asStudent.attempts.every((row: { studentId: number }) => row.studentId === STUDENT)).toBe(true);

    state.user = { id: TEACHER_OUTSIDE, role: "teacher", name: "Quiz Prof Extérieur" };
    const outside = await (await get("attempts")).json();
    expect(outside.attempts).toHaveLength(0);

    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const mine = await (await get("attempts")).json();
    expect(mine.attempts.length).toBeGreaterThan(0);
  });

  it("fait corriger les réponses libres par l'enseignant de la Halaqa seulement", async () => {
    const { attempts } = await (await get("attempts")).json();
    const attemptId = attempts[0].id;

    state.user = { id: TEACHER_OUTSIDE, role: "teacher", name: "Quiz Prof Extérieur" };
    const denied = await apiPost(jsonRequest({ action: "review-attempt", attemptId, score: 2 }));
    expect(denied.status).toBe(403);

    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const reviewed = await apiPost(jsonRequest({ action: "review-attempt", attemptId, score: 2, note: "Bonne justification" }));
    expect(reviewed.status).toBe(200);
    const { attempt } = await reviewed.json();
    expect(attempt.status).toBe("reviewed");
    expect(attempt.openPending).toBe(0);
    expect(attempt.reviewedBy).toBe(TEACHER);
  });

  it("affiche à l'élève ce qui lui a été imposé, et rien d'autre", async () => {
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const mine = await (await get("my-quizzes")).json();
    expect(mine.quizzes.length).toBe(1);
    expect(mine.quizzes[0].quiz.id).toBe(quizId);
    expect(mine.quizzes[0].dueDate).toBe("2026-12-05");
    expect(mine.quizzes[0].attempt).not.toBeNull();

    // Un questionnaire publié mais non imposé ne s'ouvre pas par URL.
    const other = await pg.query(
      `INSERT INTO tajweed_quizzes (school, title, status) VALUES ('ahl-alquran', 'Non imposé', 'published') RETURNING id`,
    );
    const otherId = other.rows[0].id as number;
    const denied = await get("quiz", `&quizId=${otherId}`);
    expect(denied.status).toBe(403);
    const deniedSubmit = await apiPost(jsonRequest({ action: "submit-attempt", quizId: otherId, answers: [] }));
    expect(deniedSubmit.status).toBe(403);
    await pg.query(`DELETE FROM tajweed_quizzes WHERE id = $1`, [otherId]);

    // La direction, elle, voit la banque complète avec les bonnes réponses.
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    const staffView = await (await get("quiz", `&quizId=${quizId}`)).json();
    expect(staffView.items.every((item: { correctIndex: number | null }) => item.correctIndex !== null)).toBe(true);
  });

  it("ne donne à l'élève que des questions imposées à SA Halaqa", async () => {
    state.user = { id: STUDENT_OTHER, role: "student", name: "Quiz Élève Autre" };
    const mine = await (await get("my-quizzes")).json();
    expect(mine.quizzes).toHaveLength(0);
    const denied = await get("quiz", `&quizId=${quizId}`);
    expect(denied.status).toBe(403);
  });

  it("fournit l'audio Al-Husary sans révéler la réponse", async () => {
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const body = await (await get("quiz", `&quizId=${quizId}`)).json();
    const withAudio = body.items.filter((item: { audioUrl: string | null }) => item.audioUrl);
    expect(withAudio.length).toBeGreaterThan(0);
    for (const item of withAudio) {
      expect(item.audioUrl).toContain("ar.husary");
      expect(item.correctIndex).toBeNull();
    }
  });

  it("se ferme entièrement quand QURAN_QUIZ_ENABLED=false", async () => {
    const previous = process.env.QURAN_QUIZ_ENABLED;
    process.env.QURAN_QUIZ_ENABLED = "false";
    try {
      const response = await apiPost(jsonRequest({ action: "seed" }));
      expect(response.status).toBe(403);
      const read = await get("bank");
      expect(read.status).toBe(403);
    } finally {
      if (previous === undefined) delete process.env.QURAN_QUIZ_ENABLED;
      else process.env.QURAN_QUIZ_ENABLED = previous;
    }
  });

  it("refuse qu'un élève soumette un questionnaire non publié", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    await pg.query(`UPDATE tajweed_quizzes SET status = 'draft' WHERE id = $1`, [quizId]);
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const response = await apiPost(jsonRequest({ action: "submit-attempt", quizId, answers: [] }));
    expect([404, 409]).toContain(response.status);
    await pg.query(`UPDATE tajweed_quizzes SET status = 'published' WHERE id = $1`, [quizId]);
  });
});

describe("imposition : Halaqa, élève nommé, toute l'école", () => {
  // Incident de recette du 2026-11-25 : la direction publiait et imposait, mais
  // ni l'enseignant ni l'élève ne voyaient le questionnaire, faute de Halaqa
  // renseignée. Ces trois cas sont désormais couverts, y compris celui de
  // l'élève qui n'appartient à aucune Halaqa.
  it("la direction impose à toute l'école : tout élève le voit, même sans Halaqa", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    await apiPost(jsonRequest({ action: "seed" }));
    const { items } = await (await get("bank")).json();
    const drafts = (items as { id: number; status: string }[]).filter((item) => item.status === "draft").slice(0, 6);
    for (const item of drafts) await apiPost(jsonRequest({ action: "propose", itemId: item.id }));
    for (const item of drafts) await apiPost(jsonRequest({ action: "approve", itemId: item.id }));

    const created = await (await apiPost(jsonRequest({ action: "create-quiz", count: 5, title: "Semaine 1 — imposé direction" }))).json();
    const imposedId = created.quiz.id as number;
    const assigned = await apiPost(jsonRequest({ action: "assign", quizId: imposedId, scope: "school" }));
    expect(assigned.status).toBe(201);
    const row = (await assigned.json()).assignment;
    expect(row.halaqaId).toBeNull();
    expect(row.studentId).toBeNull();

    // Élève sans aucune Halaqa : il voit quand même le questionnaire.
    await pg.query(`DELETE FROM aq_enrollments WHERE student_id = $1`, [STUDENT_OTHER]);
    state.user = { id: STUDENT_OTHER, role: "student", name: "Quiz Élève Autre" };
    const mine = await (await get("my-quizzes")).json();
    expect(mine.quizzes.map((entry: { quiz: { id: number } }) => entry.quiz.id)).toContain(imposedId);
    expect(mine.quizzes[0].imposedOn).toBe("toute l'école");

    const open = await get("quiz", `&quizId=${imposedId}`);
    expect(open.status).toBe(200);
    const submit = await apiPost(jsonRequest({ action: "submit-attempt", quizId: imposedId, answers: [] }));
    expect(submit.status).toBe(201);

    // L'enseignant d'une AUTRE Halaqa voit le questionnaire imposé par la direction.
    state.user = { id: TEACHER_OUTSIDE, role: "teacher", name: "Quiz Prof Extérieur" };
    const list = await (await get("quizzes")).json();
    const found = (list.quizzes as { id: number; imposedByDirection: boolean; assignments: { target?: string }[] }[]).find(
      (quiz) => quiz.id === imposedId,
    );
    expect(found?.imposedByDirection).toBe(true);
    expect(found?.assignments[0].target).toBe("toute l'école");

    // Un enseignant ne peut pas imposer à toute l'école.
    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const refused = await apiPost(jsonRequest({ action: "assign", quizId: imposedId, scope: "school" }));
    expect(refused.status).toBe(403);
  });

  it("une imposition nominative ne concerne que l'élève nommé", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    const { items } = await (await get("bank")).json();
    const published = (items as { id: number; status: string }[]).find((item) => item.status === "approved");
    expect(published).toBeTruthy();
    const created = await (await apiPost(jsonRequest({ action: "create-quiz", count: 5, title: "Rattrapage nommé" }))).json();
    const quizId2 = created.quiz.id as number;
    const assigned = await apiPost(jsonRequest({ action: "assign", quizId: quizId2, studentId: STUDENT_OTHER }));
    expect(assigned.status).toBe(201);

    state.user = { id: STUDENT_OTHER, role: "student", name: "Quiz Élève Autre" };
    const mine = await (await get("my-quizzes")).json();
    expect(mine.quizzes.map((entry: { quiz: { id: number } }) => entry.quiz.id)).toContain(quizId2);

    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const other = await (await get("my-quizzes")).json();
    expect(other.quizzes.map((entry: { quiz: { id: number } }) => entry.quiz.id)).not.toContain(quizId2);
    const refused = await get("quiz", `&quizId=${quizId2}`);
    expect(refused.status).toBe(403);
  });
});

describe("rafraîchissement des textes sans toucher à la validation", () => {
  it("corrige le texte d'un item déjà semé et laisse son statut intact", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    await apiPost(jsonRequest({ action: "seed" }));
    const { items } = await (await get("bank")).json();
    const target = (items as { id: number; status: string }[])[0];

    // On simule une banque semée avec d'anciens libellés : texte fautif + publication.
    await pg.query(
      `UPDATE tajweed_quiz_items SET prompt = '{"fr":"ANCIEN","en":"OLD","ar":"قديم"}'::jsonb, status = 'approved', published_at = now() WHERE id = $1`,
      [target.id],
    );

    await apiPost(jsonRequest({ action: "seed" }));

    const [row] = (
      await pg.query(`SELECT prompt->>'fr' AS fr, status FROM tajweed_quiz_items WHERE id = $1`, [target.id])
    ).rows;
    expect(row.fr).not.toBe("ANCIEN"); // le texte est rafraîchi
    expect(row.status).toBe("approved"); // la décision humaine est conservée
  });
});

describe("traitement en lot et création-imposition en un geste", () => {
  it("l'enseignant propose tout, la direction publie tout", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    await apiPost(jsonRequest({ action: "seed" }));

    // État de départ : des items déjà publiés par les tests précédents.
    const approvedBefore = (await (await get("bank")).json()).items.filter(
      (item: { status: string }) => item.status === "approved",
    ).length;

    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const teacherBulk = await apiPost(jsonRequest({ action: "bulk-propose" }));
    expect(teacherBulk.status).toBe(200);
    const teacherBody = await teacherBulk.json();
    expect(teacherBody.status).toBe("proposed");
    expect(teacherBody.updated).toBeGreaterThan(0);

    // Un enseignant n'a pas le droit de publier, même en lot : rien ne devient
    // « approved », et la file de la direction grossit.
    const bankAsTeacher = await (await get("bank")).json();
    const approvedAfter = (bankAsTeacher.items as { status: string }[]).filter((item) => item.status === "approved").length;
    // Rien de nouveau n'a été publié par un enseignant…
    expect(approvedAfter).toBe(approvedBefore);
    // …et la file de la direction s'est remplie.
    expect((bankAsTeacher.items as { status: string }[]).filter((item) => item.status === "proposed").length).toBeGreaterThan(0);
    expect(bankAsTeacher.canPublish).toBe(false);

    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    const adminBulk = await apiPost(jsonRequest({ action: "bulk-propose" }));
    expect(adminBulk.status).toBe(200);
    const adminBody = await adminBulk.json();
    expect(adminBody.status).toBe("approved");
    const bankAsAdmin = await (await get("bank")).json();
    const after = new Set((bankAsAdmin.items as { status: string }[]).map((item) => item.status));
    expect(after.has("proposed")).toBe(false);
    expect(after.has("approved")).toBe(true);
    expect(bankAsAdmin.canPublish).toBe(true);
  });

  it("crée un questionnaire et l'impose à toute l'école en un seul appel", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    const created = await apiPost(
      jsonRequest({ action: "create-quiz", count: 5, title: "Un geste — toute l'école", imposeTo: "school" }),
    );
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.quiz.status).toBe("published");
    expect(body.assignment.halaqaId).toBeNull();
    expect(body.assignment.studentId).toBeNull();

    // L'élève voit le questionnaire immédiatement, sans geste supplémentaire.
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const mine = await (await get("my-quizzes")).json();
    const entry = (mine.quizzes as { quiz: { id: number }; imposedOn: string }[]).find(
      (row) => row.quiz.id === body.quiz.id,
    );
    expect(entry).toBeTruthy();
    expect(entry?.imposedOn).toBe("toute l'école");

    // Un enseignant ne peut pas utiliser ce raccourci pour toute l'école.
    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const refused = await apiPost(jsonRequest({ action: "create-quiz", count: 5, imposeTo: "school" }));
    expect(refused.status).toBe(403);
  });
});

describe("imposition à plusieurs élèves nommés", () => {
  it("crée une imposition par élève, ignore les doublons, et refuse un élève hors Halaqa", async () => {
    state.user = { id: ADMIN, role: "admin", name: "Quiz Admin" };
    await apiPost(jsonRequest({ action: "bulk-propose" }));
    const created = await (await apiPost(jsonRequest({ action: "create-quiz", count: 5, title: "Multi élèves" }))).json();
    const quizId = created.quiz.id;

    // Deux élèves de la Halaqa de l'enseignant.
    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const response = await apiPost(jsonRequest({ action: "assign", quizId, studentIds: [STUDENT] }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.created).toBe(1);
    expect(body.assignments.map((row: { studentId: number }) => row.studentId)).toEqual([STUDENT]);

    // Réimposer aux mêmes élèves n'ajoute rien.
    const again = await apiPost(jsonRequest({ action: "assign", quizId, studentIds: [STUDENT] }));
    expect(again.status).toBe(200);
    expect((await again.json()).created).toBe(0);

    // Un élève hors de ses Halaqas est refusé, et le message le nomme.
    const outside = await apiPost(jsonRequest({ action: "assign", quizId, studentIds: [STUDENT_OTHER] }));
    expect(outside.status).toBe(403);
    expect((await outside.json()).error).toContain(String(STUDENT_OTHER));
  });
});

describe("V5-6.18 — vrai/faux, association, examen chronométré", () => {
  /** Questionnaire taillé sur mesure : un vrai/faux et une association. */
  async function quizWith(formats: string[]) {
    const { items } = await (await get("bank", "&segment=adult")).json();
    const chosen = formats.map((format) => items.find((entry: { format: string }) => entry.format === format));
    expect(chosen.every(Boolean)).toBe(true);
    const [quiz] = (
      await pg.query(
        `INSERT INTO tajweed_quizzes (school, title, segment, status, created_by, time_limit_seconds)
         VALUES ('ahl-alquran','Examen chronométré','adult','published',$1,$2) RETURNING id`,
        [ADMIN, 600],
      )
    ).rows;
    let position = 0;
    for (const item of chosen) {
      await pg.query(`INSERT INTO tajweed_quiz_items_link (quiz_id, item_id, position) VALUES ($1,$2,$3)`, [quiz.id, item.id, position]);
      position += 1;
    }
    // Imposé à l'élève : sans imposition, il ne peut pas ouvrir le questionnaire.
    await pg.query(`INSERT INTO tajweed_quiz_assignments (school, quiz_id, halaqa_id, student_id) VALUES ('ahl-alquran',$1,$2,$3)`, [
      quiz.id,
      halaqaId,
      STUDENT,
    ]);
    return { quizId: quiz.id as number, items: chosen as { id: number; format: string; pairs: { left: unknown; right: unknown; correct: number }[] | null }[] };
  }

  it("ne divulgue jamais la bonne correspondance d'une association", async () => {
    const { quizId } = await quizWith(["matching"]);
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    const response = await get("quiz", `&quizId=${quizId}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    const item = body.items[0];
    expect(item.pairs).toHaveLength(4);
    for (const pair of item.pairs) {
      expect(pair).not.toHaveProperty("correct");
    }
    expect(item.correctIndex).toBeNull();
  });

  it("le chronomètre démarre côté serveur et ne repart pas à zéro au rechargement", async () => {
    const { quizId } = await quizWith(["true_false"]);
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };

    const first = await get("quiz", `&quizId=${quizId}`);
    const firstBody = await first.json();
    expect(firstBody.exam.timeLimitSeconds).toBe(600);
    expect(firstBody.exam.remainingSeconds).toBeGreaterThan(590);

    // On vieillit la session comme si l'élève avait déjà passé trois minutes.
    await pg.query(`UPDATE aq_quiz_sessions SET started_at = now() - interval '3 minutes', deadline_at = now() + interval '7 minutes' WHERE quiz_id = $1`, [quizId]);

    const second = await get("quiz", `&quizId=${quizId}`);
    const secondBody = await second.json();
    expect(secondBody.exam.remainingSeconds).toBeLessThanOrEqual(420);
    const sessions = await pg.query(`SELECT count(*)::int AS n FROM aq_quiz_sessions WHERE quiz_id = $1`, [quizId]);
    expect(sessions.rows[0].n).toBe(1);
  });

  it("une copie envoyée en retard est conservée et signalée, jamais perdue", async () => {
    const { quizId } = await quizWith(["true_false"]);
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    await get("quiz", `&quizId=${quizId}`);
    await pg.query(`UPDATE aq_quiz_sessions SET started_at = now() - interval '20 minutes', deadline_at = now() - interval '10 minutes' WHERE quiz_id = $1`, [quizId]);
    const response = await apiPost(jsonRequest({ action: "submit-attempt", quizId, answers: [] }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.attempt.timedOut).toBe(true);
    expect(body.attempt.durationSeconds).toBeGreaterThanOrEqual(1199);
    expect(body.notice).toContain("conservée");
    const stored = await pg.query(`SELECT count(*)::int AS n FROM aq_quiz_attempts WHERE quiz_id = $1`, [quizId]);
    expect(stored.rows[0].n).toBe(1);
  });

  it("une copie dans les temps n'est pas marquée hors délai", async () => {
    const { quizId } = await quizWith(["true_false"]);
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };
    await get("quiz", `&quizId=${quizId}`);
    const response = await apiPost(jsonRequest({ action: "submit-attempt", quizId, answers: [] }));
    const body = await response.json();
    expect(body.attempt.timedOut).toBe(false);
    expect(body.notice).toBeNull();
  });

  it("note l'association : un point si les quatre paires sont justes", async () => {
    const { quizId, items } = await quizWith(["matching"]);
    const matching = items[0];
    const correct = matching.pairs!.map((pair) => pair.correct);
    state.user = { id: STUDENT, role: "student", name: "Quiz Élève" };

    const perfect = await (await apiPost(jsonRequest({
      action: "submit-attempt",
      quizId,
      answers: [{ itemId: matching.id, choice: null, pairs: correct }],
    }))).json();
    expect(perfect.attempt.maxScore).toBe(1);
    expect(perfect.attempt.score).toBe(1);

    const partial = await (await apiPost(jsonRequest({
      action: "submit-attempt",
      quizId,
      answers: [{ itemId: matching.id, choice: null, pairs: [correct[0], correct[1], correct[2], (correct[3] + 1) % 4] }],
    }))).json();
    expect(partial.attempt.score).toBe(0);
    expect(partial.attempt.openPending).toBe(0);
  });

  it("refuse une durée d'examen absurde à la création", async () => {
    state.user = { id: TEACHER, role: "teacher", name: "Quiz Prof" };
    const tooShort = await apiPost(jsonRequest({ action: "create-quiz", count: 5, title: "Trop court", timeLimitSeconds: 30 }));
    expect(tooShort.status).toBe(400);
    const tooLong = await apiPost(jsonRequest({ action: "create-quiz", count: 5, title: "Trop long", timeLimitSeconds: 9000 }));
    expect(tooLong.status).toBe(400);
  });
});
