/**
 * V5-6.27 — Qui peut être « le titulaire absent », et qui peut le remplacer.
 *
 * Le formulaire de remplacement proposait **tous** les enseignants dans la liste
 * « Titulaire (absent) », alors que la classe sait déjà qui la tient. On pouvait
 * donc enregistrer qu'un professeur absent était le titulaire d'une classe qu'il
 * n'enseigne pas — un état qui n'existe pas dans l'école.
 *
 * Règle retenue, et c'est celle de la direction :
 *  - **Titulaire (absent)** : seulement le ou les titulaires de la classe choisie.
 *    Un seul choix la plupart du temps (une classe a un titulaire), plusieurs pour
 *    une Halaqa qui se tient à deux.
 *  - **Remplaçant** : **tout enseignant de l'école**, sauf le titulaire lui-même.
 *    C'est de la gestion d'imprévu : restreindre les remplaçants au même niveau ou
 *    à la même matière rendrait le remplacement impossible au dernier moment.
 *
 * Les deux fonctions sont pures : la liste est calculée sans accès réseau ni
 * horloge, donc testable, et le composant ne fait qu'afficher le résultat.
 */

export type TeacherChoice = { id: number; name: string };

export type GroupChoice = {
  id: number;
  name: string;
  /** Enseignants rattachés à la classe/Halaqa — les titulaires. */
  teacherIds?: number[];
  /** Noms des titulaires, y compris ceux qui n'ont pas encore de compte. */
  holderNames?: string[];
};

export type HolderSelection = {
  /** Choix proposés pour « titulaire absent ». */
  options: TeacherChoice[];
  /**
   * `true` quand la classe n'a aucun titulaire rattaché à un compte : la liste
   * retombe alors sur tous les enseignants, et l'écran doit le dire.
   */
  fallback: boolean;
  /**
   * Titulaires connus par leur nom mais sans compte utilisateur : ils ne peuvent
   * pas être choisis, mais peuvent être nommés (« M. X, sans compte »).
   */
  missingAccounts: string[];
};

const byName = (a: TeacherChoice, b: TeacherChoice) => a.name.localeCompare(b.name, "fr");

/**
 * Le choix du titulaire absent, pour une classe donnée.
 *
 * `group` absent (aucune classe choisie) → liste vide : mieux vaut inviter à
 * choisir une classe que proposer n'importe qui.
 */
export function holderOptions(group: GroupChoice | undefined, teachers: TeacherChoice[]): HolderSelection {
  if (!group) return { options: [], fallback: false, missingAccounts: [] };

  const ids = new Set(group.teacherIds ?? []);
  const attached = teachers.filter((teacher) => ids.has(teacher.id)).sort(byName);
  if (attached.length) return { options: attached, fallback: false, missingAccounts: [] };

  // Aucun titulaire joignable : soit la classe n'en a pas, soit le titulaire n'a
  // pas de compte. On ne bloque pas la direction (le remplacement peut être
  // urgent), mais on ne fait pas semblant que le choix est contraint.
  const knownNames = new Set(teachers.map((teacher) => teacher.name));
  const missingAccounts = (group.holderNames ?? []).filter((name) => !knownNames.has(name));
  return { options: [...teachers].sort(byName), fallback: true, missingAccounts };
}

/**
 * Le choix du remplaçant : tous les enseignants de l'école, sauf le titulaire.
 * Le serveur refusera de toute façon un remplaçant identique au titulaire ; on
 * l'empêche ici pour que l'erreur n'arrive pas après coup.
 */
export function substituteOptions(teachers: TeacherChoice[], holderId: number): TeacherChoice[] {
  return teachers.filter((teacher) => teacher.id !== holderId).sort(byName);
}

/**
 * Ce que le formulaire choisit tout seul quand on sélectionne une classe.
 *
 * Un titulaire unique → il est retenu (c'est le cas normal : on déclare une
 * absence, on ne la cherche pas). Plusieurs titulaires → on laisse choisir, car
 * deviner lequel est absent serait une invention.
 */
export function defaultHolder(group: GroupChoice | undefined, teachers: TeacherChoice[]): number {
  const { options, fallback } = holderOptions(group, teachers);
  if (fallback) return 0;
  return options.length === 1 ? options[0].id : 0;
}
