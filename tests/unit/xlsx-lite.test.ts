import { describe, expect, it } from "vitest";
import { readXlsx, writeXlsx, zipEntries } from "@/lib/xlsx-lite";

/**
 * V5-6.22 — Lecture et écriture d'un classeur Excel, sans dépendance.
 *
 * Deux risques sont couverts ici :
 *  1. **un fichier qu'on n'a pas écrit nous-mêmes** — Excel et LibreOffice
 *     rangent les textes dans `sharedStrings.xml` et référencent les cellules par
 *     adresse ; on fabrique donc un classeur à leur manière pour vérifier qu'on
 *     le lit ;
 *  2. **les caractères qui cassent un tableur** — accents, espaces insécables,
 *     `<`, `&`, guillemets, cellules vides au milieu d'une ligne.
 */

const encoder = new TextEncoder();

/** Classeur « façon Excel » : textes en chaînes partagées, adresses explicites. */
function excelLikeBook(): Uint8Array {
  const shared = [
    "<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" count=\"6\" uniqueCount=\"6\">",
    "<si><r><t>Nom</t></r><r><t xml:space=\"preserve\"> complet</t></r></si>",
    "<si><t>Âge</t></si>",
    "<si><t>Classe</t></si>",
    "<si><t>Aïcha Diallo</t></si>",
    "<si><t>Classe A</t></si>",
    "</sst>",
  ].join("");

  // Ligne 2 : le nom est en A2, l'âge en C2 (B2 vide), la classe en D2.
  // Ligne 3 : entièrement vide → ignorée.
  // Ligne 4 : nombre brut (pas de type), texte inline.
  const sheet = [
    "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>",
    "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>",
    "<row r=\"1\"><c r=\"A1\" t=\"s\"><v>0</v></c><c r=\"B1\" t=\"s\"><v>1</v></c><c r=\"C1\" t=\"s\"><v>2</v></c></row>",
    "<row r=\"2\"><c r=\"A2\" t=\"s\"><v>3</v></c><c r=\"C2\"><v>9</v></c><c r=\"D2\" t=\"s\"><v>4</v></c></row>",
    "<row r=\"3\"><c r=\"A3\" s=\"1\"/></row>",
    "<row r=\"4\"><c r=\"A4\" t=\"inlineStr\"><is><t>Youssef &amp; Karim</t></is></c><c r=\"C4\"><v>7</v></c></row>",
    "</sheetData></worksheet>",
  ].join("");

  return zipEntries([
    { name: "[Content_Types].xml", data: encoder.encode("<Types/>") },
    { name: "xl/workbook.xml", data: encoder.encode("<workbook/>") },
    { name: "xl/sharedStrings.xml", data: encoder.encode(shared) },
    { name: "xl/worksheets/sheet1.xml", data: encoder.encode(sheet) },
  ]);
}

describe("lire un classeur", () => {
  it("lit un classeur écrit comme Excel l'écrit (chaînes partagées)", () => {
    const result = readXlsx(excelLikeBook());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows[0]).toEqual(["Nom complet", "Âge", "Classe"]);
    // La colonne B est vide : elle garde sa place, sinon la classe se lit « 9 ».
    expect(result.rows[1]).toEqual(["Aïcha Diallo", "", "9", "Classe A"]);
    expect(result.rows[2]).toEqual(["Youssef & Karim", "", "7"]);
  });

  it("ignore les lignes vides et ne renvoie que des lignes utiles", () => {
    const result = readXlsx(excelLikeBook());
    expect(result.ok && result.rows).toBeTruthy();
    if (!result.ok) return;
    expect(result.rows).toHaveLength(3);
  });

  it("relit ce que ce module écrit : accents, virgules, guillemets, chevrons", () => {
    const rows = [
      ["nom", "remarque"],
      ["Aïcha Diallo", "Arrive de Dakar, avec sa sœur"],
      ["Léa <test> & co", 'Guillemets "doubles" et apostrophe \'simple\''],
      ["", "Nom vide mais remarque présente"],
    ];
    const result = readXlsx(writeXlsx(rows));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rows).toEqual(rows);
  });

  it("écrit toujours les mêmes octets pour les mêmes lignes", () => {
    const rows = [["nom", "age"], ["Exemple Élève", "9"]];
    expect(Array.from(writeXlsx(rows))).toEqual(Array.from(writeXlsx(rows)));
  });

  it("retire les caractères de contrôle qui rendraient le classeur illisible", () => {
    const result = readXlsx(writeXlsx([["nom"], ["Aïcha\u0007Diallo"]]));
    expect(result.ok && result.rows[1][0]).toBe("AïchaDiallo");
  });

  it("refuse un fichier qui n'est pas un classeur", () => {
    const result = readXlsx(encoder.encode("nom,age\nAïcha,9\n"));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("classeur Excel");
  });

  it("refuse un fichier vide", () => {
    const result = readXlsx(new Uint8Array());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("vide");
  });

  it("refuse un classeur sans feuille de calcul", () => {
    const result = readXlsx(
      zipEntries([
        { name: "[Content_Types].xml", data: encoder.encode("<Types/>") },
        { name: "xl/sharedStrings.xml", data: encoder.encode("<sst/>") },
      ]),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("feuille");
  });

  it("refuse une feuille vide, en le disant", () => {
    const result = readXlsx(
      zipEntries([
        {
          name: "xl/worksheets/sheet1.xml",
          data: encoder.encode("<worksheet><sheetData><row r=\"1\"><c r=\"A1\" s=\"2\"/></row></sheetData></worksheet>"),
        },
      ]),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("vide");
  });

  it("trouve la première feuille même quand elle n'est pas nommée sheet1", () => {
    const result = readXlsx(
      zipEntries([
        {
          name: "xl/worksheets/sheet3.xml",
          data: encoder.encode(
            "<worksheet><sheetData><row r=\"1\"><c r=\"A1\" t=\"inlineStr\"><is><t>nom</t></is></c></row></sheetData></worksheet>",
          ),
        },
      ]),
    );
    expect(result.ok && result.rows).toEqual([["nom"]]);
    expect(result.ok && result.sheet).toBe("sheet3.xml");
  });

  it("décode les caractères écrits en notation numérique (&#233;)", () => {
    const result = readXlsx(
      zipEntries([
        {
          name: "xl/worksheets/sheet1.xml",
          data: encoder.encode(
            "<worksheet><sheetData><row r=\"1\"><c r=\"A1\" t=\"inlineStr\"><is><t>Num&#233;ro</t></is></c></row></sheetData></worksheet>",
          ),
        },
      ]),
    );
    expect(result.ok && result.rows[0][0]).toBe("Numéro");
  });
});
