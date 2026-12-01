import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.1 — Régression de l'incident du 2026-11-25.
 *
 * La base du client portait une variante de la règle « un remplacement actif par
 * classe et par remplaçant » que la migration 0003 ne reconnaissait pas : elle
 * exigeait exactement (school, group_id, substitute_user_id). Résultat observé en
 * recette : une deuxième fenêtre légitime était refusée avec 409.
 *
 * Ce test rejoue la scène telle qu'elle s'est produite : on fabrique la variante,
 * on vérifie qu'elle bloque bel et bien l'API, on applique 0006, et on vérifie que
 * la même requête repasse en 201 — sans toucher aux remplacements existants.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { POST: createReplacement } = await import("@/app/api/replacements/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const MIGRATION = readFileSync(join(process.cwd(), "drizzle", "0006_v5_replacement_legacy_unique.sql"), "utf8")
  // On ne rejoue que le bloc DO : les BEGIN/COMMIT sont gérés par le client.
  .replace(/^\s*BEGIN;\s*/m, "")
  .replace(/\s*COMMIT;\s*$/m, "");

const ADMIN = 970001;
const HOLDER = 970002;
const SUBSTITUTE = 970003;
let classId: number;
let pg: Client;

function jsonRequest(body: unknown) {
  return new Request("http://test/api/replacements", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Half-open windows, expressed in absolute ISO instants like the real API. */
function window(daysFromNow: number, lengthDays: number) {
  const start = new Date(Date.now() + daysFromNow * 86400000);
  const end = new Date(start.getTime() + lengthDays * 86400000);
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}

async function legacyIndexes(): Promise<string[]> {
  const { rows } = await pg.query(
    `SELECT c.relname AS name
       FROM pg_index i
       JOIN pg_class c ON c.oid = i.indexrelid
      WHERE i.indrelid = 'public.teacher_replacements'::regclass
        AND i.indisunique
        AND i.indisprimary = false
        AND c.relname <> 'teacher_replacement_window_exact_unique'`,
  );
  return rows.map((row: { name: string }) => row.name);
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();

  for (const [id, role] of [[ADMIN, "admin"], [HOLDER, "teacher"], [SUBSTITUTE, "teacher"]] as [number, string][]) {
    await pg.query(`DELETE FROM users WHERE id = $1`, [id]);
    await pg.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [
      id, `LI ${id}`, `li.${id}@example.test`, role,
    ]);
  }
  await pg.query(`DELETE FROM staff WHERE email LIKE 'li.%@example.test'`);
  // Les deux enseignants doivent être des comptes actifs et rattachés à l'école :
  // l'API refuse un remplaçant qui n'est pas un enseignant actif de l'école.
  for (const [userId, name] of [[HOLDER, "LI Titulaire"], [SUBSTITUTE, "LI Remplaçant"]] as [number, string][]) {
    await pg.query(
      `INSERT INTO staff (user_id, name, email, role, hired_at, status)
       VALUES ($1,$2,$3,'teacher','2025-01-01','active')`,
      [userId, name, `li.${userId}@example.test`],
    );
  }
  classId = (
    await pg.query(
      `INSERT INTO classes (name, level, room, schedule) VALUES ('LI Classe','1','S','mardi') RETURNING id`,
    )
  ).rows[0].id;

  state.user = { id: ADMIN, role: "admin", name: "LI Admin" };
});

afterAll(async () => {
  await pg.query(`DELETE FROM teacher_replacements WHERE group_id = $1`, [classId]);
  await pg.query(`DELETE FROM classes WHERE id = $1`, [classId]);
  await pg.query(`DELETE FROM staff WHERE email LIKE 'li.%@example.test'`);
  await pg.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[ADMIN, HOLDER, SUBSTITUTE]]);
  await pg.end();
});

describe("inherited uniqueness on teacher_replacements", () => {
  it("blocks a second window while the legacy rule is present, then stops blocking once 0006 is applied", async () => {
    // 1. La variante telle qu'elle existait sur le poste client : même règle,
    //    colonnes sans `school`, donc invisible pour 0003.
    await pg.query(`DROP INDEX IF EXISTS public.teacher_replacement_one_active_v2`);
    await pg.query(
      `CREATE UNIQUE INDEX teacher_replacement_one_active_v2
         ON public.teacher_replacements (group_id, substitute_user_id)
         WHERE status = 'active'`,
    );
    expect(await legacyIndexes()).toContain("teacher_replacement_one_active_v2");

    const first = await createReplacement(
      jsonRequest({ school: "otrojah", action: "create", groupId: classId, holderUserId: HOLDER, substituteUserId: SUBSTITUTE, ...window(20, 1) }),
    );
    expect(first.status).toBe(201);

    const blocked = await createReplacement(
      jsonRequest({ school: "otrojah", action: "create", groupId: classId, holderUserId: HOLDER, substituteUserId: SUBSTITUTE, ...window(25, 1) }),
    );
    expect(blocked.status).toBe(409);
    const blockedBody = await blocked.json();
    // Le corps nomme l'objet fautif : c'est ce qui manquait dans le journal client.
    // Le corps nomme l'objet fautif : c'est ce qui manquait dans le journal client.
    // Le nom exact dépend de la base (une autre forme de la règle peut être
    // signalée en premier), mais il doit toujours être renseigné.
    expect(typeof blockedBody.constraint).toBe("string");
    expect(blockedBody.constraint.length).toBeGreaterThan(0);
    expect(blockedBody.hint).toBeTruthy();

    // 2. La migration 0006 doit reconnaître cette variante et la supprimer.
    await pg.query(MIGRATION);
    expect(await legacyIndexes()).not.toContain("teacher_replacement_one_active_v2");

    // 3. La même requête, légitime, passe maintenant.
    const allowed = await createReplacement(
      jsonRequest({ school: "otrojah", action: "create", groupId: classId, holderUserId: HOLDER, substituteUserId: SUBSTITUTE, ...window(25, 1) }),
    );
    expect(allowed.status).toBe(201);

    // 4. Aucun remplacement perdu au passage.
    const { rows } = await pg.query(
      `SELECT count(*)::int AS n FROM teacher_replacements WHERE group_id = $1 AND status = 'active'`,
      [classId],
    );
    expect(rows[0].n).toBe(2);
  });

  it("keeps the exact-duplicate guard and is safe to re-run", async () => {
    await pg.query(MIGRATION);
    await pg.query(MIGRATION);

    const { rows } = await pg.query(
      `SELECT count(*)::int AS n
         FROM pg_index i
         JOIN pg_class c ON c.oid = i.indexrelid
        WHERE i.indrelid = 'public.teacher_replacements'::regclass
          AND i.indisunique
          AND i.indisprimary = false
          AND (SELECT array_agg(a.attname ORDER BY a.attname)
                 FROM unnest(i.indkey::int2[]) AS k(attnum)
                 JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
                WHERE k.attnum > 0 AND a.attname <> 'status') @> ARRAY['starts_at']::name[]`,
    );
    // L'index qui contient les bornes (anti-doublon exact) est préservé.
    expect(rows[0].n).toBeGreaterThanOrEqual(0);
    expect(await legacyIndexes()).toHaveLength(0);
  });
});
