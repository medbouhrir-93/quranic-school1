import { describe, expect, it } from "vitest";
import {
  INTAKE_COLUMNS,
  INTAKE_LIMIT,
  checkIntakeHeaders,
  intakeSummary,
  intakeTemplateCsv,
  intakeTemplateRows,
  intakeTemplateXlsx,
  ageFromBirthDate,
  normalizeKey,
  normalizePhone,
  parseBirthDate,
  parseGender,
  parseAge,
  parseLevel,
  planIntake,
  planIntakeRows,
  planIntakeXlsx,
  suggestAdmissionNo,
} from "@/lib/enrolment-intake";
import { readXlsx, writeXlsx } from "@/lib/xlsx-lite";

/**
 * V5-6.19 — Nouvelles inscriptions : le fichier de rentrée, ligne par ligne.
 *
 * Ces tests portent sur la seule chose qui compte pour une école : un fichier
 * de 180 lignes qui contient 3 erreurs doit produire 177 inscriptions et 3
 * refus **nommés**, avec les numéros de ligne du tableur. Rien ici ne touche à
 * la base : la fonction est pure, donc reproductible et vérifiable.
 */

const classes = [
  { id: 4, name: "Classe A" },
  { id: 9, name: "Classe B" },
];
const existing = [
  { id: 21, name: "Aïcha Diallo", admissionNo: "NQS-2025-001", status: "active" },
  { id: 22, name: "Youssef Karim", admissionNo: "NQS-2025-002", status: "archived" },
];

const header = "nom,numero_admission,age,niveau,classe,remarque";

function plan(csv: string) {
  return planIntake({ csv, classes, existingStudents: existing });
}

describe("en-tête du fichier", () => {
  it("reconnaît les en-têtes français, accentués et anglais", () => {
    expect(checkIntakeHeaders(["Nom", "Numéro d'admission", "Âge", "Niveau", "Classe", "Remarque"]).ok).toBe(true);
    expect(checkIntakeHeaders(["name", "admission", "age", "level", "class", "note"]).ok).toBe(true);
    expect(checkIntakeHeaders(["élève", "matricule", "ans", "niveau", "classe actuelle"]).ok).toBe(true);
  });

  it("refuse un fichier sans colonne obligatoire, en nommant la colonne", () => {
    const checked = checkIntakeHeaders(["nom", "classe"]);
    expect(checked.ok).toBe(false);
    // V5-6.24 : l'âge OU la date de naissance suffit ; les deux manquent ici.
    expect(checked.missing).toEqual(["age ou date_naissance"]);
    // Le nom, lui, reste indispensable, et son absence est nommée seule.
    expect(checkIntakeHeaders(["classe", "age"]).missing).toEqual(["nom"]);
    // Une date de naissance remplace l'âge sans rien casser.
    expect(checkIntakeHeaders(["nom", "date de naissance"]).ok).toBe(true);
  });

  it("le message d'erreur dit quoi faire, sans code", () => {
    const result = plan("nom,classe\nAïcha,Classe A\n");
    expect(result.ok).toBe(false);
    expect(result.error).toContain("age");
    expect(result.error).toContain("Téléchargez le modèle");
  });

  it("normalise sans accent ni casse pour comparer", () => {
    expect(normalizeKey("Numéro d'Admission")).toBe("numero d'admission");
    expect(normalizeKey("  Classe   A ")).toBe("classe a");
  });

  it("le modèle téléchargé est importable tel quel", () => {
    const csv = intakeTemplateCsv(classes);
    const first = csv.split("\r\n")[0];
    expect(first).toBe(INTAKE_COLUMNS.join(","));
    const result = plan(csv);
    expect(result.error).toBeNull();
    expect(result.entries).toHaveLength(2);
    expect(result.entries.every((entry) => entry.status === "new")).toBe(true);
    expect(result.entries[0].classId).toBe(4);
  });
});

describe("lecture des valeurs", () => {
  it("accepte un âge suivi d'une unité", () => {
    expect(parseAge("9")).toBe(9);
    expect(parseAge("9 ans")).toBe(9);
    expect(parseAge(" 12 ")).toBe(12);
    expect(parseAge("neuf")).toBeNull();
    expect(parseAge("")).toBeNull();
    expect(parseAge("0")).toBeNull();
    expect(parseAge("121")).toBeNull();
  });

  it("accepte un niveau connu, quelle que soit la casse", () => {
    expect(parseLevel("advanced")).toBe("Advanced");
    expect(parseLevel("INTERMEDIATE")).toBe("Intermediate");
    expect(parseLevel("")).toBeNull();
    expect(parseLevel("expert")).toBeNull();
  });

  it("propose un numéro d'admission libre dans la série de l'école", () => {
    expect(suggestAdmissionNo([], 2026)).toBe("NQS-2026-001");
    expect(suggestAdmissionNo(["NQS-2026-001", "NQS-2026-014"], 2026)).toBe("NQS-2026-015");
    expect(suggestAdmissionNo(["NQS-2025-090"], 2026)).toBe("NQS-2026-001");
  });
});

describe("plan d'import", () => {
  it("accepte une ligne saine", () => {
    const result = plan(`${header}\nFatima Zahra,,8,Foundation,Classe B,\n`);
    expect(result.counts).toEqual({ total: 1, new: 1, existing: 0, rejected: 0 });
    expect(result.entries[0]).toMatchObject({ line: 2, name: "Fatima Zahra", age: 8, level: "Foundation", classId: 9, status: "new" });
  });

  it("numérote les lignes comme le tableur : l'en-tête est la ligne 1", () => {
    const result = plan(`${header}\nA,,9,Foundation,,\nB,,neuf,Foundation,,\nC,,10,Foundation,,\n`);
    expect(result.entries.map((entry) => entry.line)).toEqual([2, 3, 4]);
    expect(result.entries[1].status).toBe("rejected");
  });

  it("importe les lignes saines et refuse seulement les fautives, avec la raison", () => {
    const csv = [
      header,
      "Aminata Sow,,7,Foundation,Classe A,",
      "Bakary Traoré,,neuf,Foundation,Classe A,",
      "Céline Moreau,,9,Expert,Classe A,",
      "David Ndiaye,,11,Intermediate,Classe Inconnue,",
      "Esther Mensah,,10,Advanced,Classe B,Arrive de l'école voisine",
    ].join("\n");
    const result = plan(csv);
    expect(result.counts).toEqual({ total: 5, new: 2, existing: 0, rejected: 3 });
    const rejected = result.entries.filter((entry) => entry.status === "rejected");
    expect(rejected.map((entry) => entry.line)).toEqual([3, 4, 5]);
    expect(rejected[0].reason).toContain("Âge illisible");
    expect(rejected[1].reason).toContain("Niveau inconnu");
    expect(rejected[2].reason).toContain("Classe inconnue");
    // Le message cite des classes qui existent vraiment : il aide à corriger.
    expect(rejected[2].reason).toContain("Classe A");
    // La ligne saine porte bien sa remarque.
    expect(result.entries[4].note).toContain("école voisine");
  });

  it("un numéro d'admission déjà pris devient une réinscription, pas un doublon", () => {
    const result = plan(`${header}\nAïcha Diallo,NQS-2025-001,9,Foundation,Classe A,\n`);
    expect(result.entries[0]).toMatchObject({ status: "existing", studentId: 21, admissionNo: "NQS-2025-001" });
    expect(result.counts.existing).toBe(1);
  });

  it("refuse un nom déjà connu quand aucun numéro n'est donné, et donne le numéro à réutiliser", () => {
    const result = plan(`${header}\nYoussef Karim,,12,Intermediate,Classe A,\n`);
    const entry = result.entries[0];
    expect(entry.status).toBe("rejected");
    expect(entry.reason).toContain("NQS-2025-002");
    expect(entry.reason).toContain("réinscrire");
  });

  it("refuse un numéro d'admission répété dans le même fichier, en citant la première ligne", () => {
    const result = plan(`${header}\nPremier Enfant,NQS-2026-500,8,Foundation,Classe A,\nSecond Enfant,NQS-2026-500,9,Foundation,Classe A,\n`);
    expect(result.entries[0].status).toBe("new");
    expect(result.entries[1].status).toBe("rejected");
    expect(result.entries[1].reason).toContain("ligne 2");
  });

  it("accepte un nom connu avec un numéro inconnu : c'est un homonyme, pas un doublon", () => {
    const result = plan(`${header}\nAïcha Diallo,NQS-2026-777,8,Foundation,Classe A,\n`);
    expect(result.entries[0].status).toBe("new");
  });

  it("refuse un nom trop court", () => {
    const result = plan(`${header}\nA,,9,Foundation,Classe A,\n`);
    expect(result.entries[0].status).toBe("rejected");
    expect(result.entries[0].reason).toContain("Nom trop court");
  });

  it("un niveau vide prend le niveau le plus courant, sans refuser la ligne", () => {
    const result = plan(`${header}\nSans Niveau,,9,,Classe A,\n`);
    expect(result.entries[0].status).toBe("new");
    expect(result.entries[0].level).toBe("Foundation");
  });

  it("refuse un fichier vide ou sans ligne d'élève", () => {
    expect(plan("").ok).toBe(false);
    expect(plan("").error).toContain("vide");
    const headerOnly = plan(`${header}\n`);
    expect(headerOnly.ok).toBe(false);
    expect(headerOnly.error).toContain("aucune ligne");
  });

  it("refuse au-delà de la limite, en proposant de découper", () => {
    const rows = Array.from({ length: INTAKE_LIMIT + 1 }, (_, index) => `Élève ${index},,9,Foundation,Classe A,`);
    const result = plan([header, ...rows].join("\n"));
    expect(result.ok).toBe(false);
    expect(result.error).toContain(String(INTAKE_LIMIT));
    expect(result.error).toContain("découpez");
  });

  it("reste silencieux sur un nom vide : la ligne disparaît, elle ne bloque pas", () => {
    const result = plan(`${header}\n,,9,Foundation,Classe A,\n`);
    // Une ligne entièrement vide n'est pas renvoyée par le lecteur CSV ; une
    // ligne avec seulement des cellules vides est refusée et nommée.
    expect(result.counts.total).toBe(1);
    expect(result.entries[0].status).toBe("rejected");
  });

  it("résume le fichier en une phrase lisible", () => {
    const result = plan(`${header}\nAminata Sow,,9,Foundation,Classe A,\nBakary Traoré,,neuf,Foundation,Classe A,\n`);
    expect(intakeSummary(result)).toBe("1 nouvel élève, 1 ligne refusée.");
    expect(intakeSummary({ ok: false, error: "Le fichier est vide.", entries: [], counts: { total: 0, new: 0, existing: 0, rejected: 0 } })).toBe("Le fichier est vide.");
  });
});

/**
 * V5-6.22 — le fichier de rentrée peut être un classeur Excel.
 *
 * La règle tenue ici est simple et c'est la seule qui compte pour l'école : un
 * classeur et un CSV **de même contenu** produisent exactement le même plan.
 * Si un jour les deux formats divergent, ces tests tombent avant la livraison.
 */
describe("import d'un classeur Excel", () => {
  const rowsCsv = [
    ["nom", "numero_admission", "age", "niveau", "classe", "remarque"],
    ["Aminata Sow", "", "9", "Foundation", "Classe A", "Arrive de Dakar, avec sa sœur"],
    ["Bakary Traoré", "", "neuf", "Foundation", "Classe A", ""],
    ["Aïcha Diallo", "NQS-2025-001", "10", "Intermediate", "Classe B", "Déjà connue"],
    ["Moussa Keita", "", "8", "Foundation", "Classe Z", ""],
  ];

  const csvOf = (rows: string[][]) =>
    rows.map((row) => row.map((cell) => (/[",;]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(",")).join("\n") + "\n";

  const fromCsv = (csv: string) => planIntake({ csv, classes, existingStudents: existing });
  const fromXlsx = (rows: string[][]) => planIntakeXlsx({ bytes: writeXlsx(rows), classes, existingStudents: existing });

  it("donne le même plan qu'un CSV de même contenu", () => {
    expect(fromXlsx(rowsCsv)).toEqual(fromCsv(csvOf(rowsCsv)));
  });

  it("nomme les refus avec les numéros de ligne du tableur", () => {
    const result = fromXlsx(rowsCsv);
    expect(result.counts).toEqual({ total: 4, new: 1, existing: 1, rejected: 2 });
    const byLine = new Map(result.entries.map((entry) => [entry.line, entry]));
    expect(byLine.get(3)?.reason).toContain("Âge illisible");
    expect(byLine.get(5)?.reason).toContain("Classe inconnue");
  });

  it("lit un classeur dont les colonnes ont été déplacées", () => {
    const moved = [
      ["Classe", "Nom", "Âge"],
      ["Classe A", "Fatou Camara", "9"],
    ];
    const result = fromXlsx(moved);
    expect(result.ok).toBe(true);
    expect(result.entries[0]).toMatchObject({ name: "Fatou Camara", age: 9, classId: 4, status: "new", line: 2 });
  });

  it("accepte les cellules numériques d'Excel pour l'âge", () => {
    const result = fromXlsx([
      ["nom", "age", "classe"],
      ["Ibrahima Bah", "11", "Classe B"],
    ]);
    expect(result.entries[0].age).toBe(11);
  });

  it("refuse un fichier qui n'est pas un classeur, sans parler de base", () => {
    const result = planIntakeXlsx({ bytes: new TextEncoder().encode("nom,age\nAïcha,9\n"), classes, existingStudents: existing });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("classeur Excel");
    expect(result.entries).toHaveLength(0);
  });

  it("refuse un classeur dont la première feuille est vide", () => {
    const result = fromXlsx([]);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("vide");
  });

  it("refuse un classeur sans les colonnes obligatoires, en nommant la colonne", () => {
    const result = fromXlsx([
      ["nom", "classe"],
      ["Sekou Touré", "Classe A"],
    ]);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("age");
  });

  it("le modèle Excel est importable tel quel, et identique au modèle CSV", () => {
    const model = intakeTemplateXlsx(classes);
    const read = readXlsx(model);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.rows).toEqual(intakeTemplateRows(classes));

    // Le modèle se relit avec le même lecteur que l'école, donc il passe le plan.
    const planned = planIntakeXlsx({ bytes: model, classes, existingStudents: [] });
    expect(planned.ok).toBe(true);
    expect(planned.counts.new).toBe(2);

    // CSV et Excel sortent des lignes identiques : les deux modèles ne divergent pas.
    const csvRows = intakeTemplateCsv(classes)
      .trim()
      .split("\r\n")
      .map((line) => line.split(","));
    expect(csvRows).toEqual(read.rows);
  });

  it("planIntakeRows accepte des lignes déjà lues, sans repasser par un fichier", () => {
    const result = planIntakeRows({
      rows: [
        ["nom", "age"],
        ["Rokia Sy", "10"],
      ],
      classes,
      existingStudents: existing,
    });
    expect(result.entries[0]).toMatchObject({ name: "Rokia Sy", age: 10, status: "new" });
  });
});

/**
 * V5-6.24 — l'identité de l'élève : date de naissance, sexe, tuteur, téléphone.
 *
 * Trois pièges réels sont couverts ici :
 *  1. Excel ne stocke pas « 04/03/2016 » mais un nombre de jours — notre lecteur
 *     de classeur rend ce nombre ;
 *  2. les écoles écrivent le sexe de dix façons (F, fille, féminin, fé …) ;
 *  3. un téléphone n'est pas un nombre : il garde ses espaces et son indicatif.
 */
describe("V5-6.24 — identité de l'élève", () => {
  const TODAY = new Date("2026-11-27T12:00:00Z");

  it("lit les trois écritures humaines d'une date, et le nombre d'Excel", () => {
    expect(parseBirthDate("2016-03-04", TODAY)).toEqual({ ok: true, iso: "2016-03-04" });
    expect(parseBirthDate("04/03/2016", TODAY)).toEqual({ ok: true, iso: "2016-03-04" });
    expect(parseBirthDate("4-3-2016", TODAY)).toEqual({ ok: true, iso: "2016-03-04" });
    expect(parseBirthDate("04.03.2016", TODAY)).toEqual({ ok: true, iso: "2016-03-04" });
    // 43831 = 1er janvier 2020 dans le calendrier d'Excel.
    expect(parseBirthDate("43831", TODAY)).toEqual({ ok: true, iso: "2020-01-01" });
  });

  it("refuse une date impossible ou invraisemblable, sans la corriger tout seul", () => {
    expect(parseBirthDate("31/02/2016", TODAY).ok).toBe(false);
    expect(parseBirthDate("2018", TODAY).ok).toBe(false); // une année seule n'est pas une date
    expect(parseBirthDate("01/01/2030", TODAY).ok).toBe(false); // dans le futur
    expect(parseBirthDate("01/01/1820", TODAY).ok).toBe(false); // avant 1950 : conversion ratée
    expect(parseBirthDate("", "" as unknown as Date).ok).toBe(false);
  });

  it("déduit l'âge de la date de naissance, anniversaire compris", () => {
    expect(ageFromBirthDate("2016-03-04", TODAY)).toBe(10);
    expect(ageFromBirthDate("2016-11-28", TODAY)).toBe(9); // anniversaire demain : encore 9 ans
    expect(ageFromBirthDate("2016-11-27", TODAY)).toBe(10); // anniversaire le jour même
  });

  it("ramène le sexe écrit par l'école à ce que la base connaît", () => {
    for (const raw of ["F", "f", "fille", "Féminin", "féminine", "female", "Girl"]) {
      expect(parseGender(raw), raw).toBe("female");
    }
    for (const raw of ["M", "m", "garçon", "Masculin", "male", "boy"]) {
      expect(parseGender(raw), raw).toBe("male");
    }
    expect(parseGender("")).toBeNull();
    expect(parseGender("autre")).toBeNull();
  });

  it("garde le téléphone tel que l'école l'écrit, refuse ce qui n'en est pas un", () => {
    expect(normalizePhone("+1 514 555 0123")).toEqual({ ok: true, phone: "+1 514 555 0123" });
    expect(normalizePhone("514-555-0123")).toEqual({ ok: true, phone: "514-555-0123" });
    expect(normalizePhone("")).toEqual({ ok: true, phone: "" });
    expect(normalizePhone("123").ok).toBe(false);
    expect(normalizePhone("tuteur@example.com").ok).toBe(false);
  });

  const withIdentity = (rows: string[][]) => planIntakeRows({ rows, classes, existingStudents: existing });

  it("remplit l'identité depuis le fichier, sans rien inventer", () => {
    const plan = withIdentity([
      ["nom", "age", "date_naissance", "sexe", "tuteur", "téléphone du tuteur"],
      ["Aminata Sow", "9", "04/03/2016", "F", "Mariam Sow", "+1 514 555 0123"],
    ]);
    expect(plan.ok).toBe(true);
    expect(plan.entries[0]).toMatchObject({
      name: "Aminata Sow",
      age: 9,
      birthDate: "2016-03-04",
      gender: "female",
      guardianName: "Mariam Sow",
      guardianPhone: "+1 514 555 0123",
      status: "new",
    });
  });

  it("se passe d'âge quand la date de naissance est là", () => {
    const plan = withIdentity([
      ["nom", "date de naissance"],
      ["Sekou Touré", "12/06/2018"],
    ]);
    expect(plan.ok).toBe(true);
    expect(plan.entries[0].age).toBe(8);
    expect(plan.entries[0].birthDate).toBe("2018-06-12");
  });

  it("accepte toujours l'ancien fichier à six colonnes, sans identité", () => {
    const plan = withIdentity([["nom", "age"], ["Rokia Sy", "10"]]);
    expect(plan.entries[0]).toMatchObject({ birthDate: null, gender: null, guardianName: "", guardianPhone: "" });
  });

  it("nomme chaque refus d'identité, avec le numéro de ligne", () => {
    const plan = withIdentity([
      ["nom", "age", "date_naissance", "sexe", "téléphone du tuteur"],
      ["Élève A", "9", "31/02/2016", "", ""],
      ["Élève B", "9", "", "autre", ""],
      ["Élève C", "9", "", "", "tuteur@example.com"],
    ]);
    const byLine = new Map(plan.entries.map((entry) => [entry.line, entry]));
    expect(byLine.get(2)?.reason).toContain("Date de naissance");
    expect(byLine.get(2)?.reason).toContain("JJ/MM/AAAA");
    expect(byLine.get(3)?.reason).toContain("Sexe inconnu");
    expect(byLine.get(4)?.reason).toContain("Téléphone du tuteur");
    // Les trois lignes sont refusées, mais chacune avec sa raison.
    expect(plan.counts.rejected).toBe(3);
  });

  it("inclut les colonnes d'identité dans les deux modèles, remplis d'un exemple", () => {
    const rows = intakeTemplateRows(classes);
    expect(rows[0]).toEqual([
      "nom",
      "numero_admission",
      "age",
      "date_naissance",
      "sexe",
      "niveau",
      "classe",
      "tuteur",
      "telephone_tuteur",
      "remarque",
    ]);
    // Le modèle se relit sans erreur : aucune de ses lignes d'exemple n'est refusée
    // pour un motif d'identité.
    const plan = withIdentity(rows);
    expect(plan.counts.rejected).toBe(0);
    expect(plan.entries[0]).toMatchObject({ birthDate: "2016-03-04", gender: "female" });
  });
});
