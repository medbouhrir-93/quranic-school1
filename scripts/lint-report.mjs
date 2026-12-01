#!/usr/bin/env node
/**
 * V5-6.25 — « Pourquoi mon ESLint dit 194 problèmes et le vôtre 0 ? »
 *
 * Ce script existe pour répondre à cette question sans deviner. Il lance ESLint
 * avec les règles du dépôt, puis affiche :
 *   1. les versions réellement utilisées (eslint, typescript-eslint,
 *      eslint-plugin-react-hooks) — un `npx eslint` lancé sans `node_modules`
 *      télécharge la dernière version, et les règles changent ;
 *   2. le nombre d'erreurs et d'avertissements, par règle puis par fichier.
 *
 * Usage :
 *   node scripts/lint-report.mjs          # rapport lisible
 *   node scripts/lint-report.mjs --json   # rapport brut, à m'envoyer
 *
 * Sortie 1 s'il reste au moins une erreur : ce script peut servir de garde-fou.
 */
import { ESLint } from "eslint";
import { createRequire } from "node:module";
import { summarize } from "./lint-core.mjs";

const require = createRequire(import.meta.url);
const version = (name) => {
  try {
    return require(`${name}/package.json`).version;
  } catch {
    return "absent";
  }
};

const eslint = new ESLint({ cwd: process.cwd() });
const results = await eslint.lintFiles(["."]);
// V5-6.28 : même comptabilité que `lint:doctor` (scripts/lint-core.mjs), pour que
// les deux rapports ne puissent pas se contredire.
const report = summarize(results, process.cwd());
const totals = report.totals;

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify(
      {
        versions: { eslint: version("eslint"), tseslint: version("typescript-eslint"), reactHooks: version("eslint-plugin-react-hooks") },
        totals,
        byRule: Object.fromEntries(report.byRule.map((entry) => [entry.rule, entry.count])),
        byFile: Object.fromEntries(report.byFile.map((entry) => [entry.key, { errors: entry.errors, warnings: entry.warnings }])),
        results,
      },
      null,
      2,
    ),
  );
  process.exit(totals.errors ? 1 : 0);
}

const line = (label, value) => console.log(`${label.padEnd(34)} ${value}`);
console.log("=== Versions utilisées ===");
line("eslint", version("eslint"));
line("typescript-eslint", version("typescript-eslint"));
line("eslint-plugin-react-hooks", version("eslint-plugin-react-hooks"));
line("node", process.version);

console.log("\n=== Total ===");
line("erreurs", totals.errors);
line("avertissements", totals.warnings);

if (report.byRule.length) {
  console.log("\n=== Par règle ===");
  for (const entry of report.byRule) line(entry.rule, entry.count);

  console.log("\n=== Par fichier ===");
  for (const entry of report.byFile) line(entry.key, `${entry.errors} erreur(s), ${entry.warnings} avertissement(s)`);

  console.log(
    "\nPour un diagnostic complet (configuration utilisée, fichiers suspects, 12 premiers cas) :\n" +
      "  npm run lint:doctor",
  );
} else {
  console.log("\nAucun problème : le dépôt est propre avec ces versions-là.");
}

process.exit(totals.errors ? 1 : 0);
