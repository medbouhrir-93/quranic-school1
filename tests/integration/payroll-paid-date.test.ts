import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-6.43 — La base du client, reproduite : `teacher_payroll_paid_date`.
 *
 * Ce test est né d'un échec réel, à l'installation du lot 6.39 chez le client :
 *
 *   new row for relation "teacher_payroll"
 *   violates check constraint "teacher_payroll_paid_date"
 *
 * Deux choses étaient fausses, et les deux sont vérifiées ici :
 *
 *  1. **le test semait une paie « payée » sans date.** Une base qui exige une
 *     date pour une paie payée — ce qui est légitime — refusait la ligne. Le
 *     semeur du lot 6.39 fournit désormais la date ; ce test prouve que la
 *     contrainte est bien là, donc que la correction répond à un fait.
 *  2. **la contrainte, écrite en biconditionnel, interdisait l'annulation.**
 *     Annuler une paie payée conserve sa date (c'est la trace de ce qui a eu
 *     lieu) ; « payé ⇔ daté » refuse alors la ligne « annulée ». La migration
 *     0019 la retourne en implication (« si payé alors daté »), sans rien
 *     supprimer. Ce test applique 0019 pour de vrai puis annule pour de vrai.
 */

type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getCurrentUser: async () => state.user };
});
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { PATCH: change } = await import("@/app/api/admin/finance/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 981701;
const STAFF = 981702;
const CONSTRAINT = "teacher_payroll_paid_date";
let pg: Client;

function patch(body: unknown) {
  return change(
    new NextRequest("http://test/api/admin/finance?school=otrojah", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

/** La règle stricte du client, telle que la base la portait. */
async function installStrictConstraint() {
  await pg.query(`ALTER TABLE teacher_payroll DROP CONSTRAINT IF EXISTS ${CONSTRAINT}`);
  await pg.query(
    `ALTER TABLE teacher_payroll ADD CONSTRAINT ${CONSTRAINT}
     CHECK ((status = 'paid') = (paid_at IS NOT NULL))`,
  );
}

async function constraintPresent(name = CONSTRAINT) {
  const { rows } = await pg.query(`SELECT 1 FROM pg_constraint WHERE conname = $1`, [name]);
  return rows.length > 0;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`DELETE FROM users WHERE id = $1`, [ADMIN]);
  await pg.query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,'V543 Direction','v543@example.test','x','admin')`,
    [ADMIN],
  );
  await pg.query(`DELETE FROM staff WHERE id = $1`, [STAFF]);
  await pg.query(
    `INSERT INTO staff (id, name, email, role, job_title, status, hired_at) VALUES ($1,'V543 Enseignant','v543.teacher@example.test','teacher','Enseignant','active','2025-09-01')`,
    [STAFF],
  );
  await pg.query(`DELETE FROM teacher_payroll WHERE otrojah_staff_id = $1`, [STAFF]);
  state.user = { id: ADMIN, role: "admin", name: "Direction" };
});

afterAll(async () => {
  // On rend la base telle qu'on l'a trouvée : la contrainte du client ne doit
  // pas rester imposée aux autres suites de tests.
  await pg.query(`ALTER TABLE teacher_payroll DROP CONSTRAINT IF EXISTS ${CONSTRAINT}`);
  await pg.query(`DELETE FROM teacher_payroll WHERE otrojah_staff_id = $1`, [STAFF]);
  await pg.query(`DELETE FROM school_audit_log WHERE entity_type = 'payroll' AND entity_id NOT IN (SELECT id FROM teacher_payroll)`);
  await pg.query(`DELETE FROM staff WHERE id = $1`, [STAFF]);
  await pg.query(`DELETE FROM users WHERE id = $1`, [ADMIN]);
  await pg.end();
});

describe("la contrainte du client, reproduite puis assouplie", () => {
  it("refuse une paie payée sans date — c'est bien la règle du client", async () => {
    await installStrictConstraint();
    await expect(
      pg.query(
        `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status) VALUES ('otrojah',$1,'2026-11',120000,'paid')`,
        [STAFF],
      ),
    ).rejects.toThrow(/teacher_payroll_paid_date/);
  });

  it("accepte une paie payée datée — ce que le semeur fait désormais", async () => {
    const { rows } = await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
       VALUES ('otrojah',$1,'2026-11',120000,'paid','2026-11-30') RETURNING id`,
      [STAFF],
    );
    expect(rows[0].id).toBeGreaterThan(0);
    await pg.query(`DELETE FROM teacher_payroll WHERE otrojah_staff_id = $1`, [STAFF]);
  });

  it("interdit d'annuler une paie payée tant que la contrainte est stricte", async () => {
    const { rows } = await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
       VALUES ('otrojah',$1,'2026-11',120000,'paid','2026-11-30') RETURNING id`,
      [STAFF],
    );
    await expect(
      pg.query(
        `UPDATE teacher_payroll SET status='cancelled', cancelled_at='2026-11-30', cancelled_by=$2,
                cancel_reason='Doublon de la paie de novembre.', status_before_cancel='paid' WHERE id=$1`,
        [rows[0].id, ADMIN],
      ),
    ).rejects.toThrow(/teacher_payroll_paid_date/);
    await pg.query(`DELETE FROM teacher_payroll WHERE otrojah_staff_id = $1`, [STAFF]);
  });

  it("applique la migration 0019 et laisse alors l'annulation passer, date comprise", async () => {
    const sql = readFileSync("drizzle/0019_v5_payroll_paid_date.sql", "utf8");
    await pg.query(sql);
    expect(await constraintPresent()).toBe(true);

    const { rows } = await pg.query(
      `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
       VALUES ('otrojah',$1,'2026-11',120000,'paid','2026-11-30') RETURNING id`,
      [STAFF],
    );
    const id = rows[0].id as number;

    const response = await patch({ kind: "payroll", op: "cancel", id, reason: "Doublon de la paie de novembre." });
    expect(response.status).toBe(200);

    const { rows: after } = await pg.query(`SELECT * FROM teacher_payroll WHERE id = $1`, [id]);
    expect(after[0].status).toBe("cancelled");
    expect(after[0].status_before_cancel).toBe("paid");
    // La date de versement reste : c'est la trace de ce qui a eu lieu.
    expect(String(after[0].paid_at)).toContain("2026-11-30");
  });

  it("reste vraie : une paie payée sans date est toujours refusée après 0019", async () => {
    await expect(
      pg.query(
        `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status) VALUES ('otrojah',$1,'2026-12',120000,'paid')`,
        [STAFF],
      ),
    ).rejects.toThrow(/teacher_payroll_paid_date/);
  });

  it("est rejouable : une seconde application ne casse rien", async () => {
    const sql = readFileSync("drizzle/0019_v5_payroll_paid_date.sql", "utf8");
    await expect(pg.query(sql)).resolves.toBeDefined();
  });
});
