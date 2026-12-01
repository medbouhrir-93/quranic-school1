import { describe, expect, it } from "vitest";
import {
  DOSSIER_SECTIONS,
  dossierAccess,
  formatCents,
  summarizeAttendance,
  summarizeJustifications,
  summarizeProgress,
  summarizeTuition,
} from "@/lib/student-dossier";

/**
 * V5-6.40 — Les chiffres du dossier d'un élève, sans base.
 *
 * Ce que ces tests protègent :
 *  1. un taux de présence sans registre est **inconnu** (`null`), pas « 0 % » —
 *     un zéro afficherait un élève absent alors qu'on n'a simplement rien saisi ;
 *  2. une écriture annulée (lot 6.39) n'est **ni reçue ni due** : le dossier ne
 *     réinvente pas la comptabilité de l'école ;
 *  3. une justification en attente n'est pas une absence reconnue ;
 *  4. l'accès est refusé par défaut, et pour une raison nommée.
 */

describe("présences", () => {
  it("compte chaque statut et calcule le taux (présences + retards)", () => {
    const summary = summarizeAttendance([
      { status: "present" },
      { status: "present" },
      { status: "late" },
      { status: "absent" },
      { status: "excused" },
    ]);
    expect(summary).toEqual({ total: 5, present: 2, late: 1, absent: 1, excused: 1, rate: 60, unjustified: 1 });
  });

  it("sans registre, le taux est inconnu — jamais 0 %", () => {
    const summary = summarizeAttendance([]);
    expect(summary.rate).toBeNull();
    expect(summary.total).toBe(0);
  });

  it("ne compte pas une absence justifiée comme non justifiée", () => {
    expect(summarizeAttendance([{ status: "excused" }]).unjustified).toBe(0);
  });

  it("ignore un statut inconnu au lieu de le classer au hasard", () => {
    const summary = summarizeAttendance([{ status: "present" }, { status: "bizarre" }]);
    expect(summary.total).toBe(2);
    expect(summary.present + summary.late + summary.absent + summary.excused).toBe(1);
  });
});

describe("frais", () => {
  it("sépare reçu, restant dû et annulé", () => {
    const summary = summarizeTuition([
      { amount: 12000, status: "paid" },
      { amount: 12000, status: "pending" },
      { amount: 5000, status: "cancelled" },
    ]);
    expect(summary.received).toBe(12000);
    expect(summary.outstanding).toBe(12000);
    expect(summary.cancelledAmount).toBe(5000);
    expect(summary.cancelledCount).toBe(1);
    expect(summary.entries).toBe(3);
  });

  it("une écriture annulée n'est jamais due", () => {
    const summary = summarizeTuition([{ amount: 9900, status: "cancelled" }, { amount: 9900, status: "cancelled" }]);
    expect(summary.outstanding).toBe(0);
    expect(summary.received).toBe(0);
    expect(summary.cancelledAmount).toBe(19800);
  });

  it("une exonération n'est ni reçue ni due", () => {
    expect(summarizeTuition([{ amount: 8000, status: "waived" }])).toMatchObject({ received: 0, outstanding: 0 });
  });

  it("un statut absent est traité comme « en attente » (données d'avant 0015)", () => {
    expect(summarizeTuition([{ amount: 4000 }]).outstanding).toBe(4000);
  });
});

describe("justifications", () => {
  it("compte les trois états, et rien d'autre", () => {
    expect(
      summarizeJustifications([{ status: "pending" }, { status: "accepted" }, { status: "rejected" }, { status: "inconnu" }]),
    ).toEqual({ pending: 1, accepted: 1, rejected: 1 });
  });
});

describe("progression", () => {
  it("moyenne la maîtrise et additionne les pages", () => {
    const summary = summarizeProgress([
      { mastery: 40, page: 2 },
      { mastery: 80, page: 3 },
    ]);
    expect(summary).toEqual({ ranges: 2, pages: 5, averageMastery: 60 });
  });

  it("sans mémorisation, la moyenne est inconnue", () => {
    expect(summarizeProgress([])).toEqual({ ranges: 0, pages: 0, averageMastery: null });
  });
});

describe("accès au dossier", () => {
  it("la direction voit tout", () => {
    expect(dossierAccess({ role: "admin", isSelf: false, isParent: false, inTeachingScope: false })).toEqual({ canView: true, reason: "Direction" });
  });

  it("le parent voit son enfant, l'élève se voit lui-même", () => {
    expect(dossierAccess({ role: "parent", isSelf: false, isParent: true, inTeachingScope: false }).canView).toBe(true);
    expect(dossierAccess({ role: "student", isSelf: true, isParent: false, inTeachingScope: false }).canView).toBe(true);
  });

  it("l'enseignant ne voit que son périmètre", () => {
    expect(dossierAccess({ role: "teacher", isSelf: false, isParent: false, inTeachingScope: true }).canView).toBe(true);
    const refused = dossierAccess({ role: "teacher", isSelf: false, isParent: false, inTeachingScope: false });
    expect(refused.canView).toBe(false);
    expect(refused.reason).toContain("périmètre");
  });

  it("refuse un visiteur non authentifié", () => {
    expect(dossierAccess({ role: null, isSelf: false, isParent: false, inTeachingScope: false }).canView).toBe(false);
  });
});

describe("présentation", () => {
  it("les sections sont dans l'ordre de lecture d'un parent", () => {
    expect([...DOSSIER_SECTIONS]).toEqual(["identity", "attendance", "tuition", "progress", "history"]);
  });

  it("un montant ne produit jamais NaN à l'écran", () => {
    // Le séparateur de milliers dépend de la locale : on compare à la même source.
    expect(formatCents(123400)).toBe((1234).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    expect(formatCents(Number.NaN)).toBe("0,00");
  });
});
