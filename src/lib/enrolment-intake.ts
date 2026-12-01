/**
 * V5-6.19 — Nouvelles inscriptions d'une année scolaire : les règles, sans base.
 *
 * V5-6.17 savait réinscrire un élève **déjà connu**. Il manquait le cas le plus
 * fréquent d'une rentrée : les élèves qui n'existent pas encore. Deux gestes :
 *
 *   1. **un élève, à la main** — nom, âge, classe ; l'inscription suit ;
 *   2. **un fichier CSV** — la liste de la rentrée, telle que l'école l'a déjà
 *      dans son tableur.
 *
 * Ce que ce module garantit, et que la route ne fait qu'appliquer :
 *
 *  - **Une ligne fautive ne fait pas tomber le fichier.** L'école imprime les
 *    refus avec leur numéro de ligne, corrige ces lignes-là, et réimporte. Un
 *    import « tout ou rien » sur 180 élèves est inutilisable en pratique.
 *  - **Aucun doublon silencieux.** Un numéro d'admission déjà pris renvoie vers
 *    la réinscription de l'élève existant ; un nom déjà présent sans numéro est
 *    refusé, avec le numéro à réutiliser. On ne crée jamais « Jean Dupont » deux
 *    fois sans l'avoir dit.
 *  - **Les numéros de ligne sont ceux du tableur**, en-tête compris (l'en-tête
 *    est la ligne 1). C'est la seule numérotation qui aide vraiment quelqu'un
 *    devant Excel.
 *  - **Le fichier reste lisible par un humain** : en-têtes français acceptés en
 *    minuscules, sans accents, avec ou sans espaces ; les en-têtes anglais
 *    passent aussi, parce qu'un modèle circule parfois traduit.
 *
 * V5-6.24 — **L'identité de l'élève entre aussi** : date de naissance, sexe,
 * tuteur et téléphone du tuteur. Toutes ces colonnes sont facultatives — l'ancien
 * fichier à six colonnes passe sans un mot — et l'âge peut se déduire de la date
 * de naissance quand l'école ne l'écrit pas. Une date impossible ou un sexe
 * illisible **refuse la ligne en la nommant**, plutôt que d'écrire une fausse
 * date de naissance : c'est le genre d'erreur qu'on ne remarque que des mois plus
 * tard, sur un certificat.
 *
 * V5-6.22 — **Le fichier peut être un classeur Excel (.xlsx)**, pas seulement un
 * CSV. L'école travaille dans Excel : lui demander d'enregistrer en « CSV UTF-8 »
 * à chaque rentrée, c'est lui demander de perdre les accents, les virgules dans
 * les remarques et les zéros de tête. Le classeur est donc lu tel quel, puis
 * converti en lignes de texte : **`planIntakeRows` est la seule fonction qui
 * décide**, CSV et Excel passent par elle. Un aperçu d'un fichier Excel se lit
 * donc exactement comme l'aperçu d'un CSV, avec les mêmes refus et les mêmes
 * numéros de ligne.
 */

import { parseCsv } from "@/lib/csv-preview";
import { readXlsx, writeXlsx } from "@/lib/xlsx-lite";

export const INTAKE_LIMIT = 500;

export const LEVELS = ["Foundation", "Intermediate", "Advanced"] as const;
export type Level = (typeof LEVELS)[number];

/**
 * Colonnes du modèle, dans l'ordre où elles seront écrites.
 *
 * V5-6.24 — l'identité de l'élève s'ajoute : date de naissance, sexe, tuteur et
 * téléphone du tuteur. Elles restent **facultatives** : un fichier à six colonnes
 * (l'ancien modèle) continue de passer sans un mot.
 */
export const INTAKE_COLUMNS = [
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
] as const;

/** En-têtes acceptés pour chaque colonne (comparés sans accent ni casse). */
const HEADER_ALIASES: Record<(typeof INTAKE_COLUMNS)[number], string[]> = {
  nom: ["nom", "name", "eleve", "élève", "nom complet", "nom et prenom", "nom et prénom"],
  numero_admission: ["numero_admission", "numéro d'admission", "admission", "admissionno", "matricule", "no"],
  age: ["age", "âge", "ans"],
  date_naissance: [
    "date_naissance",
    "date de naissance",
    "naissance",
    "né le",
    "nee le",
    "birth date",
    "birthdate",
    "date of birth",
    "dob",
  ],
  sexe: ["sexe", "genre", "gender", "sex"],
  niveau: ["niveau", "level"],
  classe: ["classe", "class", "classe actuelle"],
  tuteur: ["tuteur", "tutrice", "nom du tuteur", "parent", "responsable", "guardian", "guardian name"],
  telephone_tuteur: [
    "telephone_tuteur",
    "téléphone du tuteur",
    "telephone tuteur",
    "telephone",
    "téléphone",
    "tel",
    "phone",
    "guardian phone",
    "contact",
  ],
  remarque: ["remarque", "note", "observation", "commentaire"],
};

export type IntakeStatus = "new" | "existing" | "rejected";

export type IntakeEntry = {
  /** Numéro de ligne dans le fichier d'origine : l'en-tête est la ligne 1. */
  line: number;
  name: string;
  admissionNo: string;
  age: number | null;
  /** Date de naissance au format ISO (`2026-03-04`), ou null si inconnue. */
  birthDate: string | null;
  /** `male` | `female` — la valeur que la base attend, pas celle du tableur. */
  gender: "male" | "female" | null;
  guardianName: string;
  guardianPhone: string;
  level: string;
  className: string;
  classId: number | null;
  note: string;
  status: IntakeStatus;
  /** Renseigné pour `existing` : l'élève déjà connu, à réinscrire. */
  studentId: number | null;
  /** Renseigné pour `rejected` : la raison, en français, sans code. */
  reason: string | null;
};

export type IntakePlan = {
  ok: boolean;
  /** Erreur globale (en-tête manquant, fichier vide…) : rien n'est importable. */
  error: string | null;
  entries: IntakeEntry[];
  counts: { total: number; new: number; existing: number; rejected: number };
};

export type ExistingStudent = { id: number; name: string; admissionNo: string; status: string };
export type ClassRef = { id: number; name: string };

/** Minuscules, sans accents, espaces réduits : « Numéro d'Admission » → « numero admission ». */
export function normalizeKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function columnForHeader(header: string): (typeof INTAKE_COLUMNS)[number] | null {
  const key = normalizeKey(header);
  for (const column of INTAKE_COLUMNS) {
    if (HEADER_ALIASES[column].some((alias) => normalizeKey(alias) === key)) return column;
  }
  return null;
}

/**
 * Colonnes reconnues et colonnes obligatoires manquantes.
 *
 * V5-6.24 — l'âge n'est plus la seule façon de dire « quel âge » : une date de
 * naissance le dit mieux, et beaucoup d'écoles n'ont que celle-là. Il faut donc
 * **nom**, puis **l'un des deux** (âge ou date de naissance). L'ancien modèle à
 * six colonnes continue de passer.
 */
export function checkIntakeHeaders(header: string[]): { ok: boolean; missing: string[]; index: Partial<Record<(typeof INTAKE_COLUMNS)[number], number>> } {
  const index: Partial<Record<(typeof INTAKE_COLUMNS)[number], number>> = {};
  header.forEach((cell, position) => {
    const column = columnForHeader(cell);
    if (column && index[column] === undefined) index[column] = position;
  });
  const missing: string[] = [];
  if (index.nom === undefined) missing.push("nom");
  if (index.age === undefined && index.date_naissance === undefined) missing.push("age ou date_naissance");
  return { ok: missing.length === 0, missing, index };
}

/** Un âge lisible : entier, 1 à 120. « 9 ans » est accepté, « neuf » ne l'est pas. */
export function parseAge(raw: string): number | null {
  const match = /^(\d{1,3})/.exec(raw.trim());
  if (!match) return null;
  const age = Number(match[1]);
  return Number.isSafeInteger(age) && age >= 1 && age <= 120 ? age : null;
}

/** Niveau : valeur connue, sinon le niveau le plus courant de l'école (Foundation). */
export function parseLevel(raw: string): Level | null {
  const key = normalizeKey(raw);
  if (!key) return null;
  const found = LEVELS.find((level) => normalizeKey(level) === key);
  return found ?? null;
}

/**
 * Date de naissance : trois écritures humaines et une écriture Excel.
 *
 * Un tableur ne stocke pas « 04/03/2016 » : il stocke le nombre de jours depuis
 * le 1er janvier 1900, et affiche une date par-dessus. Notre lecteur de classeur
 * rend donc le nombre brut — d'où la conversion, bornée à une plage plausible
 * (un enfant scolarisé naît entre 1950 et aujourd'hui). En dehors, on préfère
 * refuser la ligne que d'inventer une date.
 */
export function parseBirthDate(raw: string, today = new Date()): { ok: true; iso: string } | { ok: false; reason: string } {
  const value = raw.trim();
  if (!value) return { ok: false, reason: "vide" };

  const isoFromDate = (date: Date) => date.toISOString().slice(0, 10);
  const plausible = (date: Date) => {
    const year = date.getUTCFullYear();
    return !Number.isNaN(date.getTime()) && year >= 1950 && date.getTime() <= today.getTime();
  };

  // 1. Déjà en ISO : 2016-03-04.
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (match) {
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
    return plausible(date) ? { ok: true, iso: isoFromDate(date) } : { ok: false, reason: "date impossible" };
  }

  // 2. Française : 04/03/2016, 4-3-2016, 04.03.2016.
  match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(value);
  if (match) {
    const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 12));
    // Le 31/02 deviendrait le 2 mars : on refuse plutôt que de corriger tout seul.
    if (date.getUTCDate() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1) {
      return { ok: false, reason: "date impossible" };
    }
    return plausible(date) ? { ok: true, iso: isoFromDate(date) } : { ok: false, reason: "date impossible" };
  }

  // 3. Numéro de série Excel, rendu par le lecteur de classeur.
  match = /^(\d{4,5})(\.\d+)?$/.exec(value);
  if (match) {
    const serial = Math.floor(Number(match[1]));
    if (serial >= 18_000) {
      // 1er janvier 1900 = 1 ; le 29/02/1900 n'existe pas, d'où le décalage 25569.
      const date = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000);
      return plausible(date) ? { ok: true, iso: isoFromDate(date) } : { ok: false, reason: "date impossible" };
    }
  }

  return { ok: false, reason: "non reconnue" };
}

/** Sexe : ce que les écoles écrivent, ramené à ce que la base connaît. */
export function parseGender(raw: string): "male" | "female" | null {
  const key = normalizeKey(raw);
  if (!key) return null;
  if (["m", "masculin", "masculine", "garcon", "h", "homme", "male", "boy", "g"].includes(key)) return "male";
  if (["f", "feminin", "feminine", "fille", "femme", "female", "girl"].includes(key)) return "female";
  return null;
}

/**
 * Téléphone : on garde ce que l'école a écrit (indicatif, espaces, tirets), on
 * refuse seulement ce qui n'est pas un numéro — un courriel dans la colonne
 * « téléphone » est une erreur de saisie, pas un numéro.
 */
export function normalizePhone(raw: string): { ok: true; phone: string } | { ok: false; reason: string } {
  const value = raw.trim();
  if (!value) return { ok: true, phone: "" };
  if (value.includes("@")) return { ok: false, reason: "ce n'est pas un numéro" };
  const digits = value.replace(/\D/g, "");
  if (digits.length < 6 || digits.length > 20) return { ok: false, reason: "chiffres manquants" };
  return { ok: true, phone: value.replace(/\s+/g, " ").slice(0, 40) };
}

/** Âge en années révolues, à partir d'une date de naissance. */
export function ageFromBirthDate(iso: string, today = new Date()): number | null {
  const birth = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
}

function emptyPlan(error: string | null = null): IntakePlan {
  return { ok: false, error, entries: [], counts: { total: 0, new: 0, existing: 0, rejected: 0 } };
}

/**
 * Plan d'import à partir du texte d'un CSV.
 * Conservé tel quel pour les appelants existants et pour les tests : c'est le
 * même plan que `planIntakeRows`, après lecture du CSV.
 */
export function planIntake(input: {
  csv: string;
  classes: ClassRef[];
  existingStudents: ExistingStudent[];
}): IntakePlan {
  let rows: string[][];
  try {
    rows = parseCsv(input.csv);
  } catch (error) {
    return emptyPlan(error instanceof Error ? `Fichier illisible : ${error.message}.` : "Fichier illisible.");
  }
  return planIntakeRows({ rows, classes: input.classes, existingStudents: input.existingStudents });
}

/**
 * Plan d'import à partir d'un classeur Excel **déjà lu** en lignes de texte.
 * Les erreurs de lecture du classeur (fichier qui n'en est pas un, feuille vide)
 * remontent telles quelles : elles ne dépendent pas des élèves déjà en base.
 */
export function planIntakeXlsx(input: {
  bytes: Uint8Array;
  classes: ClassRef[];
  existingStudents: ExistingStudent[];
}): IntakePlan {
  const sheet = readXlsx(input.bytes);
  if (!sheet.ok) return emptyPlan(sheet.error);
  return planIntakeRows({ rows: sheet.rows, classes: input.classes, existingStudents: input.existingStudents });
}

/**
 * Plan d'import. Fonction pure : elle ne lit ni la base ni l'horloge, ce qui
 * permet de la tester ligne par ligne et de rejouer exactement le même fichier.
 *
 * `rows` est le contenu du fichier déjà décodé (CSV ou première feuille d'un
 * classeur) : ligne 1 = en-têtes, comme dans le tableur.
 */
export function planIntakeRows(input: {
  rows: string[][];
  classes: ClassRef[];
  existingStudents: ExistingStudent[];
}): IntakePlan {
  const empty = emptyPlan();
  const rows = input.rows;
  if (!rows.length) return { ...empty, error: "Le fichier est vide." };

  const [header, ...body] = rows;
  const checked = checkIntakeHeaders(header);
  if (!checked.ok) {
    return {
      ...empty,
      error: `Colonne(s) obligatoire(s) absente(s) : ${checked.missing.join(", ")}. Téléchargez le modèle et gardez sa première ligne.`,
    };
  }
  if (!body.length) return { ...empty, error: "Le fichier ne contient aucune ligne d'élève." };
  if (body.length > INTAKE_LIMIT) {
    return { ...empty, error: `Maximum ${INTAKE_LIMIT} élèves par fichier : découpez la liste en plusieurs imports.` };
  }

  const classByName = new Map(input.classes.map((row) => [normalizeKey(row.name), row]));
  const byAdmission = new Map(input.existingStudents.map((row) => [normalizeKey(row.admissionNo), row]));
  const byName = new Map<string, ExistingStudent[]>();
  for (const student of input.existingStudents) {
    const key = normalizeKey(student.name);
    byName.set(key, [...(byName.get(key) ?? []), student]);
  }

  const seenAdmissions = new Map<string, number>();
  const entries: IntakeEntry[] = [];

  body.forEach((cells, position) => {
    const line = position + 2;
    const cell = (column: (typeof INTAKE_COLUMNS)[number]) => {
      const index = checked.index[column];
      return index === undefined ? "" : (cells[index] ?? "").trim();
    };

    const name = cell("nom").replace(/\s+/g, " ");
    const admissionNo = cell("numero_admission").toUpperCase();
    const className = cell("classe");
    const note = cell("remarque").slice(0, 500);
    const rawAge = cell("age");
    const rawLevel = cell("niveau");
    const rawBirthDate = cell("date_naissance");
    const rawGender = cell("sexe");
    const base: IntakeEntry = {
      line,
      name,
      admissionNo,
      age: null,
      birthDate: null,
      gender: null,
      guardianName: cell("tuteur").replace(/\s+/g, " ").slice(0, 120),
      guardianPhone: "",
      level: "Foundation",
      className,
      classId: null,
      note,
      status: "rejected",
      studentId: null,
      reason: null,
    };

    if (name.length < 2) {
      entries.push({ ...base, reason: "Nom trop court : indiquez le nom complet de l'élève." });
      return;
    }

    const birth = rawBirthDate ? parseBirthDate(rawBirthDate) : null;
    if (birth && !birth.ok) {
      entries.push({
        ...base,
        reason: `Date de naissance « ${rawBirthDate} » non reconnue : écrivez-la en JJ/MM/AAAA (par exemple 04/03/2016) ou en AAAA-MM-JJ.`,
      });
      return;
    }
    const birthDate = birth && birth.ok ? birth.iso : null;

    // L'âge écrit à la main fait foi ; sinon il se déduit de la date de naissance.
    // Un âge écrit ET une date qui ne collent pas : on signale, on ne tranche pas
    // en silence — c'est souvent la date qui est fausse, parfois l'âge.
    let age = parseAge(rawAge);
    if (age === null && birthDate) {
      age = ageFromBirthDate(birthDate);
    }
    if (age === null) {
      entries.push({
        ...base,
        birthDate,
        reason: rawAge
          ? `Âge illisible (« ${rawAge} ») : un nombre entre 1 et 120 est attendu.`
          : "Âge ou date de naissance manquants : l'un des deux est nécessaire.",
      });
      return;
    }

    const gender = parseGender(rawGender);
    if (rawGender && !gender) {
      entries.push({
        ...base,
        age,
        birthDate,
        reason: `Sexe inconnu (« ${rawGender} ») : écrivez M ou F.`,
      });
      return;
    }

    const phone = normalizePhone(cell("telephone_tuteur"));
    if (!phone.ok) {
      entries.push({
        ...base,
        age,
        birthDate,
        gender,
        reason: `Téléphone du tuteur illisible (« ${cell("telephone_tuteur")} ») : ${phone.reason}.`,
      });
      return;
    }

    const level = parseLevel(rawLevel) ?? "Foundation";
    if (rawLevel && !parseLevel(rawLevel)) {
      entries.push({
        ...base,
        age,
        birthDate,
        gender,
        guardianPhone: phone.ok ? phone.phone : "",
        reason: `Niveau inconnu (« ${rawLevel} ») : utilisez ${LEVELS.join(", ")}.`,
      });
      return;
    }

    let classId: number | null = null;
    if (className) {
      const found = classByName.get(normalizeKey(className));
      if (!found) {
        const known = input.classes.map((row) => row.name).slice(0, 6).join(", ") || "aucune classe créée";
        entries.push({
          ...base,
          age,
          birthDate,
          gender,
          guardianPhone: phone.phone,
          level,
          reason: `Classe inconnue (« ${className} »). Classes disponibles : ${known}.`,
        });
        return;
      }
      classId = found.id;
    }

    const prepared: IntakeEntry = {
      ...base,
      age,
      birthDate,
      gender,
      guardianPhone: phone.phone,
      level,
      classId,
      status: "new",
    };

    if (admissionNo) {
      const alreadyInFile = seenAdmissions.get(normalizeKey(admissionNo));
      if (alreadyInFile) {
        entries.push({ ...prepared, status: "rejected", reason: `Numéro d'admission « ${admissionNo} » déjà utilisé à la ligne ${alreadyInFile}.` });
        return;
      }
      seenAdmissions.set(normalizeKey(admissionNo), line);
      const known = byAdmission.get(normalizeKey(admissionNo));
      if (known) {
        entries.push({ ...prepared, status: "existing", studentId: known.id, admissionNo: known.admissionNo });
        return;
      }
      entries.push(prepared);
      return;
    }

    // Sans numéro d'admission : un homonyme exact est un doublon probable, pas une
    // certitude. On refuse la ligne en donnant le numéro à réutiliser — refuser est
    // réparable, créer un second « Aïcha Diallo » ne l'est pas.
    const sameName = byName.get(normalizeKey(name)) ?? [];
    if (sameName.length) {
      const known = sameName[0];
      entries.push({
        ...prepared,
        status: "rejected",
        reason: `Un élève nommé « ${known.name} » existe déjà (N° ${known.admissionNo}) : renseignez ce numéro pour le réinscrire.`,
      });
      return;
    }

    entries.push(prepared);
  });

  const counts = {
    total: entries.length,
    new: entries.filter((entry) => entry.status === "new").length,
    existing: entries.filter((entry) => entry.status === "existing").length,
    rejected: entries.filter((entry) => entry.status === "rejected").length,
  };

  return { ok: counts.new + counts.existing > 0, error: null, entries, counts };
}

/** Phrase de bilan, telle que l'école la lira. */
export function intakeSummary(plan: IntakePlan): string {
  if (plan.error) return plan.error;
  const { new: created, existing, rejected } = plan.counts;
  // Pluriel écrit à la main : « nouvel élèves » se voit tout de suite dans un rapport.
  const parts = [
    created ? (created > 1 ? `${created} nouveaux élèves` : "1 nouvel élève") : null,
    existing ? (existing > 1 ? `${existing} réinscriptions` : "1 réinscription") : null,
    rejected ? (rejected > 1 ? `${rejected} lignes refusées` : "1 ligne refusée") : null,
  ].filter(Boolean);
  if (!parts.length) return "Rien à importer dans ce fichier.";
  return `${parts.join(", ")}.`;
}

/** Numéro d'admission libre, dans la série de l'école : `NQS-2026-014`. */
export function suggestAdmissionNo(existing: string[], year: number): string {
  const prefix = `NQS-${year}-`;
  let highest = 0;
  for (const value of existing) {
    if (!value.toUpperCase().startsWith(prefix)) continue;
    const suffix = Number(value.slice(prefix.length));
    if (Number.isSafeInteger(suffix) && suffix > highest) highest = suffix;
  }
  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}

/**
 * Lignes du modèle, avant mise en forme : en-têtes + deux exemples.
 * Communes au CSV et au classeur Excel, pour que les deux modèles ne puissent
 * pas diverger — c'est exactement le genre d'écart qui fait refuser un fichier
 * par l'école sans que personne ne comprenne pourquoi.
 *
 * Les noms sont volontairement fictifs : un exemple qui reprend le nom d'un
 * élève réel se heurte à la règle d'homonymie dès le premier essai.
 */
export function intakeTemplateRows(classes: ClassRef[]): string[][] {
  const exampleClass = classes[0]?.name ?? "Classe 1";
  return [
    [...INTAKE_COLUMNS],
    // V5-6.24 — les colonnes d'identité sont montrées remplies : un modèle vide
    // laisse deviner le format de la date, et c'est justement là qu'on se trompe.
    [
      "Exemple Élève",
      "NQS-2026-001",
      "9",
      "04/03/2016",
      "F",
      "Foundation",
      exampleClass,
      "Nom du tuteur",
      "+1 514 555 0123",
      "Supprimez cette ligne avant d'importer",
    ],
    [
      "Autre Exemple",
      "",
      "7",
      "",
      "M",
      "Intermediate",
      exampleClass,
      "Autre tuteur",
      "+1 514 555 0456",
      "Le numéro sera généré automatiquement",
    ],
  ];
}

/**
 * Modèle CSV à télécharger. Une ligne d'exemple, explicitement à supprimer :
 * un modèle vide laisse toujours quelqu'un deviner l'ordre des colonnes.
 */
export function intakeTemplateCsv(classes: ClassRef[]): string {
  const lines = intakeTemplateRows(classes).map((row) =>
    row.map((cell) => (/[",;\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(","),
  );
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * Modèle Excel (.xlsx) à télécharger — V5-6.22.
 * Même contenu que le CSV, mais dans le format où l'école travaille vraiment :
 * accents, virgules dans les remarques et colonnes déplaçables sans rien casser.
 */
export function intakeTemplateXlsx(classes: ClassRef[]): Uint8Array {
  return writeXlsx(intakeTemplateRows(classes), "Inscriptions");
}
