import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

/**
 * V5-6.40 — Le dossier d'un élève, sur la vraie base.
 *
 * Ce que ces tests protègent, et qu'un test de rendu HTML ne dirait pas :
 *  1. les totaux du dossier sont ceux de la finance — une écriture **annulée**
 *     n'est ni reçue ni due, même si elle est récente ;
 *  2. les justificatifs du lot 6.37 sont comptés **par écriture** (le nombre
 *     affiché à côté des frais) ;
 *  3. l'historique administratif remonte bien les événements qui concernent cet
 *     élève, y compris ceux dont l'identifiant est dans les métadonnées ;
 *  4. la fenêtre de lecture (90 jours) laisse dehors les lignes plus anciennes ;
 *  5. un identifiant inconnu renvoie `null` — la page affiche « introuvable »
 *     au lieu de planter.
 */
const { loadStudentDossier } = await import("@/lib/student-dossier-data");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;
let studentId: number;
const SINCE = "2026-09-01";

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM students WHERE admission_no = 'V540'`);
  const { rows } = await pg.query(
    `INSERT INTO students (admission_no, name, age, level, status, gender, joined_at, memorized_pages, guardian_name, guardian_phone, birth_date)
     VALUES ('V540','Élève Dossier', 11, 'Intermediate', 'active', 'female', '2025-09-01', 42, 'Tuteur V540', '514-555-0540', '2014-04-12')
     RETURNING id`,
  );
  studentId = rows[0].id as number;

  // Registre : deux présences, un retard, une absence justifiée, une absence nue.
  for (const [date, status] of [
    ["2026-11-03", "present"],
    ["2026-11-04", "present"],
    ["2026-11-05", "late"],
    ["2026-11-06", "excused"],
    ["2026-11-07", "absent"],
  ] as const) {
    await pg.query(`INSERT INTO attendance (student_id, date, status) VALUES ($1,$2,$3)`, [studentId, date, status]);
  }
  // Hors fenêtre : ne doit pas être comptée.
  await pg.query(`INSERT INTO attendance (student_id, date, status) VALUES ($1,'2026-01-15','absent')`, [studentId]);

  // Frais : un payé, un en attente, un annulé, un exonéré.
  const payments = [
    ["V540-P1", 12000, "paid", "2026-11-10"],
    ["V540-P2", 12000, "pending", "2026-12-10"],
    ["V540-P3", 5000, "pending", "2026-11-15"], // annulé juste après (garde-fou 0018)
    ["V540-P4", 8000, "waived", "2026-11-20"],
  ] as const;
  for (const [receipt, amount, status, dueDate] of payments) {
    await pg.query(
      `INSERT INTO payments (student_id, amount, kind, status, due_date, receipt_no) VALUES ($1,$2,'Tuition',$3,$4,$5)`,
      [studentId, amount, status, dueDate, receipt],
    );
  }
  // Une écriture annulée doit porter sa trace (garde-fou 0018).
  await pg.query(
    `UPDATE payments SET status='cancelled', cancelled_at='2026-11-16', cancelled_by=1, cancel_reason='Doublon du reçu V540-P1.', status_before_cancel='pending' WHERE receipt_no='V540-P3'`,
  );

  // Deux preuves sur le premier frais.
  for (const name of ["recu-novembre.pdf", "capture-interac.png"]) {
    await pg.query(
      `INSERT INTO school_finance_documents (school, kind, entry_id, filename, mime, size, content)
       SELECT 'otrojah','tuition', id, $1, 'application/pdf', 42, '\\x25504446'::bytea FROM payments WHERE receipt_no='V540-P1'`,
      [name],
    );
  }

  // Progression et évaluation.
  await pg.query(`INSERT INTO memorizations (student_id, surah_number, surah_name, from_ayah, to_ayah, page, mastery, next_review) VALUES ($1,2,'Al-Baqara',1,5,3,60,'2026-12-01')`, [studentId]);
  await pg.query(`INSERT INTO memorizations (student_id, surah_number, surah_name, from_ayah, to_ayah, page, mastery, next_review) VALUES ($1,3,'Al-Imran',1,4,2,80,'2026-12-02')`, [studentId]);
  await pg.query(
    `INSERT INTO evaluations (student_id, scheduled_for, status, surah_name, score, comments) VALUES ($1,'2026-11-12','completed','Al-Imran',88,'Belle fluidité')`,
    [studentId],
  );

  // Historique : un événement avec entityId, un avec studentId en métadonnées.
  await pg.query(
    `INSERT INTO school_audit_log (school, actor_user_id, actor_role, action, entity_type, entity_id, reason)
     VALUES ('otrojah', 1, 'admin', 'student.transfer', 'student', $1, 'Changement de classe')`,
    [studentId],
  );
  await pg.query(
    `INSERT INTO school_audit_log (school, actor_user_id, actor_role, action, entity_type, entity_id, metadata)
     VALUES ('otrojah', 1, 'admin', 'attendance.justification.accepted', 'attendance_justification', 999999, $1::jsonb)`,
    [JSON.stringify({ studentId })],
  );
  await pg.query(
    `INSERT INTO school_audit_log (school, actor_user_id, actor_role, action, entity_type, entity_id)
     VALUES ('otrojah', 1, 'admin', 'student.transfer', 'student', 999998)`,
  );
});

afterAll(async () => {
  await pg.query(`DELETE FROM school_audit_log WHERE entity_id = ANY($1::int[]) OR metadata->>'studentId' = $2`, [[studentId, 999998], String(studentId)]);
  await pg.query(`DELETE FROM school_finance_documents WHERE kind='tuition' AND entry_id IN (SELECT id FROM payments WHERE student_id = $1)`, [studentId]);
  await pg.query(`DELETE FROM payments WHERE student_id = $1`, [studentId]);
  await pg.query(`DELETE FROM evaluations WHERE student_id = $1`, [studentId]);
  await pg.query(`DELETE FROM memorizations WHERE student_id = $1`, [studentId]);
  await pg.query(`DELETE FROM attendance WHERE student_id = $1`, [studentId]);
  await pg.query(`DELETE FROM students WHERE id = $1`, [studentId]);
  await pg.end();
});

describe("chargement du dossier", () => {
  it("renvoie null pour un élève inconnu", async () => {
    expect(await loadStudentDossier(9_999_998, { since: SINCE })).toBeNull();
  });

  it("résume l'identité telle qu'elle est en base", async () => {
    const dossier = await loadStudentDossier(studentId, { since: SINCE });
    expect(dossier?.student.name).toBe("Élève Dossier");
    expect(dossier?.student.guardianPhone).toBe("514-555-0540");
    expect(dossier?.student.birthDate).toBe("2014-04-12");
  });

  it("ne compte que la fenêtre de lecture pour les présences", async () => {
    const dossier = await loadStudentDossier(studentId, { since: SINCE });
    expect(dossier?.attendance.total).toBe(5);
    expect(dossier?.attendance.absent).toBe(1);
    expect(dossier?.attendance.excused).toBe(1);
    expect(dossier?.attendance.rate).toBe(60);
  });

  it("applique la comptabilité de l'école : l'annulé n'est ni reçu ni dû", async () => {
    const dossier = await loadStudentDossier(studentId, { since: SINCE });
    expect(dossier?.tuition.received).toBe(12000);
    expect(dossier?.tuition.outstanding).toBe(12000); // le frais en attente seulement
    expect(dossier?.tuition.cancelledAmount).toBe(5000);
    expect(dossier?.tuition.cancelledCount).toBe(1);
    expect(dossier?.tuition.entries).toBe(4);
  });

  it("compte les justificatifs par écriture", async () => {
    const dossier = await loadStudentDossier(studentId, { since: SINCE });
    const counts = [...(dossier?.documentCount.values() ?? [])];
    expect(counts).toHaveLength(1);
    expect(counts[0]).toBe(2);
  });

  it("résume la progression et la dernière évaluation", async () => {
    const dossier = await loadStudentDossier(studentId, { since: SINCE });
    expect(dossier?.progress).toMatchObject({ ranges: 2, pages: 5, averageMastery: 70 });
    expect(dossier?.evaluationRows[0]?.score).toBe(88);
  });

  it("remonte l'historique de cet élève, et seulement le sien", async () => {
    const dossier = await loadStudentDossier(studentId, { since: SINCE });
    const actions = (dossier?.auditRows ?? []).map((row) => row.action);
    expect(actions).toContain("student.transfer");
    expect(actions).toContain("attendance.justification.accepted");
    expect(dossier?.auditRows.some((row) => row.entityId === 999998)).toBe(false);
  });
});
