#!/usr/bin/env node
/**
 * V5-6.30 — Le diagnostic qui ne peut pas tomber en panne.
 *
 * Le diagnostic précédent (`lint:doctor`) importait ESLint pour lancer l'analyse.
 * Si l'import échoue — `node_modules` incomplet, version inattendue — il ne
 * produit **rien**, et il ne reste qu'une ligne « des problèmes subsistent ». Ce
 * script prend le problème par l'autre bout : il **exécute la commande** qu'ESLint
 * aurait exécutée, lit sa sortie JSON, et n'a donc besoin d'aucune dépendance
 * pour fonctionner. S'il ne peut pas analyser, il le dit.
 *
 * Il répond à une seule question : **quels sont les 146 problèmes, fichier par
 * fichier ?** Et il nomme au passage la cause la plus fréquente des erreurs
 * inexpliquées : un commentaire `eslint-disable` qui cite une règle que la
 * configuration ne charge pas (« Definition for rule 'x' was not found »).
 *
 * Usage :
 *   npm run lint:diagnostic              # résumé + fichier lint-diagnostic.txt
 *   npm run lint:diagnostic -- --brief   # résumé seul (utilisé par l'installeur)
 *   npm run lint:diagnostic -- --json    # tout sur la sortie standard
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { summarize, firstProblems, missingRuleDefinitions, secondaryTrees } from "./lint-core.mjs";

const args = new Set(process.argv.slice(2));
const brief = args.has("--brief");
const asJson = args.has("--json");
const cwd = process.cwd();
/** V5-6.33 : un chemin affiché se lit avec les séparateurs du poste (Windows : `\`). */
const reportPath = join(cwd, "lint-diagnostic.txt");

const version = (packageName) => {
  try {
    return JSON.parse(readFileSync(`${cwd}/node_modules/${packageName}/package.json`, "utf-8")).version;
  } catch {
    return "absent";
  }
};

/** La commande ESLint à exécuter : celle du dépôt, sinon celle qu'un `npx` irait chercher. */
function resolveRunner() {
  const local = `${cwd}/node_modules/eslint/bin/eslint.js`;
  if (existsSync(local)) return { args: [local, ".", "--format", "json"], label: "eslint du dépôt" };
  return { args: ["--yes", "eslint@9", ".", "--format", "json"], label: "eslint téléchargé par npx", npx: true };
}

const runner = resolveRunner();
const command = runner.npx ? "npx" : process.execPath;
const commandArgs = runner.npx ? runner.args : runner.args;

const execution = spawnSync(command, commandArgs, {
  cwd,
  encoding: "utf-8",
  maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, ESLINT_USE_FLAT_CONFIG: "true" },
});

const stdout = execution.stdout ?? "";
const stderr = execution.stderr ?? "";

let parsed = null;
try {
  // ESLint peut préfixer la sortie par des avertissements Node : on part du premier crochet.
  const start = stdout.indexOf("[");
  if (start >= 0) parsed = JSON.parse(stdout.slice(start));
} catch {
  parsed = null;
}

const versions = {
  eslint: version("eslint"),
  tseslint: version("typescript-eslint"),
  reactHooks: version("eslint-plugin-react-hooks"),
  next: version("@next/eslint-plugin-next"),
  node: process.version,
};

const configFiles = ["eslint.config.mjs", "eslint.config.js", "eslint.config.cjs", "eslint.config.ts"].filter((name) =>
  existsSync(`${cwd}/${name}`),
);

function fallback(lines) {
  console.log(lines.join("\n"));
  writeFileSync(
    reportPath,
    [`ESLint n'a pas pu produire de rapport JSON.`, `Commande : ${command} ${commandArgs.join(" ")}`, "", lines.join("\n"), "", "stderr :", stderr.slice(0, 8000), "", "stdout :", stdout.slice(0, 8000)].join("\n"),
  );
  console.log(`\nFichier écrit : ${reportPath}`);
  process.exit(0);
}

if (!parsed) {
  fallback([
    "ESLint n'a pas renvoyé de JSON exploitable.",
    `Commande exécutée : ${command} ${commandArgs.join(" ")}`,
    `code de sortie : ${execution.status}`,
    stderr ? `Dernières lignes d'erreur :\n${stderr.trim().split("\n").slice(-12).join("\n")}` : "",
  ]);
}

const report = summarize(parsed, cwd);
const missing = missingRuleDefinitions(report.messages);

if (asJson) {
  console.log(JSON.stringify({ versions, configFiles, runner: runner.label, ...report, missing }, null, 2));
  process.exit(0);
}

const line = (label, value) => console.log(`${String(label).padEnd(38)} ${value}`);
const out = [];
const say = (text = "") => {
  out.push(text);
  console.log(text);
};

say("=== Diagnostic ESLint ===");
line("commande utilisée", runner.label);
line("configuration", configFiles.join(", ") || "aucune (ESLint échouerait)");
line("eslint", versions.eslint);
line("typescript-eslint", versions.tseslint);
line("eslint-plugin-react-hooks", versions.reactHooks);
line("@next/eslint-plugin-next", versions.next);
line("node", versions.node);
say();
line("fichiers analysés", report.filesLinted);
line("erreurs", report.totals.errors);
line("avertissements", report.totals.warnings);

if (missing.length) {
  const total = missing.reduce((sum, entry) => sum + entry.count, 0);
  say();
  say(`=== ⚠ ${total} erreurs viennent de règles NON CHARGÉES ===`);
  say("Chaque commentaire « eslint-disable » citant une règle inconnue compte pour une erreur.");
  say("Ce n'est pas un défaut du code : c'est la configuration qui ne définit pas ces règles.");
  for (const entry of missing.slice(0, 12)) {
    say(`  ${entry.count.toString().padStart(4)} × ${entry.rule}   (${entry.files.slice(0, 3).join(", ")}${entry.files.length > 3 ? ", …" : ""})`);
  }
  say("Correctif : déclarer les plugins correspondants dans eslint.config.mjs (V5-6.30 le fait).");
}

if (report.byRule.length) {
  // Les erreurs de définition de règle sont déjà nommées : on ne les recompte pas ici.
  const rules = report.byRule.filter((entry) => !missing.some((item) => entry.rule === item.rule));
  if (rules.length) {
    say();
    say(`=== Règles (${rules.length}) ===`);
    for (const entry of rules.slice(0, brief ? 8 : 15)) line(entry.rule, entry.count);
  }

  say();
  say(`=== Fichiers (${report.byFile.length}) ===`);
  for (const entry of report.byFile.slice(0, brief ? 8 : 15)) line(entry.key, `${entry.errors} erreur(s), ${entry.warnings} avertissement(s)`);

  const trees = secondaryTrees(report.byFile);
  if (trees.length) {
    say();
    say(`=== ⚠ Arbres secondaires (${trees.length}) ===`);
    say("   Ces dossiers contiennent une copie de l'application. Next.js ne les compile pas,");
    say("   aucun import ne les atteint, mais `eslint .` les analyse — et rapporte les défauts");
    say("   d'une version ancienne. C'est la première cause d'un compteur qui ne bouge pas.");
    for (const tree of trees) {
      say(`  ${tree.root}/   ${tree.problems} problème(s) sur ${tree.files} fichier(s)`);
    }
    say("   Correctif : les exclure d'ESLint et de tsconfig (fait en V5-6.31).");
    say("   Hygiène : les archiver ou les supprimer — ils ne servent à rien à l'exécution.");
  }

  if (report.stray.length) {
    say();
    say(`=== ⚠ Fichiers suspects (${report.stray.length}) ===`);
    for (const entry of report.stray.slice(0, 10)) line(entry.key, `${entry.errors + entry.warnings} problème(s)`);
  }

  if (!brief) {
    say();
    say("=== 40 premiers problèmes ===");
    for (const problem of firstProblems(report.messages, 40)) {
      say(`  ${problem.file}:${problem.line}:${problem.column}  ${problem.severity}  ${problem.rule}`);
      say(`      ${problem.message}`);
    }
  }
} else {
  say();
  say("Aucun problème : le dépôt est propre avec cette configuration.");
}

const target = reportPath;
writeFileSync(
  target,
  [
    `Diagnostic ESLint — ${new Date().toISOString()}`,
    `Commande : ${command} ${commandArgs.join(" ")}`,
    `Configuration : ${configFiles.join(", ") || "aucune"}`,
    `Versions : ${JSON.stringify(versions)}`,
    "",
    ...out,
  ].join("\n"),
);

console.log(`\nFichier écrit : ${target}`);
console.log("Ce fichier ne contient aucun code : il nomme les problèmes, et c'est tout.");
process.exit(0);
