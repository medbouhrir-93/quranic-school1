import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

/**
 * V5-6.30 — « Definition for rule 'x' was not found ».
 *
 * ESLint ne se contente pas d'ignorer un `// eslint-disable-next-line règle`
 * quand cette règle n'est pas chargée : il le signale comme une **erreur**, une
 * par commentaire. Un dépôt qui en contient quatre-vingt-onze annonce donc
 * quatre-vingt-onze erreurs sans qu'une ligne de code soit en faute.
 *
 * Ces tests tiennent la correction : les règles citées par les commentaires
 * existent toutes, et un commentaire inutile ne produit plus d'avertissement.
 */
const eslint = new ESLint({ cwd: process.cwd() });

async function lint(code: string) {
  const [result] = await eslint.lintText(code, { filePath: `${process.cwd()}/src/__lint_probe__.tsx` });
  return result.messages;
}

describe("V5-6.30 — configuration ESLint", () => {
  it("définit les règles Next, jsx-a11y, react et import citées par les commentaires", async () => {
    const messages = await lint(
      [
        "// eslint-disable-next-line @next/next/no-html-link-for-pages",
        "const a = 1;",
        "// eslint-disable-next-line @next/next/no-img-element",
        "const b = 2;",
        "// eslint-disable-next-line jsx-a11y/alt-text",
        "const c = 3;",
        "// eslint-disable-next-line react/no-unescaped-entities",
        "const d = 4;",
        "// eslint-disable-next-line import/no-unresolved",
        "const e = 5;",
        "export default a + b + c + d + e;",
      ].join("\n"),
    );
    // Aucune erreur de définition, et aucun « unused directive » : la règle
    // existe, elle est simplement désactivée.
    expect(messages).toEqual([]);
  });

  it("ne signale pas comme avertissement un commentaire devenu inutile", async () => {
    const messages = await lint(["// eslint-disable-next-line react-hooks/exhaustive-deps", "export const x = 1;"].join("\n"));
    expect(messages).toEqual([]);
  });

  it("continue de signaler une vraie règle non définie, pour ne rien masquer", async () => {
    const messages = await lint(
      ["// eslint-disable-next-line @typescript-eslint/regle-qui-nexiste-pas", "export const y = 1;"].join("\n"),
    );
    expect(messages).toHaveLength(1);
    expect(messages[0].message).toContain("Definition for rule '@typescript-eslint/regle-qui-nexiste-pas' was not found");
  });

  it("garde les règles du dépôt actives : un `any` reste un avertissement", async () => {
    const messages = await lint("export function f(value: any) { return value; }");
    expect(messages.map((message) => message.ruleId)).toContain("@typescript-eslint/no-explicit-any");
  });

  it("n'active aucune règle Next ou a11y au passage", async () => {
    // Une image sans alt ne doit PAS devenir un problème : on a déclaré les règles,
    // on ne les a pas activées.
    const messages = await lint('export const Image = () => <img src="/logo.png" />;');
    expect(messages).toEqual([]);
  });
});
