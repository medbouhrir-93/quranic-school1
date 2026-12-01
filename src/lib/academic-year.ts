/**
 * V5-6.17 — Années scolaires et réinscriptions : les règles, sans base.
 *
 * Le problème que ce module résout : jusqu'ici, « réinscrire un élève » n'avait
 * aucun sens dans les données. Un élève existait une fois, avec une seule classe,
 * et le passage d'une année à l'autre se faisait en écrasant l'ancien état. Deux
 * conséquences fâcheuses : impossible de savoir qui était inscrit l'an dernier,
 * et impossible de préparer la rentrée suivante sans casser l'année en cours.
 *
 * Trois règles, écrites ici pour être testables et explicables à l'école :
 *
 *  1. **Une seule année active.** Deux rentrées simultanées feraient diverger
 *     toutes les listes (registre, finances, emploi du temps). La base porte
 *     l'invariant (index unique partiel) ; ce module le vérifie avant d'écrire,
 *     pour renvoyer une phrase claire au lieu d'une erreur SQL.
 *  2. **Une inscription par élève et par année.** Réinscrire deux fois met à jour
 *     la même ligne : une école qui reclique ne crée pas de doublon.
 *  3. **Une année clôturée n'accueille plus personne.** On ne « réinscrit » pas
 *     quelqu'un dans le passé : il faudrait rouvrir l'année, et c'est une
 *     décision explicite, tracée.
 */

export const YEAR_STATUSES = ["draft", "active", "closed"] as const;
export type YearStatus = (typeof YEAR_STATUSES)[number];

export const ENROLMENT_STATUSES = ["pending", "confirmed", "refused", "withdrawn"] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export type AcademicYear = {
  id: number;
  school: string;
  label: string;
  startsOn: string;
  endsOn: string;
  status: string;
};

export type StudentRef = {
  id: number;
  name: string;
  admissionNo: string;
  classId: number | null;
  status: string;
};

export type EnrolmentRef = {
  id: number;
  studentId: number;
  yearId: number;
  classId: number | null;
  status: string;
};

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Date réelle (refuse le 31 février), sans dépendre du fuseau du serveur. */
export function isRealDate(value: string): boolean {
  const match = DATE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
}

export const isYearStatus = (value: string): value is YearStatus => (YEAR_STATUSES as readonly string[]).includes(value);
export const isEnrolmentStatus = (value: string): value is EnrolmentStatus => (ENROLMENT_STATUSES as readonly string[]).includes(value);

export type YearCheck =
  | { ok: true; label: string; startsOn: string; endsOn: string }
  | { ok: false; code: string; message: string };

/** Valide une année : libellé, dates réelles, ordre, chevauchement, unicité du libellé. */
export function checkAcademicYear(input: {
  label: string;
  startsOn: string;
  endsOn: string;
  existing?: AcademicYear[];
  ignoreId?: number | null;
}): YearCheck {
  const label = input.label.trim().replace(/\s+/g, " ");
  if (label.length < 4 || label.length > 40) {
    return { ok: false, code: "label_invalid", message: "Le libellé doit contenir entre 4 et 40 caractères (par exemple 2026-2027)." };
  }
  const startsOn = input.startsOn.trim();
  const endsOn = input.endsOn.trim();
  if (!isRealDate(startsOn) || !isRealDate(endsOn)) {
    return { ok: false, code: "date_invalid", message: "Les dates doivent être réelles, au format AAAA-MM-JJ." };
  }
  if (startsOn >= endsOn) {
    return { ok: false, code: "dates_order", message: "La date de fin doit être postérieure à la date de début." };
  }

  const others = (input.existing ?? []).filter((year) => year.id !== (input.ignoreId ?? -1));
  const sameLabel = others.find((year) => year.label.toLowerCase() === label.toLowerCase());
  if (sameLabel) {
    return { ok: false, code: "label_taken", message: `Une année porte déjà ce libellé (n° ${sameLabel.id} · ${sameLabel.label}).` };
  }
  const overlap = others.find((year) => startsOn <= year.endsOn && endsOn >= year.startsOn);
  if (overlap) {
    return {
      ok: false,
      code: "overlap",
      message: `Ces dates chevauchent l'année « ${overlap.label} » (${overlap.startsOn} → ${overlap.endsOn}). Deux années ne peuvent pas se superposer.`,
    };
  }
  return { ok: true, label, startsOn, endsOn };
}

/** « 2026-2027 » → « 2027-2028 » ; libellé libre → chaîne vide (l'école saisit). */
export function nextYearLabel(years: AcademicYear[]): string {
  const candidates = years
    .map((year) => /^(\d{4})\s*[-/]\s*(\d{4})$/.exec(year.label.trim()))
    .filter((match): match is RegExpExecArray => Boolean(match))
    .map((match) => Number(match[1]))
    .sort((a, b) => b - a);
  if (!candidates.length) {
    const year = new Date().getUTCFullYear();
    return `${year}-${year + 1}`;
  }
  const last = candidates[0];
  return `${last + 1}-${last + 2}`;
}

export function activeYear(years: AcademicYear[]): AcademicYear | null {
  return years.find((year) => year.status === "active") ?? null;
}

export function yearStatusLabel(status: string): string {
  if (status === "draft") return "Préparée (non ouverte)";
  if (status === "active") return "Année en cours";
  if (status === "closed") return "Clôturée";
  return `Statut inconnu : ${status}`;
}

export function enrolmentStatusLabel(status: string): string {
  if (status === "pending") return "Réinscription en attente de validation";
  if (status === "confirmed") return "Réinscrit";
  if (status === "refused") return "Réinscription refusée";
  if (status === "withdrawn") return "Retiré de l'année";
  return `Statut inconnu : ${status}`;
}

export type EnrolmentCheck =
  | { ok: true; action: "create" | "update"; reactivates: boolean }
  | { ok: false; code: string; message: string };

/** Peut-on réinscrire cet élève dans cette année ? */
export function checkEnrolment(input: {
  year: AcademicYear | null;
  student: StudentRef | null;
  existing: EnrolmentRef | null;
}): EnrolmentCheck {
  if (!input.year) return { ok: false, code: "year_missing", message: "Année scolaire introuvable." };
  if (input.year.status === "closed") {
    return {
      ok: false,
      code: "year_closed",
      message: `L'année « ${input.year.label} » est clôturée : on ne réinscrit personne dans le passé. Rouvrez-la explicitement si nécessaire.`,
    };
  }
  if (!input.student) return { ok: false, code: "student_missing", message: "Élève introuvable." };
  if (input.existing) {
    if (input.existing.status === "confirmed") {
      return { ok: false, code: "already_enrolled", message: "Cet élève est déjà réinscrit dans cette année." };
    }
    if (input.existing.status === "pending") {
      return { ok: false, code: "already_pending", message: "Une réinscription est déjà en attente pour cet élève." };
    }
    // refusée ou retirée : la même ligne est réutilisée, l'historique de décision
    // est remplacé par la nouvelle demande (une seule inscription par année).
    return { ok: true, action: "update", reactivates: input.student.status === "archived" };
  }
  return { ok: true, action: "create", reactivates: input.student.status === "archived" };
}

/** Effet d'une décision sur le statut de l'élève : réinscrire un archivé le réactive. */
export function studentStatusAfterDecision(input: { studentStatus: string; decision: "confirmed" | "refused" }): string {
  if (input.decision === "confirmed" && (input.studentStatus === "archived" || input.studentStatus === "graduated")) return "active";
  return input.studentStatus;
}

export type RosterState = "not_enrolled" | "pending" | "confirmed" | "refused" | "withdrawn";

export type RosterEntry = {
  studentId: number;
  name: string;
  admissionNo: string;
  studentStatus: string;
  classId: number | null;
  className: string | null;
  enrolmentId: number | null;
  enrolmentStatus: RosterState;
  reactivates: boolean;
};

export type Roster = {
  year: AcademicYear | null;
  entries: RosterEntry[];
  counts: { total: number; notEnrolled: number; pending: number; confirmed: number; refused: number; withdrawn: number };
};

/**
 * Tableau de réinscription d'une année.
 *
 * Les élèves ARCHIVÉS restent listés : ils sont précisément ceux qu'on réinscrit
 * volontairement, et les cacher obligerait l'école à les chercher ailleurs.
 */
export function buildRoster(input: {
  year: AcademicYear | null;
  students: StudentRef[];
  enrollments: EnrolmentRef[];
  classes: { id: number; name: string }[];
}): Roster {
  const classNames = new Map(input.classes.map((entry) => [entry.id, entry.name]));
  const byStudent = new Map<number, EnrolmentRef>();
  for (const enrolment of input.enrollments) {
    if (input.year && enrolment.yearId !== input.year.id) continue;
    byStudent.set(enrolment.studentId, enrolment);
  }

  const entries = input.students.map((student) => {
    const enrolment = byStudent.get(student.id) ?? null;
    const classId = enrolment?.classId ?? student.classId ?? null;
    return {
      studentId: student.id,
      name: student.name,
      admissionNo: student.admissionNo,
      studentStatus: student.status,
      classId,
      className: classId === null ? null : (classNames.get(classId) ?? null),
      enrolmentId: enrolment?.id ?? null,
      enrolmentStatus: (enrolment?.status ?? "not_enrolled") as RosterState,
      reactivates: student.status === "archived" || student.status === "graduated",
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const count = (state: RosterState) => entries.filter((entry) => entry.enrolmentStatus === state).length;
  return {
    year: input.year,
    entries,
    counts: {
      total: entries.length,
      notEnrolled: count("not_enrolled"),
      pending: count("pending"),
      confirmed: count("confirmed"),
      refused: count("refused"),
      withdrawn: count("withdrawn"),
    },
  };
}

export function rosterToCsv(roster: Roster): string {
  const label = roster.year?.label ?? "année inconnue";
  const rows: string[][] = [
    ["Réinscriptions", label],
    ["Élèves", String(roster.counts.total)],
    ["Non réinscrits", String(roster.counts.notEnrolled)],
    ["En attente", String(roster.counts.pending)],
    ["Réinscrits", String(roster.counts.confirmed)],
    [],
    ["N° admission", "Élève", "Classe", "Statut élève", "Réinscription", "Réactivation"],
  ];
  for (const entry of roster.entries) {
    rows.push([
      entry.admissionNo,
      entry.name,
      entry.className ?? "sans classe",
      entry.studentStatus,
      entry.enrolmentStatus === "not_enrolled" ? "non réinscrit" : entry.enrolmentStatus,
      entry.reactivates ? "oui" : "non",
    ]);
  }
  const quote = (value: string) => (/[",;\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return "\uFEFF" + rows.map((row) => row.map(quote).join(",")).join("\r\n");
}
