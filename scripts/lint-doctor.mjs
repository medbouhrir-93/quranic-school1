#!/usr/bin/env node
/**
 * V5-6.28 — « D'où sortent ces 91 erreurs ? »
 *
 * Jusqu'ici, un écart entre le dépôt livré et le poste client s'expliquait par
 * les versions des règles. Ce n'est plus vrai : ESLint 9 et 10, typescript-eslint
 * 7 et 8 rendent tous 0 problème sur les sources livrées. Si un poste annonce
 * 146 problèmes (91 erreurs), ils sont donc dans des fichiers que le contrôle
 * d'ici ne voit pas — et il faut les nommer.
 *
 * Ce script ne devine pas : il liste.
 *   1. les versions et le fichier de configuration réellement utilisés ;
 *   2. le nombre de fichiers contrôlés, par dossier ;
 *   3. les règles qui déclenchent, et les fichiers qui concentrent ;
 *   4. les fichiers suspects (sauvegardes, copies, archives) ;
 *   5. les 12 premiers problèmes, prêts à être copiés.
 *
 * Usage :
 *   npm run lint:doctor             # diagnostic lisible
 *   npm run lint:doctor -- --brief  # version courte (utilisée par l'installeur)
 *   npm run lint:doctor -- --json   # rapport complet sur la sortie standard
 *
 * Il écrit aussi `eslint-report.json` à la racine du projet — c'est ce fichier
 * qu'il faut m'envoyer, il contient tout et ne contient aucun code source.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { ESLint } from "eslint";
import { summarize, firstProblems } from "./lint-core.mjs";

const require = createRequire(import.meta.url);
const args = new Set(process.argv.slice(2));
const brief = args.has("--brief");
const asJson = args.has("--json");
const cwd = process.cwd();

const version = (name) => {
  try {
    return require(`${name}/package.json`).version;
  } catch {
    return "absent";
  }
};

/** Le fichier de configuration qu'ESLint utilise réellement, et les pièges. */
function configInfo() {
  const flat = ["eslint.config.mjs", "eslint.config.js", "eslint.config.cjs", "eslint.config.ts"].filter((name) =>
    existsSync(`${cwd}/${name}`),
  );
  const legacy = [".eslintrc", ".eslintrc.json", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.yml"].filter((name) =>
    existsSync(`${cwd}/${name}`),
  );
  let packageConfig = false;
  try {
    packageConfig = Boolean(JSON.parse(readFileSync(`${cwd}/package.json`, "utf-8")).eslintConfig);
  } catch {
    packageConfig = false;
  }
  const nodeModules = existsSync(`${cwd}/node_modules/eslint/package.json`);
  return { flat, legacy, packageConfig, nodeModules };
}

const config = configInfo();
const eslint = new ESLint({ cwd });
let results;
try {
  results = await eslint.lintFiles(["."]);
} catch (error) {
  console.error("ESLint n'a pas pu démarrer :", error instanceof Error ? error.message : error);
  process.exit(2);
}

const report = summarize(results, cwd);
const versions = {
  eslint: version("eslint"),
  tseslint: version("typescript-eslint"),
  reactHooks: version("eslint-plugin-react-hooks"),
  typescript: version("typescript"),
  node: process.version,
};

if (asJson) {
  console.log(JSON.stringify({ versions, config, ...report }, null, 2));
  process.exit(report.totals.errors ? 1 : 0);
}

const line = (label, value) => console.log(`${String(label).padEnd(36)} ${value}`);
const plural = (count) => `${count} problème${count > 1 ? "s" : ""}`;

// Le rapport JSON est écrit avant tout affichage : même si la sortie est tronquée
// par un terminal, le fichier reste complet.
const reportPath = `${cwd}/eslint-report.json`;
writeFileSync(reportPath, JSON.stringify({ generatedAt: new Date().toISOString(), versions, config, ...report }, null, 2));

console.log("=== Versions réellement chargées ===");
line("eslint", versions.eslint);
line("typescript-eslint", versions.tseslint);
line("eslint-plugin-react-hooks", versions.reactHooks);
line("typescript", versions.typescript);
line("node", versions.node);

console.log("\n=== Configuration ===");
line("eslint.config.* détecté", config.flat.join(", ") || "aucun");
if (config.legacy.length) line("⚠ .eslintrc hérité", `${config.legacy.join(", ")} (ignoré par ESLint 9, peut tromper)`);
if (config.packageConfig) line("⚠ clé eslintConfig", "présente dans package.json");
line("node_modules/eslint installé", config.nodeModules ? "oui (versions du dépôt)" : "non (npx télécharge la dernière)");

console.log("\n=== Volume ===");
line("fichiers contrôlés", report.filesLinted);
line("erreurs", report.totals.errors);
line("avertissements", report.totals.warnings);

if (report.byRule.length) {
  const rules = report.byRule.slice(0, brief ? 8 : 15);
  console.log(`\n=== Règles (${report.byRule.length} au total) ===`);
  for (const entry of rules) line(entry.rule, entry.count);

  const files = report.byFile.slice(0, brief ? 8 : 15);
  console.log(`\n=== Fichiers (${report.byFile.length} au total) ===`);
  for (const entry of files) line(entry.key, `${entry.errors} erreur(s), ${entry.warnings} avertissement(s)`);

  if (report.stray.length) {
    console.log(`\n=== ⚠ Fichiers suspects (${report.stray.length}) ===`);
    console.log("   Sauvegardes, copies ou dossiers hors src/ : à vérifier en premier,");
    console.log("   ce sont les fichiers que le dépôt livré ne contient pas.");
    for (const entry of report.stray.slice(0, 12)) line(entry.key, plural(entry.total));
  } else {
    console.log("\n=== Fichiers suspects ===\n   Aucun : tous les problèmes sont dans src/, tests/ ou scripts/.");
  }

  if (!brief) {
    console.log("\n=== 12 premiers problèmes ===");
    for (const problem of firstProblems(report.messages, 12)) {
      console.log(`  ${problem.file}:${problem.line}:${problem.column}  ${problem.severity}  ${problem.rule}`);
      console.log(`      ${problem.message}`);
    }
  }
} else {
  console.log("\nAucun problème : le dépôt est propre avec ces versions-là.");
}

console.log(`\nRapport complet écrit dans : ${reportPath}`);
if (report.totals.errors || report.totals.warnings) {
  console.log("Envoyez-moi ce fichier (il ne contient aucun code) : il nomme chaque problème.");
}

// Garde-fou : on garde le code de sortie d'ESLint pour pouvoir enchaîner.
process.exit(report.totals.errors ? 1 : 0);
