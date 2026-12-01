import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.20 — Plan hebdomadaire Hifz / Muraja'a, au niveau HTTP.
 *
 * Authentification simulée ; autorisation, transactions, audit et objectifs du
 * jour tournent pour de vrai. Ce que ces tests protègent :
 *  - une famille ne voit **rien** tant que la semaine n'est pas publiée ;
 *  - un enseignant hors périmètre ne lit ni n'écrit ;
 *  - une semaine, une seule ligne : replanifier met à jour ;
 *  - publier une semaine déjà publiée est refusé (il faut la clôturer) ;
 *  - marquer une séance faite alimente l'objectif du jour de l'élève.
 */
type Identity = { id: number; role: "admin" | "teacher" | "parent" | "student" } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));

const { GET: weekGet, POST: weekPost } = await import("@/app/api/hifz-week/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
const ADMIN = 970001;
const TEACHER = 970002;
const TEACHER_OUTSIDE = 970003;
const PARENT = 970004;
let staffId: number;
let outsideStaffId: number;
let classId: number;
let otherClassId: number;
let studentId: number;
let otherStudentId: number;

const WEEK = "2026-11-20"; // un vendredi : premier jour de la semaine de l'école

function jsonRequest(body: unknown) {
  return new Request("http://test/api/hifz-week", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const get = (query: string) => weekGet(new Request(`http://test/api/hifz-week?${query}`));

async function seedUser(id: number, role: string) {
  await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
  await pg.query(`INSERT INTO users (id,name,email,password_hash,role) VALUES ($1,$2,$3,'x',$4)`, [id, `V520 ${id}`, `v520.${id}@example.test`, role]);
}

function sessionsOf(count = 5, target = 5) {
  const rows: { dayIndex: number; kind: string; targetAyahs: number; label: string }[] = [];
  for (let day = 0; day < count; day += 1) {
    rows.push({ dayIndex: day, kind: "hifz", targetAyahs: target, label: "Nouvelle mémorisation" });
    rows.push({ dayIndex: day, kind: "murajaa", targetAyahs: target * 2, label: "Muraja'a · J-1 · J-3" });
  }
  return rows;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await seedUser(ADMIN, "admin");
  await seedUser(TEACHER, "teacher");
  await seedUser(TEACHER_OUTSIDE, "teacher");
  await seedUser(PARENT, "parent");
  staffId = (await pg.query(`INSERT INTO staff (user_id,name,email,role,hired_at,status) VALUES ($1,'V520 Titulaire','v520.staff@example.test','teacher','2025-09-01','active') RETURNING id`, [TEACHER])).rows[0].id;
  outsideStaffId = (await pg.query(`INSERT INTO staff (user_id,name,email,role,hired_at,status) VALUES ($1,'V520 Autre','v520.staff2@example.test','teacher','2025-09-01','active') RETURNING id`, [TEACHER_OUTSIDE])).rows[0].id;
  classId = (await pg.query(`INSERT INTO classes (name,teacher_id,level,room,schedule) VALUES ('V520 Classe',$1,'Beginner','S1','samedi') RETURNING id`, [staffId])).rows[0].id;
  otherClassId = (await pg.query(`INSERT INTO classes (name,teacher_id,level,room,schedule) VALUES ('V520 Autre',$1,'Beginner','S2','samedi') RETURNING id`, [outsideStaffId])).rows[0].id;
  studentId = (await pg.query(`INSERT INTO students (admission_no,name,age,class_id,teacher_id,parent_id,status,joined_at) VALUES ('V520-1','V520 Élève',10,$1,$2,$3,'active','2026-09-01') RETURNING id`, [classId, staffId, PARENT])).rows[0].id;
  otherStudentId = (await pg.query(`INSERT INTO students (admission_no,name,age,class_id,teacher_id,status,joined_at) VALUES ('V520-2','V520 Autre Élève',9,$1,$2,'active','2026-09-01') RETURNING id`, [otherClassId, outsideStaffId])).rows[0].id;
  await pg.query(`INSERT INTO learning_plans (student_id,daily_new_ayahs,daily_revision_ayahs,sessions_per_week) VALUES ($1,5,15,5)`, [studentId]);
});

afterAll(async () => {
  await pg.query(`DELETE FROM hifz_week_plans WHERE student_id = ANY($1::int[])`, [[studentId, otherStudentId]]);
  await pg.query(`DELETE FROM daily_goals WHERE student_id = ANY($1::int[])`, [[studentId, otherStudentId]]);
  await pg.query(`DELETE FROM learning_plans WHERE student_id = ANY($1::int[])`, [[studentId, otherStudentId]]);
  await pg.query(`DELETE FROM students WHERE id = ANY($1::int[])`, [[studentId, otherStudentId]]);
  await pg.query(`DELETE FROM classes WHERE id = ANY($1::int[])`, [[classId, otherClassId]]);
  await pg.query(`DELETE FROM staff WHERE id = ANY($1::int[])`, [[staffId, outsideStaffId]]);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, TEACHER_OUTSIDE, PARENT]]);
  await pg.end();
});

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin" };
  await pg.query(`DELETE FROM hifz_week_plans WHERE student_id = ANY($1::int[])`, [[studentId, otherStudentId]]);
  await pg.query(`DELETE FROM daily_goals WHERE student_id = ANY($1::int[])`, [[studentId, otherStudentId]]);
});

describe("lecture de la semaine", () => {
  it("propose une semaine quand rien n'est préparé, sans rien écrire", async () => {
    const response = await get(`studentId=${studentId}&weekStart=${WEEK}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.plan).toBeNull();
    expect(body.proposal).toBeTruthy();
    expect(body.proposal.sessions.filter((row: { kind: string }) => row.kind === "hifz")).toHaveLength(5);
    expect(body.dates).toHaveLength(7);
    const rows = await pg.query(`SELECT count(*)::int AS n FROM hifz_week_plans WHERE student_id = $1`, [studentId]);
    expect(rows.rows[0].n).toBe(0);
  });

  it("ramène une date en milieu de semaine au vendredi", async () => {
    const body = await (await get(`studentId=${studentId}&weekStart=2026-11-25`)).json();
    expect(body.weekStart).toBe(WEEK);
    // Le dernier jour de la semaine est le jeudi 26.
    expect(body.dates[6]).toBe("2026-11-26");
  });

  it("donne le tableau de la classe pour le dimanche soir", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }));
    const body = await (await get(`classId=${classId}&weekStart=${WEEK}`)).json();
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({ studentId, status: "draft" });
    expect(body.rows[0].statusLabel).toContain("Brouillon");
    expect(body.rows[0].progress.total).toBe(10);
  });

  it("refuse un identifiant d'élève absent", async () => {
    const response = await get("weekStart=2026-11-21");
    expect(response.status).toBe(400);
  });
});

describe("brouillon et publication", () => {
  it("enregistre un brouillon, une seule ligne par semaine", async () => {
    const first = await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf(5, 5) }));
    expect(first.status).toBe(201);
    const second = await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf(3, 4) }));
    expect(second.status).toBe(200);
    const plans = await pg.query(`SELECT count(*)::int AS n FROM hifz_week_plans WHERE student_id = $1`, [studentId]);
    expect(plans.rows[0].n).toBe(1);
    const sessions = await pg.query(
      `SELECT count(*)::int AS n, sum(target_ayahs)::int AS total FROM hifz_week_sessions s JOIN hifz_week_plans p ON p.id = s.plan_id WHERE p.student_id = $1 AND s.kind = 'hifz'`,
      [studentId],
    );
    // Le brouillon est réécrit entièrement : 3 jours × 4 versets, pas 5 + 3.
    expect(sessions.rows[0].n).toBe(3);
    expect(sessions.rows[0].total).toBe(12);
  });

  it("refuse un brouillon sans mémorisation", async () => {
    const response = await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf().filter((row) => row.kind === "murajaa") }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("mémorisation");
  });

  it("refuse une date qui n'est pas un vendredi, en donnant le bon", async () => {
    const response = await weekPost(jsonRequest({ action: "save", studentId, weekStart: "2026-11-24", sessions: sessionsOf() }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain(WEEK);
  });

  it("cache le brouillon à la famille et le montre à l'enseignant", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }));

    state.user = { id: PARENT, role: "parent" };
    const family = await (await get(`studentId=${studentId}&weekStart=${WEEK}`)).json();
    expect(family.visible).toBe(false);
    expect(family.plan).toBeNull();
    expect(family.sessions).toHaveLength(0);
    expect(family.proposal).toBeNull();

    state.user = { id: TEACHER, role: "teacher" };
    const teacher = await (await get(`studentId=${studentId}&weekStart=${WEEK}`)).json();
    expect(teacher.visible).toBe(true);
    expect(teacher.plan.status).toBe("draft");
    expect(teacher.sessions).toHaveLength(10);
  });

  it("publie, puis refuse de republier et de réécrire", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }));
    const published = await weekPost(jsonRequest({ action: "publish", studentId, weekStart: WEEK }));
    expect(published.status).toBe(200);
    const plan = (await pg.query(`SELECT status, published_by, published_at, new_ayah_target FROM hifz_week_plans WHERE student_id = $1`, [studentId])).rows[0];
    expect(plan.status).toBe("published");
    expect(plan.published_by).toBe(ADMIN);
    expect(plan.published_at).toBeTruthy();
    expect(plan.new_ayah_target).toBe(25);

    const again = await weekPost(jsonRequest({ action: "publish", studentId, weekStart: WEEK }));
    expect(again.status).toBe(409);

    const rewrite = await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf(3, 3) }));
    expect(rewrite.status).toBe(409);
    expect((await rewrite.json()).error).toContain("clôturez");

    // La famille voit maintenant la semaine, avec ses séances.
    state.user = { id: PARENT, role: "parent" };
    const family = await (await get(`studentId=${studentId}&weekStart=${WEEK}`)).json();
    expect(family.visible).toBe(true);
    expect(family.plan.status).toBe("published");
    expect(family.sessions).toHaveLength(10);
  });

  it("clôture une semaine, qui reste consultable mais ne se réécrit plus", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }));
    await weekPost(jsonRequest({ action: "publish", studentId, weekStart: WEEK }));
    const closed = await weekPost(jsonRequest({ action: "close", studentId, weekStart: WEEK }));
    expect(closed.status).toBe(200);
    const body = await (await get(`studentId=${studentId}&weekStart=${WEEK}`)).json();
    expect(body.plan.status).toBe("closed");
    expect(body.sessions).toHaveLength(10);
    const rewrite = await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }));
    expect(rewrite.status).toBe(409);
    expect((await rewrite.json()).error).toContain("clôturée");
  });
});

describe("séances et objectifs du jour", () => {
  it("marque une séance faite et alimente l'objectif du jour", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf(5, 5) }));
    await weekPost(jsonRequest({ action: "publish", studentId, weekStart: WEEK }));
    const session = (await pg.query(
      `SELECT s.id FROM hifz_week_sessions s JOIN hifz_week_plans p ON p.id = s.plan_id WHERE p.student_id = $1 AND s.kind = 'hifz' AND s.day_index = 0`,
      [studentId],
    )).rows[0];

    const response = await weekPost(jsonRequest({ action: "complete-session", studentId, weekStart: WEEK, sessionId: session.id, status: "done" }));
    expect(response.status).toBe(200);

    // Le jour 0 de la semaine est le vendredi 20 novembre.
    const goal = (await pg.query(`SELECT * FROM daily_goals WHERE student_id = $1 AND date = $2`, [studentId, "2026-11-20"])).rows[0];
    expect(goal).toBeTruthy();
    expect(goal.memorized_completed).toBe(5);

    // Deuxième séance marquée manquée : l'objectif ne bouge pas.
    const murajaa = (await pg.query(
      `SELECT s.id FROM hifz_week_sessions s JOIN hifz_week_plans p ON p.id = s.plan_id WHERE p.student_id = $1 AND s.kind = 'murajaa' AND s.day_index = 1`,
      [studentId],
    )).rows[0];
    await weekPost(jsonRequest({ action: "complete-session", studentId, weekStart: WEEK, sessionId: murajaa.id, status: "missed" }));
    const after = (await pg.query(`SELECT revised_completed FROM daily_goals WHERE student_id = $1 AND date = $2`, [studentId, "2026-11-21"])).rows[0];
    expect(after).toBeUndefined();
    const progress = await (await get(`studentId=${studentId}&weekStart=${WEEK}`)).json();
    expect(progress.progress.done).toBe(1);
    expect(progress.progress.missed).toBe(1);
  });

  it("refuse de valider un jour sans séance", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: [...sessionsOf(), { dayIndex: 6, kind: "rest", targetAyahs: 0, label: "Jour sans séance" }] }));
    const rest = (await pg.query(
      `SELECT s.id FROM hifz_week_sessions s JOIN hifz_week_plans p ON p.id = s.plan_id WHERE p.student_id = $1 AND s.kind = 'rest'`,
      [studentId],
    )).rows[0];
    const response = await weekPost(jsonRequest({ action: "complete-session", studentId, weekStart: WEEK, sessionId: rest.id, status: "done" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("repos");
  });

  it("refuse une séance d'une autre semaine", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }));
    const session = (await pg.query(`SELECT s.id FROM hifz_week_sessions s JOIN hifz_week_plans p ON p.id = s.plan_id WHERE p.student_id = $1 LIMIT 1`, [studentId])).rows[0];
    const response = await weekPost(jsonRequest({ action: "complete-session", studentId, weekStart: "2026-11-27", sessionId: session.id, status: "done" }));
    expect(response.status).toBe(404);
  });
});

describe("périmètre", () => {
  it("refuse une famille qui tente de rédiger la semaine", async () => {
    state.user = { id: PARENT, role: "parent" };
    const response = await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }));
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain("équipe pédagogique");
  });

  it("refuse un enseignant hors périmètre, en lecture comme en écriture", async () => {
    state.user = { id: TEACHER_OUTSIDE, role: "teacher" };
    expect((await get(`studentId=${studentId}&weekStart=${WEEK}`)).status).toBe(403);
    expect((await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf() }))).status).toBe(403);
  });

  it("refuse la vue d'ensemble à une famille", async () => {
    state.user = { id: PARENT, role: "parent" };
    const response = await get(`classId=${classId}&weekStart=${WEEK}`);
    expect(response.status).toBe(403);
  });
});

describe("V5-6.21 — semaine du vendredi, sans repos fixe", () => {
  it("accepte une semaine ancrée sur un vendredi et la refuse sur un samedi", async () => {
    const friday = await weekPost(jsonRequest({ action: "save", studentId, weekStart: "2026-11-20", sessions: sessionsOf() }));
    expect(friday.status).toBe(201);

    // Un samedi n'est plus une ancre : c'est le deuxième jour de la semaine.
    const saturday = await weekPost(jsonRequest({ action: "save", studentId, weekStart: "2026-11-21", sessions: sessionsOf() }));
    expect(saturday.status).toBe(400);
    expect((await saturday.json()).error).toContain("2026-11-20");
  });

  it("travaille les sept jours : sept séances sont acceptées", async () => {
    const seven = await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf(7, 3) }));
    expect(seven.status).toBe(201);
    const body = await (await get(`studentId=${studentId}&weekStart=${WEEK}`)).json();
    expect(body.sessions.filter((session: { kind: string }) => session.kind === "hifz")).toHaveLength(7);
    // Le jeudi (jour 6) est un jour travaillé comme un autre.
    expect(body.sessions.some((session: { dayIndex: number; kind: string }) => session.dayIndex === 6 && session.kind === "hifz")).toBe(true);
  });

  it("donne le bon libellé de jour pour chaque case du calendrier", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf(7, 3) }));
    const body = await (await get(`studentId=${studentId}&weekStart=${WEEK}`)).json();
    const byDay = new Map<number, string>(
      body.sessions.map((session: { dayIndex: number; dayLabel: string }) => [session.dayIndex, session.dayLabel]),
    );
    // Ordre de l'école : vendredi (0) → jeudi (6).
    expect(byDay.get(0)).toBe("Vendredi");
    expect(byDay.get(1)).toBe("Samedi");
    expect(byDay.get(6)).toBe("Jeudi");
  });
});

/**
 * V5-6.23 — la vue du dimanche soir lit la route de classe. L'écran n'écrit
 * rien : ces tests vérifient que ce qu'il affiche existe vraiment côté serveur
 * (statut, libellé, avancement, séances à rattraper) et que la semaine par
 * défaut est bien celle qui commence un vendredi.
 */
describe("V5-6.23 — vue du dimanche soir (route de classe)", () => {
  it("rend une ligne par élève, avec ce que l'écran affiche", async () => {
    const body = await (await get(`classId=${classId}&weekStart=${WEEK}`)).json();
    expect(body.weekStart).toBe(WEEK);
    expect(body.dates).toHaveLength(7);
    expect(body.dates[0]).toBe(WEEK);
    expect(body.dates[6]).toBe("2026-11-26");

    const line = body.rows.find((row: { studentId: number }) => row.studentId === studentId);
    expect(line).toMatchObject({ planId: null, status: null, statusLabel: "Rien de préparé" });
    expect(line.progress).toMatchObject({ total: 0, done: 0, scheduled: 0, ratio: 0 });
    expect(line.pending).toBe(0);
  });

  it("reflète un plan publié, son avancement et les séances à rattraper", async () => {
    await weekPost(jsonRequest({ action: "save", studentId, weekStart: WEEK, sessions: sessionsOf(5, 4) }));
    const draft = await (await get(`classId=${classId}&weekStart=${WEEK}`)).json();
    const draftLine = draft.rows.find((row: { studentId: number }) => row.studentId === studentId);
    expect(draftLine.status).toBe("draft");
    expect(draftLine.statusLabel).toBe("Brouillon — invisible par la famille");
    // Les 5 séances de hifz en amènent d'autres : la route ajoute les révisions
    // espacées. Ce qui compte pour l'écran, c'est qu'il y ait de quoi lire.
    expect(draftLine.progress.total).toBeGreaterThanOrEqual(5);
    expect(draftLine.progress.scheduled).toBe(draftLine.progress.total);

    await weekPost(jsonRequest({ action: "publish", studentId, weekStart: WEEK }));
    const published = await (await get(`classId=${classId}&weekStart=${WEEK}`)).json();
    const line = published.rows.find((row: { studentId: number }) => row.studentId === studentId);
    expect(line.status).toBe("published");
    expect(line.statusLabel).toBe("Publié — visible par la famille");
    expect(line.pending).toBeGreaterThan(0);
  });

  it("ne montre que les élèves de la classe demandée", async () => {
    const body = await (await get(`classId=${otherClassId}&weekStart=${WEEK}`)).json();
    expect(body.rows.map((row: { studentId: number }) => row.studentId)).toEqual([otherStudentId]);
  });

  it("accepte une semaine sans ancre et retombe sur la semaine du vendredi", async () => {
    const body = await (await get(`classId=${classId}`)).json();
    // Sans `weekStart`, la route ancre sur la semaine en cours : toujours un vendredi.
    expect(new Date(`${body.weekStart}T12:00:00Z`).getUTCDay()).toBe(5);
  });
});
