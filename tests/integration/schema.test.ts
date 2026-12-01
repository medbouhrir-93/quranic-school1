import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

const url = process.env.DATABASE_URL!;
const parsed = new URL(url);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let db: Client;

beforeAll(async () => {
  db = new Client(conn);
  await db.connect();
});
afterAll(async () => {
  await db.end();
});

async function columns(table: string) {
  const { rows } = await db.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
    [table],
  );
  return rows.map((r) => r.column_name);
}
async function indexNames(table: string) {
  const { rows } = await db.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename=$1`, [table]);
  return rows.map((r) => r.indexname);
}
async function tableExists(table: string) {
  const { rows } = await db.query(`SELECT to_regclass($1) AS t`, [`public.${table}`]);
  return rows[0].t !== null;
}
async function rejects(sql: string, params: unknown[] = []) {
  try {
    await db.query(sql, params);
    return null;
  } catch (error) {
    return (error as { code?: string; constraint?: string }).code ?? "ERROR";
  }
}

describe("migration 0001 applied on a pre-V5 baseline", () => {
  it("creates the V5 tables", async () => {
    expect(await tableExists("teacher_replacements")).toBe(true);
    expect(await tableExists("school_audit_log")).toBe(true);
  });

  it("adds the attendance governance columns", async () => {
    const cols = await columns("teacher_attendance");
    for (const col of [
      "idempotency_key",
      "declared_by",
      "cancelled_at",
      "cancelled_by",
      "cancel_reason",
      "correction_pending",
      "correction_requested_by",
      "correction_requested_at",
      "correction_reason",
    ]) {
      expect(cols, col).toContain(col);
    }
  });

  it("preserves every pre-V5 attendance column (no data-model break)", async () => {
    const cols = await columns("teacher_attendance");
    for (const col of ["id", "school", "teacher_id", "group_id", "work_date", "duration_minutes", "check_in", "check_out", "status", "reviewed_by", "reviewed_at", "review_note"]) {
      expect(cols, col).toContain(col);
    }
  });

  it("creates the Ahl Al-Quran attendance uniqueness index", async () => {
    const idx = await indexNames("aq_attendance");
    expect(idx).toContain("aq_attendance_halaqa_student_date_unique");
  });

  it("drops inherited uniqueness on teacher_replacements", async () => {
    // Migration 0003 reconciles any (school, group_id, substitute_user_id) unique
    // index or constraint left by an earlier rule or a manual push: only the
    // primary key may stay unique, otherwise legitimate back-to-back windows are
    // rejected with a duplicate-key error.
    const { rows } = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname='public' AND tablename='teacher_replacements' AND indexdef ILIKE '%unique%'
        ORDER BY 1`,
    );
    expect(rows.map((row) => row.indexname)).toEqual(["teacher_replacements_pkey"]);
  });

  it("creates the replacement + idempotency indexes", async () => {
    // V5-2 replaced the "one active row per group/substitute" unique index with
    // window-based overlap checks, so the index list is asserted by capability:
    // a fast calendar lookup and a fast overlap lookup must both exist.
    expect(await indexNames("teacher_replacements")).toEqual(
      expect.arrayContaining(["teacher_replacement_active_window_idx", "teacher_replacement_calendar_idx"]),
    );
    expect(await indexNames("teacher_attendance")).toEqual(
      expect.arrayContaining(["teacher_attendance_idempotency_unique"]),
    );
  });

  it("is re-runnable (idempotent) without error, and 0008 still wins afterwards", async () => {
    const sql = readFileSync(resolve(process.cwd(), "drizzle/0001_v5_school_management.sql"), "utf8");
    await expect(db.query(sql)).resolves.toBeTruthy();
    await expect(db.query(sql)).resolves.toBeTruthy();
    expect(await tableExists("teacher_replacements")).toBe(true);

    // Incident du 2026-11-26 (client, étape 8) : 0001 contient
    //   CREATE UNIQUE INDEX IF NOT EXISTS teacher_replacement_active_unique …
    // et 0008 la supprime. Rejouer 0001 sur la base PARTAGÉE la réinstallait donc
    // au milieu de la campagne. Selon l'ordre d'exécution des fichiers — qui
    // dépend des fichiers présents dans le dépôt — le test de la deuxième fenêtre
    // légitime échouait ensuite en 409 sur un objet que 0008 avait déjà retiré.
    // On remet la base dans l'état de production (0008 appliquée) et on le prouve.
    const windowRule = readFileSync(resolve(process.cwd(), "drizzle/0008_v5_replacement_active_rule.sql"), "utf8");
    await db.query(windowRule);
    // Ceinture et bretelles : 0008 reconnaît les variantes par leurs colonnes, on
    // retire donc AUSSI l'objet exact que 0001 vient de créer (`IF NOT EXISTS` le
    // rend inoffensif s'il n'est plus là). Sans cela, la règle survivait en pleine
    // campagne et le fichier suivant échouait en 409 : c'est ce que le harnais a
    // nommé le 2026-11-26 à l'installation du 6.14.
    await db.query(`DROP INDEX IF EXISTS public.teacher_replacement_active_unique`);
    await db.query(`ALTER TABLE public.teacher_replacements DROP CONSTRAINT IF EXISTS teacher_replacement_active_unique`);
    expect(await indexNames("teacher_replacements")).not.toContain("teacher_replacement_active_unique");
  });
});

describe("database-level guarantees", () => {
  it("rejects a replacement whose window is inverted or empty", async () => {
    const code = await rejects(
      `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, created_by)
       VALUES ('otrojah', 90001, 1, 2, '2026-11-10T00:00:00Z', '2026-11-01T00:00:00Z', 1)`,
    );
    expect(code).toBe("23514");
  });

  it("rejects a teacher replacing themselves", async () => {
    const code = await rejects(
      `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, created_by)
       VALUES ('otrojah', 90002, 5, 5, '2026-11-01T00:00:00Z', '2026-11-10T00:00:00Z', 5)`,
    );
    expect(code).toBe("23514");
  });

  it("rejects an unknown school", async () => {
    const code = await rejects(
      `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, created_by)
       VALUES ('nope', 90003, 1, 2, '2026-11-01T00:00:00Z', '2026-11-10T00:00:00Z', 1)`,
    );
    expect(code).toBe("23514");
  });

  it("accepts several ACTIVE windows for the same trio: the window model is enforced by the API", async () => {
    // Ce test affirmait l'ancienne règle « un seul remplacement actif par
    // (école, groupe, remplaçant) ». La migration 0008 la SUPPRIME : le modèle
    // est celui des fenêtres, et c'est l'API qui refuse un chevauchement
    // (voir tests/integration/replacements-conflicts.test.ts), pas la base.
    //
    // Il ne passait que parce que `schema.test.ts` rejoue 0001 plus haut, et que
    // 0001 recrée `teacher_replacement_active_unique` : la base partagée portait
    // donc une règle que la production n'a plus. C'est exactement ce qui faisait
    // échouer, chez le client, la deuxième fenêtre légitime — selon l'ordre
    // d'exécution des fichiers. Le test vérifie désormais le comportement réel.
    await db.query(`DELETE FROM teacher_replacements WHERE group_id = 90004`);
    const insert = `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, created_by, status)
       VALUES ('otrojah', 90004, 1, 2, $1::timestamptz, $2::timestamptz, 1, $3)`;

    // Deux fenêtres disjointes, toutes deux actives : légitime.
    await db.query(insert, ["2026-11-01T00:00:00Z", "2026-11-10T00:00:00Z", "active"]);
    await db.query(insert, ["2026-12-01T00:00:00Z", "2026-12-10T00:00:00Z", "active"]);
    const { rows } = await db.query(
      `SELECT count(*)::int AS n FROM teacher_replacements WHERE group_id = 90004 AND status = 'active'`,
    );
    expect(rows[0].n).toBe(2);

    // Les lignes historiques restent légales.
    await db.query(insert, ["2026-11-01T00:00:00Z", "2026-11-10T00:00:00Z", "revoked"]);
    await db.query(insert, ["2026-11-01T00:00:00Z", "2026-11-10T00:00:00Z", "expired"]);

    // Ce qui reste garanti par la base : une fenêtre vide ou inversée est refusée.
    expect(
      await rejects(insert, ["2026-11-10T00:00:00Z", "2026-11-01T00:00:00Z", "active"]),
    ).toBe("23514");

    // On ne laisse rien derrière : deux lignes actives du même trio empêcheraient
    // un autre fichier de créer une règle d'unicité pour la mettre à l'épreuve
    // (incident d'ordre d'exécution, 2026-11-26).
    await db.query(`DELETE FROM teacher_replacements WHERE group_id = 90004`);
  });

  it("enforces attendance idempotency keys only when present (partial unique)", async () => {
    await db.query(`DELETE FROM teacher_attendance WHERE school='otrojah' AND teacher_id = 777001`);
    const insert = `INSERT INTO teacher_attendance (school, teacher_id, group_id, work_date, duration_minutes, status, idempotency_key)
      VALUES ('otrojah', 777001, 90005, '2026-11-20', 60, 'pending', $1)`;
    await db.query(insert, ["key-abc"]);
    expect(await rejects(insert, ["key-abc"])).toBe("23505");
    // Multiple NULL keys are legal (declarations without a client key).
    await db.query(insert, [null]);
    await db.query(insert, [null]);
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM teacher_attendance WHERE teacher_id = 777001`);
    expect(rows[0].n).toBe(3);
  });

  it("prevents duplicate Ahl attendance for the same halaqa/student/date", async () => {
    // Real parent rows so the polymorphic FKs are satisfied.
    const halaqa = await db.query(
      `INSERT INTO aq_halaqas (name, schedule) VALUES ('حلقة اختبار', 'lundi') RETURNING id`,
    );
    const halaqaId: number = halaqa.rows[0].id;
    const student = await db.query(
      `INSERT INTO aq_users (name, email, password_hash) VALUES ('طالب اختبار', 'dup-test@example.test', 'x') RETURNING id`,
    );
    const studentId: number = student.rows[0].id;

    const insert = `INSERT INTO aq_attendance (halaqa_id, halaqa_name, student_id, recorded_by, date, status)
      VALUES ($1, 'حلقة اختبار', $2, $2, '2026-11-20', $3)`;
    await db.query(insert, [halaqaId, studentId, "present"]);
    expect(await rejects(insert, [halaqaId, studentId, "absent"])).toBe("23505");
    // The API's upsert keeps exactly one row and updates it in place.
    await db.query(
      `INSERT INTO aq_attendance (halaqa_id, halaqa_name, student_id, recorded_by, date, status)
       VALUES ($1, 'حلقة اختبار', $2, $2, '2026-11-20', 'absent')
       ON CONFLICT (halaqa_id, student_id, date) DO UPDATE SET status = EXCLUDED.status`,
      [halaqaId, studentId],
    );
    const { rows } = await db.query(`SELECT count(*)::int AS n, max(status) AS status FROM aq_attendance WHERE halaqa_id = $1`, [halaqaId]);
    expect(rows[0].n).toBe(1);
    expect(rows[0].status).toBe("absent");
  });

  it("stores before/after audit payloads and defaults metadata", async () => {
    const { rows } = await db.query(
      `INSERT INTO school_audit_log (school, actor_user_id, actor_role, action, entity_type, entity_id, before, after)
       VALUES ('ahl-alquran', 5, 'admin', 'attendance.update', 'aq_attendance', 42, $1, $2)
       RETURNING before, after, metadata, created_at`,
      [JSON.stringify({ status: "present" }), JSON.stringify({ status: "absent" })],
    );
    expect(rows[0].before).toEqual({ status: "present" });
    expect(rows[0].after).toEqual({ status: "absent" });
    expect(rows[0].metadata).toEqual({});
    expect(rows[0].created_at).toBeInstanceOf(Date);
  });

  it("rejects an audit row with an unknown school", async () => {
    const code = await rejects(
      `INSERT INTO school_audit_log (school, actor_role, action, entity_type) VALUES ('other', 'admin', 'x', 'y')`,
    );
    expect(code).toBe("23514");
  });

  it("keeps numeric duration/state constraints sane", async () => {
    const code = await rejects(
      `INSERT INTO teacher_attendance (school, teacher_id, group_id, work_date, duration_minutes, status)
       VALUES ('otrojah', 777002, 90005, '2026-11-20', 0, 'pending')`,
    );
    expect(code).toBe("23514");
  });
});
