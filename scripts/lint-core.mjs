/**
 * V5-6.28 — Le cœur du diagnostic de lint, sans effet de bord.
 *
 * Deux scripts s'en servent : `lint-report.mjs` (le rapport court, utilisé
 * jusqu'ici) et `lint-doctor.mjs` (le diagnostic complet, qui répond à « d'où
 * sortent ces 91 erreurs ? »). La logique est ici, pure, pour être testée : un
 * diagnostic faux serait pire que pas de diagnostic.
 */

/**
 * @typedef {{ filePath: string, messages: { severity: number, ruleId: string | null, line?: number, column?: number, message: string }[] }} LintFile
 */

/**
 * Fichiers qui ne devraient pas être dans un dépôt livré : sauvegardes, copies
 * d'anciennes versions, archives. Ce sont les premiers suspects quand un poste
 * annonce des problèmes que le dépôt livré ne produit pas.
 */
const STRAY_PATTERNS = [
  /\.bak(\b|$)/i,
  /\.old(\b|$)/i,
  /\.orig(\b|$)/i,
  /(^|\/)backups?\//i,
  /\bcopy\b/i,
  /\(\d+\)\s*\./,
  /(^|\/)archives?\//i,
  /\bretired\b/i,
  /(^|\/)legacy\//i,
  /\.next\//,
];

/** Un fichier est « suspect » s'il ressemble à une sauvegarde ou vit hors de src/. */
export function isStrayFile(relativePath) {
  if (STRAY_PATTERNS.some((pattern) => pattern.test(relativePath))) return true;
  return !/^(src|tests|scripts|drizzle)\//.test(relativePath);
}

/**
 * Compte les problèmes par règle et par fichier.
 *
 * @param {LintFile[]} results résultat brut d'ESLint
 * @param {string} cwd racine du dépôt, pour raccourcir les chemins
 */
/**
 * V5-6.31 — Chemins Windows.
 *
 * ESLint renvoie `C:\Projects\…\src\app.tsx`. Sans normalisation, le préfixe
 * ne se retire pas, le chemin reste absolu, et **tous** les fichiers sont alors
 * classés « suspects » — exactement ce qui s'est produit sur le poste client :
 * 40 fichiers signalés au lieu de 2. On compare donc en barres obliques.
 */
const slashes = (value) => String(value).replace(/\\/g, "/");

export function summarize(results, cwd = "") {
  const base = slashes(cwd).replace(/\/$/, "");
  const prefix = base ? `${base}/` : "";
  const totals = { errors: 0, warnings: 0 };
  const byRule = new Map();
  const byFile = new Map();
  const messages = [];
  let fileCount = 0;

  for (const file of results) {
    fileCount += 1;
    const absolute = slashes(file.filePath);
    const relative =
      prefix && absolute.toLowerCase().startsWith(prefix.toLowerCase()) ? absolute.slice(prefix.length) : absolute;
    for (const message of file.messages) {
      const kind = message.severity === 2 ? "errors" : "warnings";
      totals[kind] += 1;
      const rule = message.ruleId ?? "(sans règle)";
      byRule.set(rule, (byRule.get(rule) ?? 0) + 1);
      const entry = byFile.get(relative) ?? { errors: 0, warnings: 0 };
      entry[kind] += 1;
      byFile.set(relative, entry);
      messages.push({
        file: relative,
        line: message.line ?? 0,
        column: message.column ?? 0,
        rule,
        severity: message.severity === 2 ? "error" : "warning",
        message: message.message,
      });
    }
  }

  const ranked = (map) =>
    [...map].map(([key, value]) => ({ key, ...(typeof value === "number" ? { count: value } : value) }));

  const files = ranked(byFile)
    .map((entry) => ({ ...entry, total: entry.errors + entry.warnings, stray: isStrayFile(entry.key) }))
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));

  return {
    filesLinted: fileCount,
    totals,
    byRule: ranked(byRule)
      .map((entry) => ({ rule: entry.key, count: entry.count }))
      .sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule)),
    byFile: files,
    stray: files.filter((entry) => entry.stray),
    messages,
  };
}

/**
 * Les N premiers problèmes, groupés comme on veut les lire : d'abord les
 * erreurs, ensuite les avertissements. C'est ce qu'on copie-colle pour obtenir
 * une réponse sans avoir à envoyer tout un dépôt.
 */
export function firstProblems(messages, limit = 12) {
  return [...messages]
    .sort((a, b) => (a.severity === b.severity ? a.file.localeCompare(b.file) : a.severity === "error" ? -1 : 1))
    .slice(0, limit);
}

/**
 * V5-6.30 — « Definition for rule 'x' was not found ».
 *
 * Le message le plus trompeur d'ESLint : chaque commentaire
 * `// eslint-disable-next-line regle` qui cite une règle que la configuration ne
 * charge pas devient une **erreur**. Un dépôt peut donc annoncer des dizaines
 * d'erreurs sans qu'une ligne de code soit en cause.
 *
 * On les isole ici pour que le diagnostic les nomme au lieu de les compter avec
 * le reste.
 */
const MISSING_RULE = /Definition for rule '([^']+)' was not found/;

export function missingRuleDefinitions(messages) {
  const byRule = new Map();
  for (const message of messages) {
    const found = MISSING_RULE.exec(message.message);
    if (!found) continue;
    const rule = found[1];
    const entry = byRule.get(rule) ?? { rule, count: 0, files: new Set() };
    entry.count += 1;
    entry.files.add(message.file);
    byRule.set(rule, entry);
  }
  return [...byRule.values()]
    .map((entry) => ({ rule: entry.rule, count: entry.count, files: [...entry.files].sort() }))
    .sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule));
}

/**
 * V5-6.31 — Les arbres secondaires.
 *
 * Sur un vrai poste, le dossier du projet finit par contenir **plusieurs copies
 * de l'application** : une ancienne version de travail (`quran_work/`), des
 * sauvegardes d'anciens correctifs (`audit-reports/backups/…`). Ce ne sont pas
 * des dossiers du projet : Next.js ne les compile pas, aucun import ne les
 * atteint — mais `eslint .` les analyse, et rapporte les défauts de code
 * **d'il y a six mois**. C'est ce qui produit des compteurs qui ne bougent
 * jamais, quoi qu'on corrige dans `src/`.
 */
const ROOT_DIRS = new Set(["src", "tests", "scripts", "drizzle", "docs", "public", "app", "pages", "content"]);

export function secondaryTrees(files) {
  const trees = new Map();
  for (const file of files) {
    const parts = String(file.key).split("/");
    const root = parts[0];
    // Un nom avec un point est un fichier à la racine, pas un arbre.
    if (!root || ROOT_DIRS.has(root) || root.includes(".")) continue;
    const total = (file.errors ?? 0) + (file.warnings ?? 0);
    const entry = trees.get(root) ?? { root, problems: 0, files: 0 };
    entry.problems += total;
    entry.files += 1;
    trees.set(root, entry);
  }
  return [...trees.values()].sort((a, b) => b.problems - a.problems);
}
