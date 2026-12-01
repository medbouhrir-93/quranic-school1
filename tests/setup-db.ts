// Exécuté avant chaque fichier de test (setupFiles) et après (afterAll).
//
// Deux rôles :
//  1. avant : remettre la base de TEST dans l'état de production, c'est-à-dire
//     sans la règle d'unicité héritée sur `teacher_replacements`. Un test qui
//     rejoue une migration historique (0001 recrée l'index, 0008 le supprime)
//     peut la réinstaller au milieu de la campagne ; sans cette garde, le
//     résultat dépend de l'ORDRE d'exécution des fichiers, ce qui a produit
//     l'échec client du 2026-11-26 (409 « teacher_replacement_active_unique »
//     alors que l'étape 6 de l'installeur était verte).
//  2. après : fermer le pool partagé pour que vitest puisse sortir proprement.
import { afterAll, beforeAll, expect } from "vitest";
import { Client } from "pg";

/** Objets UNIQUE (groupe, remplaçant) sans borne temporelle : règle héritée. */
const LEGACY_UNIQUE_SQL = `
  SELECT c.relname AS name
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
                WHERE k.attnum > 0 AND k.ord <= i.indnkeyatts) @> ARRAY['starts_at', 'ends_at']::text[])`;

function currentFile(): string {
  try {
    const testPath = expect.getState().testPath;
    return testPath ? testPath.replace(process.cwd(), "").replace(/^[\\/]/, "") : "un fichier de test";
  } catch {
    return "un fichier de test";
  }
}

beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  // Jamais la base réelle : le nom doit finir par _test.
  if (!/_test\b/.test(new URL(url).pathname)) return;
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
  } catch {
    return; // base absente : c'est le globalSetup qui la construit
  }
  try {
    const { rows } = await client.query<{ name: string }>(LEGACY_UNIQUE_SQL);
    for (const row of rows) {
      console.warn(
        `[harness] règle d'unicité héritée trouvée en base de TEST avant ${currentFile()} : ` +
          `${row.name} — retirée (0008 la supprime ; un test a rejoué une migration historique).`,
      );
      await client.query(`DROP INDEX IF EXISTS public."${row.name}"`);
    }
  } finally {
    await client.end().catch(() => undefined);
  }
});

/**
 * Fin de fichier : on regarde ce que CE fichier a laissé derrière lui.
 *
 * Le journal d'installation du 2026-11-26 disait « règle héritée trouvée avant
 * tests/unit/qg-bank-generated.test.ts » — donc un fichier précédent l'avait
 * recréée, sans qu'on puisse dire lequel. C'est exactement le défaut reproché aux
 * lots précédents : une sonde qui partage l'angle mort du correctif. Ici, le
 * fichier fautif est nommé, et la base partagée est rendue propre pour le suivant.
 */
afterAll(async () => {
  const url = process.env.DATABASE_URL;
  if (url && /_test\b/.test(new URL(url).pathname)) {
    const client = new Client({ connectionString: url });
    try {
      await client.connect();
      const { rows } = await client.query<{ name: string }>(LEGACY_UNIQUE_SQL);
      for (const row of rows) {
        console.warn(
          `[harness] ${currentFile()} a laissé en base de TEST la règle héritée ${row.name} — ` +
            "retirée pour ne pas fausser les fichiers suivants ; c'est ce fichier qui doit être corrigé " +
            "(une migration historique y est rejouée : drizzle/0001 recrée cet index, 0008 le supprime).",
        );
        await client.query(`DROP INDEX IF EXISTS public."${row.name}"`);
      }
    } catch {
      // Base déjà fermée ou absente : rien à faire.
    } finally {
      await client.end().catch(() => undefined);
    }
  }
  try {
    const { pool } = await import("@/db");
    await pool.end();
  } catch {
    // The database module may not be imported by every suite; nothing to close.
  }
});
