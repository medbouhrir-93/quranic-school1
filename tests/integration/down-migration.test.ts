import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

/**
 * Proves the rollback script is safe: it removes ONLY V5 objects and keeps
 * every pre-existing table, row and column (finance and attendance included).
 * Runs on its own scratch database so it can never disturb the other suites.
 */
const SCRATCH = "arena_v5_down_test";

function conn(database: string) {
  const parsed = new URL(process.env.DATABASE_URL!);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
  };
}

const baselinePath = () =>
  process.env.BASELINE_SQL ? resolve(process.env.BASELINE_SQL) : resolve(process.cwd(), "../baseline/drizzle/0000_baseline.sql");

describe("down migration", () => {
  it("drops only V5 objects and preserves legacy data", async () => {
    const admin = new Client(conn("postgres"));
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${SCRATCH}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${SCRATCH}"`);
    await admin.end();

    const db = new Client(conn(SCRATCH));
    await db.connect();
    await db.query(readFileSync(baselinePath(), "utf8"));
    // pg_dump émet `set_config('search_path', '', false)` : on rétablit le schéma
    // par défaut pour que les requêtes non qualifiées des tests fonctionnent.
    await db.query("SET search_path TO public");

    // Parent rows required by the legacy FKs.
    await db.query(
      `INSERT INTO staff (id, user_id, name, email, role, hired_at) VALUES (77, NULL, 'Legacy Teacher', 'legacy@example.test', 'teacher', '2024-01-01')`,
    );
    // Legacy data that must survive: an attendance row and a payroll row.
    await db.query(
      `INSERT INTO teacher_attendance (school, teacher_id, group_id, work_date, duration_minutes, status)
       VALUES ('otrojah', 501, 77, '2026-10-02', 90, 'approved')`,
    );
    await db.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
       VALUES ('otrojah', 77, '2026-10', 1500, 'paid', '2026-10-31')`,
    );

    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0001_v5_school_management.sql"), "utf8"));
    await db.query(`INSERT INTO school_audit_log (school, actor_role, action, entity_type) VALUES ('otrojah','admin','x','y')`);
    await db.query(
      `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, created_by)
       VALUES ('otrojah', 77, 501, 502, now(), now() + interval '5 days', 500)`,
    );

    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0001_v5_school_management.down.sql"), "utf8"));

    const tables = await db.query(
      `SELECT to_regclass('public.teacher_replacements') AS r, to_regclass('public.school_audit_log') AS a`,
    );
    expect(tables.rows[0].r).toBeNull();
    expect(tables.rows[0].a).toBeNull();

    const cols = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='teacher_attendance'`,
    );
    const names = cols.rows.map((r) => r.column_name);
    for (const v5 of ["idempotency_key", "declared_by", "cancelled_at", "correction_pending"]) {
      expect(names, v5).not.toContain(v5);
    }
    for (const legacy of ["school", "teacher_id", "group_id", "work_date", "duration_minutes", "status", "check_in", "check_out"]) {
      expect(names, legacy).toContain(legacy);
    }

    const attendance = await db.query(`SELECT count(*)::int AS n, max(duration_minutes) AS d FROM teacher_attendance`);
    expect(attendance.rows[0].n).toBe(1);
    expect(attendance.rows[0].d).toBe(90);

    const payroll = await db.query(`SELECT count(*)::int AS n, max(status) AS s FROM teacher_payroll`);
    expect(payroll.rows[0].n).toBe(1);
    expect(payroll.rows[0].s).toBe("paid");

    const idx = await db.query(`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname LIKE '%aq_attendance_halaqa_student_date_unique%'`);
    expect(idx.rows).toHaveLength(0);

    await db.end();
  });

  it("rolls back 0002 without losing replacements or audit history", async () => {
    const SCRATCH_2 = "arena_v5_down2_test";
    const admin = new Client(conn("postgres"));
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${SCRATCH_2}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${SCRATCH_2}"`);
    await admin.end();

    const db = new Client(conn(SCRATCH_2));
    await db.connect();
    await db.query(readFileSync(baselinePath(), "utf8"));
    await db.query("SET search_path TO public");
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0001_v5_school_management.sql"), "utf8"));
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0002_v5_audit_conflicts.sql"), "utf8"));
    // 0003 also reconciles inherited uniqueness on teacher_replacements: without
    // it, two non-overlapping active windows (legal since V5-2) are rejected on a
    // database that still carries the V5-1 rule under another name.
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0003_v5_teacher_hours.sql"), "utf8"));
    // V5-6.1: 0003 only recognises the inherited rule when its columns are exactly
    // (school, group_id, substitute_user_id). 0006 removes every remaining variant
    // (e.g. without `school`), which a client database may still carry. The
    // installer applies all migrations, so the scratch database must too.
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0006_v5_replacement_legacy_unique.sql"), "utf8"));
    // V5-6.3: 0006 only recognises variants whose columns are a SUBSET of
    // (group_id, school, substitute_user_id). A legacy rule carrying one extra
    // column, or living outside `public`, survives 0002/0003/0006 — that is the
    // client incident of 2026-11-25. 0008 reconciles by intent (any unique object
    // on (group, substitute) without a time bound), so the scratch database must
    // replay it too, exactly as the installer does.
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0008_v5_replacement_active_rule.sql"), "utf8"));

    // Two ACTIVE windows for the same group/substitute: legal since 0002 (they do
    // not overlap) but forbidden by the V5-1 unique index, which proves the
    // rollback restores the old guarantee only when the data allows it.
    await db.query(
      `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, created_by, overlap_override, overlap_override_reason, overlap_override_by)
       VALUES ('otrojah', 77, 501, 502, '2026-11-01T08:00Z', '2026-11-02T08:00Z', 500, true, 'Team teaching', 500)`,
    );
    await db.query(
      `INSERT INTO teacher_replacements (school, group_id, holder_user_id, substitute_user_id, starts_at, ends_at, created_by)
       VALUES ('otrojah', 77, 501, 502, '2026-11-10T08:00Z', '2026-11-11T08:00Z', 500)`,
    );
    await db.query(`INSERT INTO school_audit_log (school, actor_role, action, entity_type) VALUES ('otrojah','admin','payment.settle','payment')`);

    const before = await db.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname='public'
        AND indexname IN ('teacher_replacement_active_window_idx','teacher_replacement_calendar_idx','school_audit_action_idx')`,
    );
    expect(before.rows).toHaveLength(3);

    // Only the primary key may remain unique on teacher_replacements.
    const uniqueBeforeRollback = await db.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='teacher_replacements'
        AND indexdef ILIKE '%unique%'`,
    );
    expect(uniqueBeforeRollback.rows.map((row: { indexname: string }) => row.indexname)).toEqual(["teacher_replacements_pkey"]);

    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0003_v5_teacher_hours.down.sql"), "utf8"));
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0002_v5_audit_conflicts.down.sql"), "utf8"));

    const cols = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema='public' AND table_name='teacher_replacements' AND column_name LIKE 'overlap_override%'`,
    );
    expect(cols.rows).toHaveLength(0);

    const after = await db.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname='public'
        AND indexname IN ('teacher_replacement_active_window_idx','teacher_replacement_calendar_idx','school_audit_action_idx')`,
    );
    expect(after.rows).toHaveLength(0);

    // Data preserved: both replacements and the audit row survive the rollback.
    const replacements = await db.query(`SELECT count(*)::int AS n FROM teacher_replacements`);
    expect(replacements.rows[0].n).toBe(2);
    const audit = await db.query(`SELECT count(*)::int AS n FROM school_audit_log`);
    expect(audit.rows[0].n).toBe(1);

    // The V5-1 unique index cannot be restored while two active windows exist:
    // the rollback must say so (NOTICE) instead of failing.
    const unique = await db.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname='teacher_replacement_active_unique'`,
    );
    expect(unique.rows).toHaveLength(0);

    await db.end();
  });
});

/**
 * V5-6.24 — le retour arrière de 0014 refuse d'effacer une identité saisie.
 * C'est la règle de la maison : on ne détruit jamais en silence un travail de
 * rentrée (dates de naissance, noms et téléphones de tuteurs).
 */
describe("down migration 0014 — identité de l'élève", () => {
  it("refuse tant qu'une identité existe, puis retire les colonnes et garde l'élève", async () => {
    const SCRATCH = "arena_v5_down14_test";
    const admin = new Client(conn("postgres"));
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${SCRATCH}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${SCRATCH}"`);
    await admin.end();

    const db = new Client(conn(SCRATCH));
    await db.connect();
    await db.query(readFileSync(baselinePath(), "utf8"));
    await db.query("SET search_path TO public");
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0014_v5_student_identity.sql"), "utf8"));

    const columns = async () => {
      const result = await db.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='students'`,
      );
      return result.rows.map((row) => row.column_name);
    };

    // Idempotente : rejouer la migration ne casse rien.
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0014_v5_student_identity.sql"), "utf8"));
    expect(await columns()).toEqual(expect.arrayContaining(["birth_date", "guardian_name", "guardian_phone"]));

    await db.query(
      `INSERT INTO students (admission_no, name, age, gender, level, status, joined_at, birth_date, guardian_name, guardian_phone)
       VALUES ('V524-1', 'V524 Élève', 9, 'female', 'Foundation', 'active', '2026-09-01', '2016-03-04', 'V524 Tutrice', '+1 514 555 0123')`,
    );

    // Sans autorisation explicite, le retour arrière refuse.
    await expect(
      db.query(readFileSync(resolve(process.cwd(), "drizzle/0014_v5_student_identity.down.sql"), "utf8")),
    ).rejects.toThrow(/refusé/i);
    // Le script s'arrête au RAISE : la transaction reste ouverte et annulée, comme
    // le ferait `psql -f` (qui la laisse en erreur jusqu'à la déconnexion).
    await db.query("ROLLBACK");

    // Avec l'autorisation, il retire les trois colonnes et laisse l'élève entier.
    await db.query(readFileSync(resolve(process.cwd(), "drizzle/0014_v5_student_identity.down.sql"), "utf8").replace("BEGIN;", "BEGIN;\nSET LOCAL my.allow_data_loss = '1';"));
    expect(await columns()).not.toEqual(expect.arrayContaining(["birth_date", "guardian_name", "guardian_phone"]));
    const kept = await db.query(`SELECT name, age, gender FROM students WHERE admission_no = 'V524-1'`);
    expect(kept.rows[0]).toMatchObject({ name: "V524 Élève", age: 9, gender: "female" });

    await db.end();
  }, 60_000);
});
