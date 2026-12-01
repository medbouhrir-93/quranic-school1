/**
 * V5-6.20 — Plan hebdomadaire Hifz / Muraja'a : les règles, sans base.
 *
 * Le problème que ce module résout. Jusqu'ici, le rythme d'un élève tenait en
 * deux nombres (`daily_new_ayahs`, `daily_revision_ayahs`) et une file de
 * révisions calculée par urgence. C'est juste, mais ce n'est pas un plan : le
 * dimanche matin, l'enseignant ne peut pas dire à un élève « cette semaine, tu
 * fais ces cinq jours-là, et tu révises ceci chaque jour ». Et le samedi soir,
 * personne ne peut dire ce qui a été fait.
 *
 * Une semaine est donc un **calendrier de sept jours**, avec trois décisions :
 *
 *  1. **La nouvelle mémorisation tombe sur les jours d'école** (vendredi → jeudi),
 *     selon la cadence de l'élève (`sessions_per_week`). L'école n'a pas de jour
 *     de repos fixe : les jours qui dépassent la cadence sont écrits comme
 *     « jour sans séance », et l'enseignant peut les déplacer un par un.
 *  2. **La révision espacée suit le rythme J-1 / J-3 / J-7.** Chaque jour de
 *     séance révise la mémorisation de la veille, celle d'il y a trois jours, et
 *     celle de la semaine précédente. C'est ce qui fait tenir un Coran appris :
 *     trois passages espacés valent mieux que dix passages le même soir.
 *  3. **Le repos est écrit.** Un jour sans séance est une ligne `rest`, pas un
 *     trou : une absence de ligne ressemble à un oubli de l'enseignant. Comme
 *     aucun jour n'est férié par principe, c'est la cadence qui décide.
 *
 * Le module est pur : ni base, ni horloge. Les dates sont toujours fournies, ce
 * qui permet de tester le vendredi 13 novembre comme n'importe quel autre jour.
 *
 * Conventions, à garder en tête en lisant le code :
 *  - `weekStart` est un **vendredi**, au format `AAAA-MM-JJ` ;
 *  - `dayIndex` 0 = vendredi … 6 = jeudi ;
 *  - les cibles sont en **versets** (`targetAyahs`), l'unité des mémorisations.
 */

// L'école ouvre le vendredi : la semaine pédagogique va du vendredi au jeudi.
// `WEEK_FIRST_DAY` est l'index `Date.getUTCDay()` du premier jour (5 = vendredi).
export const WEEK_FIRST_DAY = 5;
/**
 * Les sept jours sont travaillables : l'école n'a **pas** de jour de repos fixe.
 * Le repos se décide au cas par cas, classe par classe — les jours qui dépassent
 * la cadence de l'élève sont donc écrits comme « jour sans séance », jamais
 * imposés par une constante.
 */
export const SCHOOL_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export const SESSION_KINDS = ["hifz", "murajaa", "rest"] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export const SESSION_STATUSES = ["scheduled", "done", "missed"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const PLAN_STATUSES = ["draft", "published", "closed"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** Libellé des jours, dans l'ordre de la semaine de l'école : vendredi → jeudi. */
export const DAY_LABELS_FR = ["Vendredi", "Samedi", "Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi"] as const;
export const DAY_SHORT_FR = ["Ven", "Sam", "Dim", "Lun", "Mar", "Mer", "Jeu"] as const;

export type WeekSession = {
  dayIndex: number;
  kind: SessionKind;
  surahNumber: number | null;
  fromAyah: number | null;
  toAyah: number | null;
  targetAyahs: number;
  label: string;
  status: SessionStatus;
};

export type ProposedWeek = {
  sessions: WeekSession[];
  newAyahTarget: number;
  revisionAyahTarget: number;
  focus: string;
  summary: string;
};

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isRealDate(value: string): boolean {
  const match = DATE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
}

const parseDate = (value: string) => new Date(`${value}T12:00:00Z`);
const toIso = (date: Date) => date.toISOString().slice(0, 10);

/** Samedi de la semaine qui contient `isoDate`. */
/** Vendredi de la semaine qui contient `isoDate`. */
export function weekStartOf(isoDate: string): string {
  const date = parseDate(isoDate);
  const day = date.getUTCDay(); // 0 = dimanche
  const delta = (day - WEEK_FIRST_DAY + 7) % 7;
  date.setUTCDate(date.getUTCDate() - delta);
  return toIso(date);
}

/** Les sept dates de la semaine, du samedi au vendredi. */
export function weekDates(weekStart: string): string[] {
  const start = parseDate(weekStart);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start.getTime());
    date.setUTCDate(start.getUTCDate() + index);
    return toIso(date);
  });
}

/** Une date lisible : « samedi 21 novembre 2026 ». */
export function humanDate(isoDate: string): string {
  const date = parseDate(isoDate);
  const day = DAY_LABELS_FR[((date.getUTCDay() - WEEK_FIRST_DAY + 7) % 7 + 7) % 7];
  return `${day.toLowerCase()} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
] as const;

export function planStatusLabel(status: string): string {
  if (status === "published") return "Publié — visible par la famille";
  if (status === "closed") return "Clôturé";
  return "Brouillon — invisible par la famille";
}

export function sessionStatusLabel(status: string): string {
  if (status === "done") return "Faite";
  if (status === "missed") return "Manquée";
  return "Prévue";
}

/** Décale une ancre de semaine d'un nombre de semaines (négatif = avant). */
export function shiftWeekStart(weekStart: string, weeks: number): string {
  const date = parseDate(weekStart);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

/**
 * V5-6.23 — Résumé d'une classe pour la vue du dimanche soir.
 *
 * Le soir du dimanche, l'enseignant veut trois nombres : combien n'ont **rien**
 * de préparé, combien restent en **brouillon** (donc invisibles pour les
 * familles), et combien de séances sont **à rattraper**. Le reste est du décor.
 */
export type ClassWeekRow = {
  planId: number | null;
  status: string | null;
  progress: { total: number; done: number; missed: number; scheduled: number; ratio: number };
  pending: number;
};

export type ClassWeekSummary = {
  learners: number;
  none: number;
  drafts: number;
  published: number;
  closed: number;
  sessions: number;
  toDo: number;
  late: number;
  /** Phrase d'alerte, ou `null` quand tout est prêt. */
  warning: string | null;
};

export function classWeekSummary(rows: ClassWeekRow[]): ClassWeekSummary {
  const none = rows.filter((row) => !row.planId).length;
  const drafts = rows.filter((row) => row.status === "draft").length;
  const published = rows.filter((row) => row.status === "published").length;
  const closed = rows.filter((row) => row.status === "closed").length;
  const warning =
    none > 0
      ? none === 1
        ? "1 élève n'a rien de préparé pour cette semaine."
        : `${none} élèves n'ont rien de préparé pour cette semaine.`
      : drafts === 0
        ? null
        : drafts === 1
          ? "1 élève a un plan en brouillon : sa famille ne le voit pas encore."
          : `${drafts} élèves ont un plan en brouillon : leurs familles ne les voient pas encore.`;

  return {
    learners: rows.length,
    none,
    drafts,
    published,
    closed,
    sessions: rows.reduce((sum, row) => sum + row.progress.total, 0),
    toDo: rows.reduce((sum, row) => sum + row.progress.scheduled, 0),
    late: rows.reduce((sum, row) => sum + row.pending, 0),
    warning,
  };
}

/**
 * Les jours de révision d'une séance : la veille, J-3, J-7.
 * On ne renvoie que ce qui existe : J-1 et J-3 n'existent pas le samedi.
 */
export function spacedReviewDays(dayIndex: number): { dayIndex: number; fromPreviousWeek: boolean }[] {
  return [dayIndex - 1, dayIndex - 3, dayIndex - 7]
    .filter((position) => position >= -7 && position < dayIndex)
    .map((position) => ({ dayIndex: position, fromPreviousWeek: position < 0 }));
}

export type ProposalInput = {
  level: string;
  sessionsPerWeek: number;
  dailyNewAyahs: number;
  /** Maîtrise moyenne des mémorisations de l'élève, 0–100. */
  averageMastery: number;
  /** Taux de présence récent, 0–100. */
  attendanceRate: number;
  /** Première sourate de la semaine (facultatif) : sinon on ne nomme pas. */
  surahNumber?: number | null;
  surahName?: string | null;
  fromAyah?: number | null;
};

/**
 * Propose une semaine. Ce n'est pas une décision : l'enseignant ajuste, puis
 * publie. La proposition ne baisse jamais sous 1 verset par jour — une semaine
 * à zéro n'est pas un plan, c'est un abandon déguisé.
 */
export function proposeWeek(input: ProposalInput): ProposedWeek {
  const levelBase = input.level === "Advanced" ? 7 : input.level === "Intermediate" ? 5 : 3;
  const readiness = Math.round(input.averageMastery * 0.65 + input.attendanceRate * 0.35);
  const perDay = Math.max(1, Math.min(15, Math.round((input.dailyNewAyahs || levelBase) * (readiness >= 85 ? 1.2 : readiness < 55 ? 0.7 : 1))));
  const sessionsPerWeek = Math.max(1, Math.min(SCHOOL_DAYS.length, Math.round(input.sessionsPerWeek || 5)));
  const hifzDays = SCHOOL_DAYS.slice(0, sessionsPerWeek);

  const focus = input.averageMastery < 60
    ? "Consolider avant d'ajouter : révision plus longue que la mémorisation"
    : input.attendanceRate < 80
      ? "Séances courtes et régulières : la présence d'abord"
      : readiness > 85
        ? "Mémorisation soutenue, révision fluide"
        : "Mémorisation précise, révision le jour même";

  const sessions: WeekSession[] = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
    if (!hifzDays.includes(dayIndex as (typeof SCHOOL_DAYS)[number])) {
      sessions.push({
        dayIndex,
        kind: "rest",
        surahNumber: null,
        fromAyah: null,
        toAyah: null,
        targetAyahs: 0,
        label: "Jour sans séance",
        status: "scheduled",
      });
      continue;
    }

    const startsAt = input.fromAyah ?? null;
    sessions.push({
      dayIndex,
      kind: "hifz",
      surahNumber: input.surahNumber ?? null,
      fromAyah: startsAt === null ? null : startsAt + hifzDays.indexOf(dayIndex as (typeof SCHOOL_DAYS)[number]) * perDay,
      toAyah: startsAt === null ? null : startsAt + (hifzDays.indexOf(dayIndex as (typeof SCHOOL_DAYS)[number]) + 1) * perDay - 1,
      targetAyahs: perDay,
      label: input.surahName ? `Nouvelle mémorisation · ${input.surahName}` : "Nouvelle mémorisation",
      status: "scheduled",
    });

    // Révision : J-1, J-3, J-7. Chaque passage compte `perDay` versets, sauf la
    // veille de la semaine précédente dont on ne connaît pas la taille exacte :
    // on la compte comme une journée, ce qui reste juste à un verset près.
    const reviews = spacedReviewDays(dayIndex);
    const revisionAyahs = reviews.length * perDay;
    sessions.push({
      dayIndex,
      kind: "murajaa",
      surahNumber: null,
      fromAyah: null,
      toAyah: null,
      targetAyahs: revisionAyahs,
      label: reviews.length
        ? `Muraja'a · ${reviews.map((review) => (review.fromPreviousWeek ? "semaine précédente" : DAY_SHORT_FR[review.dayIndex])).join(" · ")}`
        : "Muraja'a · première séance de la semaine",
      status: "scheduled",
    });
  }

  const newAyahTarget = hifzDays.length * perDay;
  const revisionAyahTarget = sessions.filter((session) => session.kind === "murajaa").reduce((sum, session) => sum + session.targetAyahs, 0);

  return {
    sessions,
    newAyahTarget,
    revisionAyahTarget,
    focus,
    summary: `${hifzDays.length} séance(s) de mémorisation à ${perDay} verset(s), ${revisionAyahTarget} versets de révision sur la semaine.`,
  };
}

export type WeekCheck =
  | { ok: true; newAyahTarget: number; revisionAyahTarget: number }
  | { ok: false; errors: string[] };

/**
 * Vérifie une semaine avant publication. On refuse ce qui ne veut rien dire :
 * aucune séance, deux Hifz le même jour, des cibles absurdes, une sourate hors
 * du Coran. Chaque message nomme le jour concerné.
 */
export function checkWeekPlan(input: { sessions: WeekSession[] }): WeekCheck {
  const errors: string[] = [];
  const hifz = input.sessions.filter((session) => session.kind === "hifz");
  const murajaa = input.sessions.filter((session) => session.kind === "murajaa");

  if (!hifz.length) errors.push("La semaine ne contient aucune séance de mémorisation.");

  const seen = new Set<number>();
  for (const session of hifz) {
    if (session.dayIndex < 0 || session.dayIndex > 6) {
      errors.push(`Jour invalide (${session.dayIndex}) : la semaine va du samedi (0) au vendredi (6).`);
      continue;
    }
    if (seen.has(session.dayIndex)) errors.push(`Deux séances de mémorisation le ${DAY_LABELS_FR[session.dayIndex].toLowerCase()}.`);
    seen.add(session.dayIndex);
    if (session.targetAyahs < 1 || session.targetAyahs > 40) {
      errors.push(`${DAY_LABELS_FR[session.dayIndex]} : la cible doit être comprise entre 1 et 40 versets.`);
    }
    if (session.surahNumber !== null && (session.surahNumber < 1 || session.surahNumber > 114)) {
      errors.push(`${DAY_LABELS_FR[session.dayIndex]} : la sourate doit être comprise entre 1 et 114.`);
    }
    if (session.fromAyah !== null && session.toAyah !== null && session.toAyah < session.fromAyah) {
      errors.push(`${DAY_LABELS_FR[session.dayIndex]} : le dernier verset précède le premier.`);
    }
  }

  for (const session of murajaa) {
    if (session.targetAyahs > 400) {
      errors.push(`${DAY_LABELS_FR[session.dayIndex]} : ${session.targetAyahs} versets de révision en une séance, c'est trop pour être tenu.`);
    }
  }

  const newAyahTarget = hifz.reduce((sum, session) => sum + session.targetAyahs, 0);
  const revisionAyahTarget = murajaa.reduce((sum, session) => sum + session.targetAyahs, 0);
  if (errors.length) return { ok: false, errors };
  return { ok: true, newAyahTarget, revisionAyahTarget };
}

export type WeekProgress = {
  total: number;
  done: number;
  missed: number;
  scheduled: number;
  doneAyahs: number;
  missedAyahs: number;
  /** Part du travail prévu déjà faite, 0–100. */
  ratio: number;
  label: string;
};

export function weekProgress(sessions: { kind: string; targetAyahs: number; status: string }[]): WeekProgress {
  const work = sessions.filter((session) => session.kind !== "rest");
  const done = work.filter((session) => session.status === "done");
  const missed = work.filter((session) => session.status === "missed");
  const scheduled = work.filter((session) => session.status === "scheduled");
  const total = work.length;
  const doneAyahs = done.reduce((sum, session) => sum + session.targetAyahs, 0);
  const missedAyahs = missed.reduce((sum, session) => sum + session.targetAyahs, 0);
  const planned = work.reduce((sum, session) => sum + session.targetAyahs, 0);
  const ratio = planned ? Math.round((doneAyahs / planned) * 100) : 0;

  let label: string;
  if (!total) label = "Aucune séance prévue.";
  else if (!done.length && !missed.length) label = `${total} séance(s) prévue(s), aucune encore faite.`;
  else if (missed.length && !scheduled.length && !done.length) label = `${missed.length} séance(s) manquée(s) : la semaine est à reprendre.`;
  else label = `${done.length}/${total} séance(s) faite(s)${missed.length ? `, ${missed.length} manquée(s)` : ""} · ${ratio} % du travail prévu.`;

  return { total, done: done.length, missed: missed.length, scheduled: scheduled.length, doneAyahs, missedAyahs, ratio, label };
}

/**
 * Ce que l'enseignant lit le dimanche soir : parmi les séances qui auraient dû
 * être faites (jusqu'à `todayIndex` inclus), combien sont encore « prévues » et
 * devraient être marquées faites ou manquées.
 */
export function pendingSessions<T extends { dayIndex: number; kind: string; status: string }>(sessions: T[], todayIndex: number): T[] {
  return sessions.filter((session) => session.kind !== "rest" && session.status === "scheduled" && session.dayIndex <= todayIndex);
}
