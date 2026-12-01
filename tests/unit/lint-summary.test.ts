import { describe, expect, it } from "vitest";
import { firstProblems, isStrayFile, missingRuleDefinitions, secondaryTrees, summarize } from "../../scripts/lint-core.mjs";

/**
 * V5-6.28 — Le diagnostic de lint.
 *
 * Un diagnostic faux serait pire que pas de diagnostic : il enverrait chercher
 * des problèmes là où il n'y en a pas, ou masquerait les vrais. Ce qui est
 * vérifié ici, c'est la comptabilité et la détection des fichiers suspects.
 *
 * Type de retour de `summarize` : voir `scripts/lint-core.d.mts`.
 */
const cwd = "/repo";

function result(relative: string, messages: { severity?: number; ruleId?: string | null; message?: string }[]) {
  return {
    filePath: `${cwd}/${relative}`,
    messages: messages.map((message, index) => ({
      severity: message.severity ?? 2,
      ruleId: message.ruleId ?? null,
      line: index + 1,
      column: 1,
      message: message.message ?? "message",
    })),
  };
}

describe("V5-6.28 — comptage", () => {
  const report = summarize(
    [
      result("src/a.ts", [{ severity: 2, ruleId: "no-explicit-any" }, { severity: 1, ruleId: "no-explicit-any" }]),
      result("src/b.ts", [{ severity: 1, ruleId: "react-hooks/exhaustive-deps" }]),
      result("src/clean.ts", []),
    ],
    cwd,
  );

  it("sépare erreurs et avertissements", () => {
    expect(report.totals).toEqual({ errors: 1, warnings: 2 });
    expect(report.filesLinted).toBe(3);
  });

  it("compte les fichiers sans problème sans les lister", () => {
    expect(report.byFile.map((entry) => entry.key)).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("classe les règles par volume, du plus fréquent au moins fréquent", () => {
    expect(report.byRule[0]).toEqual({ rule: "no-explicit-any", count: 2 });
    expect(report.byRule[1]).toEqual({ rule: "react-hooks/exhaustive-deps", count: 1 });
  });

  it("raccourcit les chemins pour qu'ils se lisent", () => {
    expect(report.messages.every((message) => !message.file.startsWith("/repo"))).toBe(true);
  });

  it("nomme une règle absente plutôt que d'afficher null", () => {
    const orphan = summarize([result("src/c.ts", [{ ruleId: null }])], cwd);
    expect(orphan.byRule[0].rule).toBe("(sans règle)");
  });

  it("rend un rapport vide sur un dépôt propre", () => {
    const clean = summarize([result("src/clean.ts", [])], cwd);
    expect(clean.totals).toEqual({ errors: 0, warnings: 0 });
    expect(clean.byRule).toEqual([]);
    expect(clean.stray).toEqual([]);
  });
});

describe("V5-6.28 — fichiers suspects", () => {
  it("reconnaît les sauvegardes et copies", () => {
    expect(isStrayFile("src/components/old.tsx.bak")).toBe(true);
    expect(isStrayFile("backups/20261124/files/src/lib/auth.ts")).toBe(true);
    expect(isStrayFile("src/lib/auth copy.ts")).toBe(true);
    expect(isStrayFile("src/lib/auth.orig")).toBe(true);
    expect(isStrayFile("legacy/studio/page.tsx")).toBe(true);
  });

  it("reconnaît ce qui vit hors des dossiers livrés", () => {
    expect(isStrayFile("atelier/test.ts")).toBe(true);
    expect(isStrayFile("src/lib/auth.ts")).toBe(false);
    expect(isStrayFile("tests/unit/auth.test.ts")).toBe(false);
    expect(isStrayFile("scripts/build.mjs")).toBe(false);
  });

  it("remonte les fichiers suspects en premier dans le rapport", () => {
    const report = summarize(
      [
        result("src/a.ts", [{ severity: 2, ruleId: "r" }]),
        result("src/old.ts.bak", [{ severity: 2, ruleId: "r" }, { severity: 2, ruleId: "r" }, { severity: 2, ruleId: "r" }]),
      ],
      cwd,
    );
    expect(report.stray.map((entry) => entry.key)).toEqual(["src/old.ts.bak"]);
    expect(report.stray[0].total).toBe(3);
  });
});

describe("V5-6.28 — les problèmes à copier", () => {
  it("montre les erreurs avant les avertissements", () => {
    const report = summarize(
      [
        result("src/a.ts", [{ severity: 1, ruleId: "warn-rule" }]),
        result("src/b.ts", [{ severity: 2, ruleId: "error-rule" }]),
      ],
      cwd,
    );
    expect(firstProblems(report.messages, 2).map((message) => message.rule)).toEqual(["error-rule", "warn-rule"]);
  });

  it("respecte la limite demandée", () => {
    const report = summarize([result("src/a.ts", [{}, {}, {}])], cwd);
    expect(firstProblems(report.messages, 2)).toHaveLength(2);
  });
});

/**
 * V5-6.30 — Le message le plus trompeur d'ESLint.
 *
 * « Definition for rule 'x' was not found » n'accuse pas le code : il accuse la
 * configuration. Encore faut-il le voir, et savoir quelles règles sont en cause.
 */
describe("V5-6.30 — règles citées mais non chargées", () => {
  const report = summarize(
    [
      result("src/a.tsx", [
        { severity: 2, ruleId: "@next/next/no-img-element", message: "Definition for rule '@next/next/no-img-element' was not found." },
        { severity: 2, ruleId: "@next/next/no-img-element", message: "Definition for rule '@next/next/no-img-element' was not found." },
      ]),
      result("src/b.tsx", [
        { severity: 2, ruleId: "jsx-a11y/alt-text", message: "Definition for rule 'jsx-a11y/alt-text' was not found." },
        { severity: 1, ruleId: "no-unused-vars", message: "variable inutilisée" },
      ]),
    ],
    cwd,
  );

  it("regroupe par règle, avec le nombre et les fichiers", () => {
    const missing = missingRuleDefinitions(report.messages);
    expect(missing[0]).toEqual({ rule: "@next/next/no-img-element", count: 2, files: ["src/a.tsx"] });
    expect(missing[1]).toEqual({ rule: "jsx-a11y/alt-text", count: 1, files: ["src/b.tsx"] });
  });

  it("ignore les vrais défauts de code", () => {
    expect(missingRuleDefinitions(report.messages).some((entry) => entry.rule === "no-unused-vars")).toBe(false);
  });

  it("ne rend rien quand tout va bien", () => {
    expect(missingRuleDefinitions(summarize([result("src/clean.ts", [])], cwd).messages)).toEqual([]);
  });
});

/**
 * V5-6.31 — Ce que le diagnostic du poste client a révélé.
 *
 * Deux défauts dans MES outils, découverts grâce à sa sortie :
 *  1. sur Windows, les chemins arrivent avec des `\\`, le préfixe ne se retirait
 *     pas, et **tous** les fichiers étaient classés « suspects » (40 au lieu de 2) ;
 *  2. le projet contenait deux copies de l'application (`quran_work/`,
 *     `audit-reports/backups/`) que `eslint .` analysait — d'où des erreurs qui ne
 *     bougeaient jamais.
 */
describe("V5-6.31 — chemins Windows", () => {
  const windowsCwd = "C:\\Projects\\Quranic-School-Management";

  it("raccourcit un chemin Windows au lieu de le laisser absolu", () => {
    const report = summarize(
      [
        {
          filePath: "C:\\Projects\\Quranic-School-Management\\src\\lib\\auth.ts",
          messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }],
        },
      ],
      windowsCwd,
    );
    expect(report.byFile[0].key).toBe("src/lib/auth.ts");
  });

  it("ne classe plus tout le dépôt en suspect", () => {
    const report = summarize(
      [
        {
          filePath: "C:\\Projects\\Quranic-School-Management\\src\\lib\\auth.ts",
          messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }],
        },
      ],
      windowsCwd,
    );
    expect(report.byFile[0].stray).toBe(false);
    expect(report.stray).toEqual([]);
  });
});

describe("V5-6.31 — arbres secondaires", () => {
  it("repère une copie de l'application par son dossier src/", () => {
    const report = summarize(
      [
        { filePath: `${cwd}/src/a.ts`, messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }] },
        { filePath: `${cwd}/quran_work/src/a.tsx`, messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }] },
        { filePath: `${cwd}/quran_work/src/b.tsx`, messages: [{ severity: 1, ruleId: "r", line: 1, column: 1, message: "m" }] },
        {
          filePath: `${cwd}/audit-reports/backups/x/c.tsx`,
          messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }],
        },
      ],
      cwd,
    );
    const trees = secondaryTrees(report.byFile);
    // Le plus bruyant d'abord : c'est l'ordre dans lequel on va regarder.
    expect(trees).toEqual([
      { root: "quran_work", problems: 2, files: 2 },
      { root: "audit-reports", problems: 1, files: 1 },
    ]);
  });

  it("ne prend pas les dossiers légitimes pour des copies", () => {
    const report = summarize(
      [
        { filePath: `${cwd}/src/a.ts`, messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }] },
        { filePath: `${cwd}/tests/unit/a.test.ts`, messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }] },
        { filePath: `${cwd}/scripts/a.mjs`, messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }] },
      ],
      cwd,
    );
    expect(secondaryTrees(report.byFile)).toEqual([]);
  });

  it("ignore un fichier isolé à la racine, qui n'est pas une copie", () => {
    const report = summarize(
      [{ filePath: `${cwd}/apply-react-games-v3.cjs`, messages: [{ severity: 2, ruleId: "r", line: 1, column: 1, message: "m" }] }],
      cwd,
    );
    expect(secondaryTrees(report.byFile)).toEqual([]);
    // …mais il reste signalé comme suspect : hors des dossiers du projet.
    expect(report.stray).toHaveLength(1);
  });
});
