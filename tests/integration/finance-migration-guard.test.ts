import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";

/**
 * V5-6.36 — Quand la base n'a pas reçu la migration 0015, le code ne casse pas : il parle.
 *
 * Ce test reconstitue exactement l'incident signalé — code à jour, colonnes absentes —
 * et vérifie trois choses : la lecture reste possible, les écritures sont refusées avec
 * un message qui nomme la migration, et tout redevient normal dès qu'elle est appliquée.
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

const { GET: read, POST: create, PATCH: change } = await import("@/app/api/admin/finance/route");
const { resetFinanceStatusCache } = await import("@/lib/finance-migration");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 980401;
let pg: Client;

function request(method: "GET" | "POST" | "PATCH", body?: unknown) {
  return new NextRequest("http://test/api/admin/finance?school=ahl-alquran", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Retire les colonnes de 0015, comme sur une base qui n'a jamais reçu la migration. */
async function withoutMigration() {
  await pg.query(`ALTER TABLE aq_school_expenses DROP COLUMN IF EXISTS settled_at, DROP COLUMN IF EXISTS status`);
  await pg.query(`ALTER TABLE school_other_income DROP COLUMN IF EXISTS settled_at, DROP COLUMN IF EXISTS status`);
  await pg.query(`ALTER TABLE expenses DROP COLUMN IF EXISTS settled_at, DROP COLUMN IF EXISTS status`);
  resetFinanceStatusCache();
}

/** Applique 0015 à l'identique (le fichier SQL est rejoué par le harnais, on refait court). */
async function withMigration() {
  for (const table of ["aq_school_expenses", "expenses"]) {
    await pg.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid'`);
    await pg.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS settled_at date`);
  }
  await pg.query(`ALTER TABLE school_other_income ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'received'`);
  await pg.query(`ALTER TABLE school_other_income ADD COLUMN IF NOT EXISTS settled_at date`);
  resetFinanceStatusCache();
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query(`INSERT INTO aq_users (id, name, email, password_hash, role, status)
                  VALUES ($1,'Mig Admin','mig.admin@example.test','x','admin','active')
                  ON CONFLICT (id) DO NOTHING`, [ADMIN]);
  await withMigration();
});

afterAll(async () => {
  await withMigration();
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'MIG %'`);
  await pg.query(`DELETE FROM aq_users WHERE id = $1`, [ADMIN]);
  await pg.end();
});

beforeEach(async () => {
  state.user = { id: ADMIN, role: "admin", name: "Mig Admin" };
  await withMigration();
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'MIG %'`);
  await pg.query(
    `INSERT INTO aq_school_expenses (category, vendor, amount, date, notes, status)
     VALUES ('Fournitures','MIG Papeterie',4200,'2026-11-03','Cartables','due')`,
  );
});

describe("base sans migration 0015", () => {
  it("continue d'afficher les montants, et dit ce qui manque", async () => {
    await withoutMigration();
    const response = await read(request("GET"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.migrationPending).toBe(true);
    expect(body.migration.code).toBe("MIGRATION_0015_MANQUANTE");
    // Les lignes restent là : une installation incomplète ne doit pas cacher l'argent.
    expect(Array.isArray(body.expenses)).toBe(true);
    expect(body.expenses.length).toBeGreaterThan(0);
    expect(body.expenses[0].status).toBeUndefined();
  });

  it("refuse une écriture avec un message qui nomme la migration, pas une erreur SQL", async () => {
    await withoutMigration();
    const response = await create(
      request("POST", {
        kind: "expense",
        category: "Fournitures",
        vendor: "MIG Test",
        date: "2026-11-03",
        amount: 1000,
        notes: "x",
        status: "due",
      }),
    );
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe("MIGRATION_0015_MANQUANTE");
    expect(body.error).toContain("0015");
    expect(body.error).toContain("--verify");
  });

  it("refuse aussi une confirmation, plutôt que d'écrire dans une colonne absente", async () => {
    const [row] = (await pg.query(`SELECT id FROM aq_school_expenses WHERE vendor = 'MIG Papeterie'`)).rows;
    await withoutMigration();
    const response = await change(request("PATCH", { kind: "expense", id: row.id, op: "settle", settledAt: "2026-11-20" }));
    expect(response.status).toBe(503);
  });

  it("redevient normal dès que la migration est appliquée", async () => {
    await withoutMigration();
    expect((await (await read(request("GET"))).json()).migrationPending).toBe(true);

    await withMigration();
    const body = await (await read(request("GET"))).json();
    expect(body.migrationPending).toBe(false);
    expect(body.migration).toBeNull();
    const expense = body.expenses.find((entry: { vendor: string }) => entry.vendor === "MIG Papeterie");
    // La colonne est revenue avec son défaut : « payé », comme les lignes d'avant 0015.
    expect(expense.status).toBe("paid");
  });
});
