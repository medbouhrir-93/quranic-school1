import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * V5-6.36 — La migration 0015 est-elle réellement appliquée dans cette base ?
 *
 * Ce lot est né d'un écran cassé : le code attendait `expenses.status`, la base ne
 * l'avait pas, et le tableau de bord tombait sur une erreur de requête brute. Un
 * décalage entre le code installé et la base ne devrait jamais produire un
 * `Failed query` : il devrait produire **une phrase**.
 *
 * La sonde interroge `information_schema` (aucune écriture, aucun verrou) et met
 * le résultat en cache : une requête par processus, pas par écran.
 */
const MIGRATION = "0015_v5_finance_entry_status";

let cached: boolean | null = null;

export async function financeStatusAvailable(): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    const result = await db.execute<{ present: boolean }>(sql`
      select exists (
        select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'expenses' and column_name = 'status'
      ) as present
    `);
    const rows = (result as unknown as { rows?: { present: boolean }[] }).rows ?? [];
    cached = Boolean(rows[0]?.present);
  } catch {
    // Base injoignable : on ne prétend pas que la migration est là.
    cached = false;
  }
  return cached;
}

/** Pour les tests, et pour un processus qui aurait appliqué la migration entre-temps. */
export function resetFinanceStatusCache() {
  cached = null;
}

/**
 * Le message exact à afficher quand la migration manque. Il nomme la migration et
 * la commande qui la répare : un écran ne doit pas laisser l'utilisateur chercher.
 */
export const FINANCE_MIGRATION_MISSING = {
  code: "MIGRATION_0015_MANQUANTE",
  message:
    `${MIGRATION} n'est pas appliquée à cette base : les statuts des dépenses et des autres ` +
    "recettes ne peuvent pas être affichés. Lancez install_v5_6_36.py --verify pour voir l'état " +
    "de l'installation, puis --repair pour la remettre d'aplomb.",
} as const;
