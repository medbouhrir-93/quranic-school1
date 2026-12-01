import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

/**
 * Integration harness: rebuilds a throw-away database from
 *   1. a pre-V5 baseline dump (BASELINE_SQL, produced from the real database),
 *   2. every drizzle/000*_v5_*.sql migration, in order (the code under test).
 *
 * Never points at the production database: the name must end with "_test".
 */
export const TEST_DATABASE = "arena_v5_test";

function split(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ""),
  };
}

export default async function setup() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for integration tests");
  const conn = split(url);
  if (!/_test$/.test(conn.database)) {
    throw new Error(`Refusing to run destructive integration setup against "${conn.database}" (must end with _test)`);
  }

  const admin = new Client({ ...conn, database: "postgres" });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${conn.database}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${conn.database}"`);
  await admin.end();

  const db = new Client({ ...conn, database: conn.database });
  await db.connect();

  const baselinePath = process.env.BASELINE_SQL
    ? resolve(process.env.BASELINE_SQL)
    : resolve(process.cwd(), "../baseline/drizzle/0000_baseline.sql");
  if (!existsSync(baselinePath)) {
    throw new Error(
      `Pre-V5 baseline not found at ${baselinePath}. Generate it from your own database with ` +
        `"pg_dump --schema-only" and point BASELINE_SQL at it (see docs/V5-TESTING.md).`,
    );
  }
  await db.query(readFileSync(baselinePath, "utf8"));

  // Apply every V5 migration in order, exactly like the installer does.
  // `_up` files only: *.down.sql is the rollback and must never run here.
  const migrations = readdirSync(resolve(process.cwd(), "drizzle"))
    .filter((file) => /^\d{4}_v5_.*\.sql$/.test(file) && !file.endsWith(".down.sql"))
    .sort();
  if (!migrations.length) throw new Error("No V5 migration found in drizzle/");

  // La règle héritée « un remplacement actif par groupe et par remplaçant »
  // n'a pas sa place dans la base de test : le modèle est celui des fenêtres,
  // et 0008 la supprime. On vérifie donc APRÈS CHAQUE migration, pour pouvoir
  // nommer le fichier fautif au lieu de laisser un test échouer sans cause.
  let previous: string[] = await legacyUniqueNames(db);
  let introducedBy = "";
  for (const file of migrations) {
    await db.query(readFileSync(resolve(process.cwd(), "drizzle", file), "utf8"));
    const now = await legacyUniqueNames(db);
    if (now.some((name) => !previous.includes(name))) introducedBy = file;
    previous = now;
  }

  // Filet de sécurité, et il parle : si une règle héritée survit à toutes les
  // migrations (dump initial particulier, migration hors lot, contrainte et non
  // index), on la retire de la base de TEST uniquement et on dit laquelle.
  for (const name of previous) {
    console.warn(
      `[harness] règle d'unicité héritée retirée de la base de TEST : ${name}` +
        (introducedBy ? ` (réintroduite par drizzle/${introducedBy})` : " (présente dans le dump pré-V5)"),
    );
    try {
      await db.query(`DROP INDEX IF EXISTS public."${name}"`);
    } catch {
      await db.query(`ALTER TABLE public.teacher_replacements DROP CONSTRAINT IF EXISTS "${name}"`);
    }
  }
  if (previous.length) {
    const left = await legacyUniqueNames(db);
    if (left.length) {
      throw new Error(
        `Règle d'unicité héritée impossible à retirer dans la base de test : ${left.join(", ")}. ` +
          "Elle vient du dump pré-V5 ou d'une migration hors lot ; le journal d'installation doit la nommer.",
      );
    }
    console.warn("[harness] base de test alignée sur le modèle des fenêtres (aucune règle héritée).");
  }

  await db.end();
}

/**
 * Objets UNIQUE sur `teacher_replacements` qui portent sur (groupe, remplaçant)
 * SANS borne temporelle : ce sont eux qui interdisent une deuxième fenêtre
 * légitime. On les trouve quel que soit leur nom, leur schéma, leurs colonnes
 * supplémentaires ou leur forme (index autonome ou contrainte).
 */
async function legacyUniqueNames(db: Client): Promise<string[]> {
  const { rows } = await db.query(
    `SELECT c.relname AS name
       FROM pg_index i
       JOIN pg_class c ON c.oid = i.indexrelid
       JOIN pg_class t ON t.oid = i.indrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE t.relname = 'teacher_replacements'
        AND t.relkind IN ('r', 'p')
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND i.indisunique
        AND i.indisprimary = false
        AND (SELECT array_agg(a.attname::text)
               FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
              WHERE k.attnum > 0 AND k.ord <= i.indnkeyatts) @> ARRAY['group_id', 'substitute_user_id']::text[]
        AND NOT ((SELECT array_agg(a.attname::text)
                    FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
                    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
                   WHERE k.attnum > 0 AND k.ord <= i.indnkeyatts) @> ARRAY['starts_at', 'ends_at']::text[])`,
  );
  return rows.map((row: { name: string }) => row.name);
}
