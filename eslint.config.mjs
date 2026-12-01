import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

/**
 * V5-6.30 — Les règles citées par les commentaires sont DÉCLARÉES, pas activées.
 *
 * ESLint ne se contente pas d'ignorer un `// eslint-disable-next-line regle/x`
 * quand la règle n'est pas chargée : il répond
 *
 *     Definition for rule 'regle/x' was not found.        ← une ERREUR
 *
 * Une par commentaire. Un dépôt qui contient quatre-vingt-onze commentaires de ce
 * genre annonce donc quatre-vingt-onze erreurs… sans qu'une seule ligne de code
 * soit en faute. C'est exactement ce qui se passait : le plugin Next n'était pas
 * chargé ici, et `"@next/next/no-img-element": "off"` ne suffisait pas — mettre
 * une règle « off » ne la définit pas.
 *
 * On charge donc les plugins réellement utilisés par le projet (ils viennent tous
 * avec `eslint-config-next`, déjà présent) et on laisse leurs règles **off** :
 * aucune nouvelle règle ne s'active, mais tous les noms existent. Si un plugin est
 * absent (installation allégée), on continue sans lui plutôt que de refuser de
 * démarrer.
 */
async function loadPlugin(name) {
  try {
    const module = await import(name);
    return module.default ?? module;
  } catch {
    return null;
  }
}

const DECLARED_PLUGINS = [
  ["@next/next", "@next/eslint-plugin-next"],
  ["jsx-a11y", "eslint-plugin-jsx-a11y"],
  ["react", "eslint-plugin-react"],
  ["import", "eslint-plugin-import"],
];

const declaredPlugins = {};
const declaredRules = {};
for (const [prefix, packageName] of DECLARED_PLUGINS) {
  const plugin = await loadPlugin(packageName);
  if (!plugin) continue;
  declaredPlugins[prefix] = plugin;
  for (const rule of Object.keys(plugin.rules ?? {})) {
    // « off » et non absent : la règle est connue d'ESLint, elle ne signale rien.
    declaredRules[`${prefix}/${rule}`] = "off";
  }
}

export default tseslint.config(
  {
    // V5-6.31 — Ce qui n'est pas l'application ne se linte pas.
    // `quran_work/` est une ancienne copie de travail, `audit-reports/backups/`
    // des sauvegardes d'anciens correctifs : Next.js ne les compile pas, aucun
    // import ne les atteint, mais `eslint .` les analysait — d'où des erreurs
    // qui ne bougeaient jamais, quoi qu'on corrige dans `src/`.
    ignores: [
      ".next/**",
      "node_modules/**",
      "drizzle/**",
      "backups/**",
      "audit-reports/**",
      "quran_work/**",
      "patch/**",
      "react-purity-v3-batch1/**",
      "dist/**",
      "out/**",
      "coverage/**",
      "**/*.bak",
      "**/*.cjs",
      "eslint-report.json",
      "lint-diagnostic.txt",
    ],
  },
  ...tseslint.configs.recommended,
  {
    // Une fois les règles déclarées, un commentaire qui ne sert plus devient un
    // « unused eslint-disable directive » — un avertissement par commentaire.
    // Ce n'est pas un défaut du code : c'est un commentaire devenu inutile. On ne
    // le signale pas, et on ne réécrit pas les fichiers du client pour l'effacer.
    // Pour repartir à la chasse : linterOptions.reportUnusedDisableDirectives: "warn".
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks, ...declaredPlugins },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...declaredRules,
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/ban-ts-comment": "warn",
      "no-empty": "warn",
      "prefer-const": "warn",
    },
  },
);
