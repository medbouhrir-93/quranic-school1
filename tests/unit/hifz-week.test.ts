import { describe, expect, it } from "vitest";
import {
  DAY_LABELS_FR,
  SCHOOL_DAYS,
  checkWeekPlan,
  classWeekSummary,
  shiftWeekStart,
  humanDate,
  isRealDate,
  pendingSessions,
  planStatusLabel,
  proposeWeek,
  sessionStatusLabel,
  spacedReviewDays,
  weekDates,
  weekProgress,
  weekStartOf,
  type WeekSession,
} from "@/lib/hifz-week";

/**
 * V5-6.20 — Plan hebdomadaire Hifz / Muraja'a : la pédagogie, vérifiée sans base.
 *
 * Ce qui est testé ici n'est pas du code, c'est une règle d'école :
 *  - la semaine va du samedi au vendredi, et le vendredi est un jour sans séance ;
 *  - la révision d'un jour porte sur J-1, J-3 et J-7 — pas sur tout ce qui traîne ;
 *  - 5 séances par semaine veut dire 5 jours, pas 5 fois le même jour ;
 *  - une semaine qu'on ne peut pas tenir est refusée **avant** d'arriver à la famille.
 */

const base = {
  level: "Intermediate",
  sessionsPerWeek: 5,
  dailyNewAyahs: 5,
  averageMastery: 80,
  attendanceRate: 95,
};

describe("semaine de l'école", () => {
  it("reconnaît une date réelle", () => {
    expect(isRealDate("2026-11-21")).toBe(true);
    expect(isRealDate("2026-02-31")).toBe(false);
    expect(isRealDate("21/11/2026")).toBe(false);
  });

  it("ramène n'importe quel jour au vendredi de sa semaine", () => {
    // 20 novembre 2026 est un vendredi : c'est le premier jour de l'école.
    expect(weekStartOf("2026-11-20")).toBe("2026-11-20"); // vendredi
    expect(weekStartOf("2026-11-21")).toBe("2026-11-20"); // samedi
    expect(weekStartOf("2026-11-25")).toBe("2026-11-20"); // mercredi
    expect(weekStartOf("2026-11-26")).toBe("2026-11-20"); // jeudi, dernier jour
    expect(weekStartOf("2026-11-27")).toBe("2026-11-27"); // vendredi suivant
    expect(weekStartOf("2026-11-19")).toBe("2026-11-13"); // jeudi : semaine d'avant
  });

  it("donne sept dates, du vendredi au jeudi", () => {
    const dates = weekDates("2026-11-20");
    expect(dates).toHaveLength(7);
    expect(dates[0]).toBe("2026-11-20");
    expect(dates[6]).toBe("2026-11-26");
  });

  it("écrit une date lisible, avec le bon jour", () => {
    expect(humanDate("2026-11-20")).toBe("vendredi 20 novembre 2026");
    expect(humanDate("2026-11-26")).toBe("jeudi 26 novembre 2026");
  });

  it("nomme les jours dans l'ordre de l'école : vendredi d'abord", () => {
    expect(DAY_LABELS_FR[0]).toBe("Vendredi");
    expect(DAY_LABELS_FR[1]).toBe("Samedi");
    expect(DAY_LABELS_FR[6]).toBe("Jeudi");
  });

  it("travaille les sept jours : aucun repos imposé par une constante", () => {
    // L'école n'a pas de jour férié fixe : le repos vient de la cadence de
    // l'élève, pas du calendrier.
    expect(SCHOOL_DAYS).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe("révision espacée", () => {
  it("révise la veille, il y a trois jours, et la semaine précédente", () => {
    // J-1, J-3 puis J-7 : l'ordre est celui du plus récent au plus ancien.
    expect(spacedReviewDays(1)).toEqual([
      { dayIndex: 0, fromPreviousWeek: false },
      { dayIndex: -2, fromPreviousWeek: true },
      { dayIndex: -6, fromPreviousWeek: true },
    ]);
    expect(spacedReviewDays(3).map((review) => review.dayIndex)).toEqual([2, 0, -4]);
  });

  it("le premier jour ne révise rien de la semaine en cours", () => {
    const reviews = spacedReviewDays(0);
    expect(reviews.every((review) => review.fromPreviousWeek)).toBe(true);
    expect(reviews.map((review) => review.dayIndex)).toEqual([-1, -3, -7]);
  });
});

describe("proposition de Semaine", () => {
  const week = proposeWeek(base);

  it("place la mémorisation sur les cinq premiers jours, à partir du vendredi", () => {
    const hifz = week.sessions.filter((session) => session.kind === "hifz");
    expect(hifz).toHaveLength(5);
    expect(hifz.map((session) => session.dayIndex)).toEqual([0, 1, 2, 3, 4]);
    // Le jour 0 est le vendredi : l'école ouvre le vendredi.
    expect(DAY_LABELS_FR[hifz[0].dayIndex]).toBe("Vendredi");
  });

  it("écrit les jours au-delà de la cadence comme des jours sans séance", () => {
    const rest = week.sessions.filter((session) => session.kind === "rest");
    expect(rest.map((session) => session.dayIndex)).toEqual([5, 6]);
    expect(rest.every((session) => session.label === "Jour sans séance")).toBe(true);
  });

  it("une cadence de sept séances ne laisse aucun jour sans séance", () => {
    const full = proposeWeek({ ...base, sessionsPerWeek: 7 });
    expect(full.sessions.filter((session) => session.kind === "hifz")).toHaveLength(7);
    expect(full.sessions.filter((session) => session.kind === "rest")).toHaveLength(0);
    expect(full.sessions).toHaveLength(14);
  });

  it("donne deux séances par jour d'école : Hifz puis Muraja'a", () => {
    const perDay = new Map<number, string[]>();
    for (const session of week.sessions) {
      perDay.set(session.dayIndex, [...(perDay.get(session.dayIndex) ?? []), session.kind]);
    }
    expect(perDay.get(0)).toEqual(["hifz", "murajaa"]);
    // Cinq jours travaillés × 2 séances, et DEUX jours écrits comme repos
    // (mercredi et jeudi) : un jour sans séance doit se voir dans le calendrier.
    expect(week.sessions).toHaveLength(12);
    expect(perDay.get(5)).toEqual(["rest"]);
    expect(perDay.get(6)).toEqual(["rest"]);
  });

  it("révise plus qu'il ne mémorise, et le dit", () => {
    expect(week.revisionAyahTarget).toBeGreaterThan(week.newAyahTarget);
    expect(week.summary).toContain("5 séance(s)");
    expect(week.summary).toContain("versets de révision");
  });

  it("baisse la charge d'un élève fragile et l'augmente d'un élève solide", () => {
    const fragile = proposeWeek({ ...base, averageMastery: 35, attendanceRate: 60 });
    const solide = proposeWeek({ ...base, averageMastery: 95, attendanceRate: 100 });
    const fragileHifz = fragile.sessions.filter((session) => session.kind === "hifz")[0].targetAyahs;
    const solideHifz = solide.sessions.filter((session) => session.kind === "hifz")[0].targetAyahs;
    expect(fragileHifz).toBeLessThan(solideHifz);
    expect(fragile.focus).toContain("Consolider");
  });

  it("ne descend jamais sous un verset, même pour un élève en difficulté", () => {
    const weak = proposeWeek({ ...base, dailyNewAyahs: 0, averageMastery: 10, attendanceRate: 20 });
    expect(weak.sessions.filter((session) => session.kind === "hifz").every((session) => session.targetAyahs >= 1)).toBe(true);
  });

  it("respecte un rythme de trois séances par semaine", () => {
    const three = proposeWeek({ ...base, sessionsPerWeek: 3 });
    expect(three.sessions.filter((session) => session.kind === "hifz")).toHaveLength(3);
  });

  it("numérote les versets quand on connaît le point de départ", () => {
    const numbered = proposeWeek({ ...base, surahNumber: 2, surahName: "Al-Baqara", fromAyah: 1 });
    const days = numbered.sessions.filter((session) => session.kind === "hifz");
    const perDay = days[0].targetAyahs;
    // Les plages se suivent sans trou ni recouvrement : c'est ce qui rend le
    // plan vérifiable par l'enseignant, verset par verset.
    expect(days[0]).toMatchObject({ fromAyah: 1, toAyah: perDay });
    expect(days[1]).toMatchObject({ fromAyah: perDay + 1, toAyah: perDay * 2 });
    expect(days[0].label).toContain("Al-Baqara");
  });
});

describe("contrôles avant publication", () => {
  const sessions = proposeWeek(base).sessions;

  it("accepte une semaine cohérente", () => {
    const check = checkWeekPlan({ sessions });
    expect(check.ok).toBe(true);
    if (check.ok) {
      const hifzDays = sessions.filter((session) => session.kind === "hifz").length;
      const perDay = sessions.find((session) => session.kind === "hifz")!.targetAyahs;
      expect(check.newAyahTarget).toBe(hifzDays * perDay);
      expect(check.revisionAyahTarget).toBeGreaterThan(0);
    }
  });

  it("refuse une semaine sans mémorisation", () => {
    const check = checkWeekPlan({ sessions: sessions.filter((session) => session.kind !== "hifz") });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors[0]).toContain("aucune séance de mémorisation");
  });

  it("refuse deux mémorisations le même jour, en nommant le jour", () => {
    const hifz = sessions.find((session) => session.kind === "hifz")!;
    const doubled: WeekSession[] = [...sessions, { ...hifz }];
    const check = checkWeekPlan({ sessions: doubled });
    expect(check.ok).toBe(false);
    // Le jour nommé est le premier de la semaine de l'école : le vendredi.
    if (!check.ok) expect(check.errors.join(" ")).toContain("vendredi");
  });

  it("refuse une cible absurde, en nommant le jour", () => {
    const broken = sessions.map((session) => (session.kind === "hifz" ? { ...session, targetAyahs: 400 } : session));
    const check = checkWeekPlan({ sessions: broken });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors[0]).toContain("entre 1 et 40");
  });

  it("refuse un verset final avant le premier", () => {
    const broken = sessions.map((session) =>
      session.kind === "hifz" ? { ...session, surahNumber: 2, fromAyah: 10, toAyah: 4 } : session,
    );
    const check = checkWeekPlan({ sessions: broken });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors.join(" ")).toContain("dernier verset précède");
  });

  it("refuse une sourate hors du Coran", () => {
    const broken = sessions.map((session) => (session.kind === "hifz" ? { ...session, surahNumber: 200 } : session));
    const check = checkWeekPlan({ sessions: broken });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors.join(" ")).toContain("entre 1 et 114");
  });

  it("refuse une révision démesurée", () => {
    const broken = sessions.map((session) => (session.kind === "murajaa" ? { ...session, targetAyahs: 500 } : session));
    const check = checkWeekPlan({ sessions: broken });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.errors.join(" ")).toContain("trop pour être tenu");
  });
});

describe("avancement de la semaine", () => {
  const sessions = proposeWeek(base).sessions;

  it("compte les séances et les versets, sans compter le repos", () => {
    const progress = weekProgress(sessions);
    expect(progress.total).toBe(10);
    expect(progress.ratio).toBe(0);
    expect(progress.label).toContain("aucune encore faite");
  });

  it("calcule la part du travail prévu déjà faite", () => {
    const marked = sessions.map((session) => (session.kind === "hifz" ? { ...session, status: "done" as const } : session));
    const progress = weekProgress(marked);
    expect(progress.done).toBe(5);
    expect(progress.ratio).toBeGreaterThan(0);
    expect(progress.label).toContain("5/10");
  });

  it("dit clairement qu'une semaine entièrement manquée est à reprendre", () => {
    const missed = sessions
      .filter((session) => session.kind !== "rest")
      .map((session) => ({ ...session, status: "missed" as const }));
    const progress = weekProgress(missed);
    expect(progress.missed).toBe(10);
    expect(progress.label).toContain("à reprendre");
  });

  it("liste ce qui aurait dû être fait, pour le dimanche soir", () => {
    const pending = pendingSessions(sessions, 1);
    expect(pending).toHaveLength(4); // samedi + dimanche, deux séances chacun
    expect(pending.every((session) => session.dayIndex <= 1)).toBe(true);
    expect(pendingSessions(sessions, 6)).toHaveLength(10);
  });

  it("écrit les libellés de statut en français", () => {
    expect(planStatusLabel("draft")).toContain("invisible");
    expect(planStatusLabel("published")).toContain("visible");
    expect(sessionStatusLabel("done")).toBe("Faite");
    expect(sessionStatusLabel("missed")).toBe("Manquée");
    expect(sessionStatusLabel("scheduled")).toBe("Prévue");
  });
});

/**
 * V5-6.23 — La vue du dimanche soir : ce que l'enseignant doit voir en dix
 * secondes. Rien n'est écrit ici, donc tout se teste sans base : trois nombres
 * (rien de préparé, brouillons, séances à rattraper) et une phrase d'alerte qui
 * ne dit jamais « tout va bien » quand une famille ne voit rien.
 */
describe("V5-6.23 — résumé d'une classe avant la semaine", () => {
  const row = (over: Partial<{ planId: number | null; status: string | null; total: number; scheduled: number; pending: number; ratio: number }> = {}) => ({
    planId: over.planId === undefined ? 11 : over.planId,
    status: over.status === undefined ? "published" : over.status,
    progress: { total: over.total ?? 5, done: 0, missed: 0, scheduled: over.scheduled ?? 5, ratio: over.ratio ?? 0 },
    pending: over.pending ?? 0,
  });

  it("compte les élèves, les plans publiés et les séances prévues", () => {
    const summary = classWeekSummary([row(), row(), row({ status: "closed", total: 4, scheduled: 0 })]);
    expect(summary).toMatchObject({ learners: 3, none: 0, drafts: 0, published: 2, closed: 1, sessions: 14, toDo: 10, late: 0 });
  });

  it("signale d'abord les élèves qui n'ont rien, avant les brouillons", () => {
    const summary = classWeekSummary([row({ planId: null, status: null }), row({ status: "draft" })]);
    expect(summary.none).toBe(1);
    expect(summary.drafts).toBe(1);
    // Un élève sans rien est plus grave qu'un brouillon : c'est ce qu'on annonce.
    expect(summary.warning).toBe("1 élève n'a rien de préparé pour cette semaine.");
  });

  it("parle des brouillons en disant pourquoi ça compte", () => {
    const summary = classWeekSummary([row({ status: "draft" }), row({ status: "draft" }), row()]);
    expect(summary.warning).toBe("2 élèves ont un plan en brouillon : leurs familles ne les voient pas encore.");
  });

  it("se taît quand toute la classe est prête et publiée", () => {
    expect(classWeekSummary([row(), row()]).warning).toBeNull();
  });

  it("accepte une classe vide sans rien casser", () => {
    expect(classWeekSummary([])).toMatchObject({ learners: 0, none: 0, sessions: 0, warning: null });
  });

  it("additionne les séances à rattraper", () => {
    expect(classWeekSummary([row({ pending: 2 }), row({ pending: 1 })]).late).toBe(3);
  });
});

describe("V5-6.23 — navigation d'une semaine à l'autre", () => {
  it("avance et recule de sept jours en restant sur un vendredi", () => {
    expect(shiftWeekStart("2026-11-20", 1)).toBe("2026-11-27");
    expect(shiftWeekStart("2026-11-20", -1)).toBe("2026-11-13");
    expect(shiftWeekStart("2026-11-20", 0)).toBe("2026-11-20");
  });

  it("traverse correctement un changement de mois et d'année", () => {
    expect(shiftWeekStart("2026-12-25", 1)).toBe("2027-01-01");
    expect(shiftWeekStart("2027-01-01", -1)).toBe("2026-12-25");
  });
});
