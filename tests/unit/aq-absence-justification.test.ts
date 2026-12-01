import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_ATTACHMENT_BYTES,
  aqDecisionFamilyMessage,
  aqJustificationAuditAction,
  aqJustificationStatusLabel,
  canDecideAqJustification,
  canSubmitAqJustification,
  checkAqJustification,
  summarizeAqJustifications,
} from "@/lib/aq-absence-justification";

/**
 * V5-6.38 — Les règles de la justification d'absence à Ahl Al-Quran, sans base.
 *
 * Ce que ces tests protègent : les trois confusions que le lot 6.16 avait
 * levées pour la première école ne doivent pas revenir par la seconde — un jour
 * non saisi n'est pas une absence, un retard n'est pas une absence, une
 * justification ne change rien avant décision. Et un élève ne décide jamais de
 * sa propre demande.
 */

const PDF = Buffer.from("%PDF-1.4 ordonnance de test").toString("base64");
const pdfFile = { name: "ordonnance.pdf", type: "application/pdf", base64: PDF };

describe("qui dépose", () => {
  it("l'élève justifie sa propre absence", () => {
    expect(canSubmitAqJustification({ role: "student", isOwner: true, teachesHalaqa: false })).toBe(true);
  });

  it("l'élève ne justifie pas l'absence d'un autre", () => {
    expect(canSubmitAqJustification({ role: "student", isOwner: false, teachesHalaqa: false })).toBe(false);
  });

  it("l'administration dépose pour n'importe qui (saisie au téléphone)", () => {
    expect(canSubmitAqJustification({ role: "admin", isOwner: false, teachesHalaqa: false })).toBe(true);
  });

  it("l'enseignant ne dépose que dans une halaqa qu'il encadre", () => {
    expect(canSubmitAqJustification({ role: "teacher", isOwner: false, teachesHalaqa: true })).toBe(true);
    expect(canSubmitAqJustification({ role: "teacher", isOwner: false, teachesHalaqa: false })).toBe(false);
  });
});

describe("qui décide", () => {
  it("la direction décide toujours", () => {
    expect(canDecideAqJustification({ role: "admin", teachesHalaqa: false })).toBe(true);
  });

  it("l'enseignant de la halaqa décide, un autre non", () => {
    expect(canDecideAqJustification({ role: "teacher", teachesHalaqa: true })).toBe(true);
    expect(canDecideAqJustification({ role: "teacher", teachesHalaqa: false })).toBe(false);
  });

  it("un élève ne décide jamais, même de sa propre demande", () => {
    expect(canDecideAqJustification({ role: "student", teachesHalaqa: false })).toBe(false);
  });
});

describe("ce qui peut être justifié", () => {
  it("un jour sans ligne de registre n'est pas une absence", () => {
    const check = checkAqJustification({ attendanceStatus: null, reason: "Voyage familial imprévu" });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("no_record");
  });

  it("une présence ne se justifie pas", () => {
    const check = checkAqJustification({ attendanceStatus: "present", reason: "Voyage familial imprévu" });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("not_absent");
  });

  it("un retard n'est jamais converti en absence justifiée", () => {
    const check = checkAqJustification({ attendanceStatus: "late", reason: "Voyage familial imprévu" });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("is_late");
  });

  it("une absence réelle exige un motif d'au moins 10 caractères", () => {
    const short = checkAqJustification({ attendanceStatus: "absent", reason: "malade" });
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.code).toBe("reason_too_short");

    const ok = checkAqJustification({ attendanceStatus: "absent", reason: "Fièvre, certificat médical joint." });
    expect(ok.ok).toBe(true);
  });

  it("accepte une pièce PDF et calcule sa taille réelle", () => {
    const check = checkAqJustification({
      attendanceStatus: "absent",
      reason: "Hospitalisation d'un jour, ordonnance jointe.",
      attachment: pdfFile,
    });
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(check.attachment?.fileName).toBe("ordonnance.pdf");
      expect(check.attachment?.fileType).toBe("application/pdf");
      expect(check.attachment?.fileSize).toBe(Buffer.from(PDF, "base64").length);
    }
  });

  it("refuse un format qui n'est pas un document", () => {
    const check = checkAqJustification({
      attendanceStatus: "absent",
      reason: "Motif suffisamment long pour passer.",
      attachment: { name: "plan.svg", type: "image/svg+xml", base64: PDF },
    });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("file_type_refused");
  });

  it("refuse une pièce au-delà de 2 Mio", () => {
    const big = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1024, 0x41).toString("base64");
    const check = checkAqJustification({
      attendanceStatus: "absent",
      reason: "Motif suffisamment long pour passer.",
      attachment: { name: "scanner.pdf", type: "application/pdf", base64: big },
    });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("file_too_large");
  });

  it("refuse un identifiant d'encodage corrompu", () => {
    const check = checkAqJustification({
      attendanceStatus: "absent",
      reason: "Motif suffisamment long pour passer.",
      attachment: { name: "photo.jpg", type: "image/jpeg", base64: "%%%pas-du-base64%%%" },
    });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("file_invalid");
  });
});

describe("ce que la décision laisse au registre", () => {
  it("accepter reconnaît l'absence", () => {
    expect(aqDecisionFamilyMessage("accepted", "absent")).toContain("reconnue");
  });

  it("refuser laisse l'absence non justifiée", () => {
    expect(aqDecisionFamilyMessage("rejected", "absent")).toContain("non retenue");
  });

  it("accepter ne transforme ni une présence ni un retard", () => {
    expect(aqDecisionFamilyMessage("accepted", "late")).toContain("ne modifie pas");
    expect(aqDecisionFamilyMessage("accepted", "present")).toContain("ne modifie pas");
  });
});

describe("le dossier, tel que l'écran le résume", () => {
  it("compte les états et les pièces jointes", () => {
    const summary = summarizeAqJustifications([
      { status: "pending", fileName: "a.pdf" },
      { status: "pending", fileName: null },
      { status: "accepted", fileName: "b.jpg" },
      { status: "rejected", fileName: null },
      { status: "inconnu", fileName: null },
    ]);
    expect(summary.total).toBe(5);
    expect(summary.pending).toBe(2);
    expect(summary.accepted).toBe(1);
    expect(summary.rejected).toBe(1);
    expect(summary.withAttachment).toBe(2);
  });

  it("résume un dossier vide sans erreur", () => {
    expect(summarizeAqJustifications([])).toEqual({ total: 0, pending: 0, accepted: 0, rejected: 0, withAttachment: 0 });
  });

  it("n'affiche jamais un code brut à l'écran", () => {
    expect(aqJustificationStatusLabel("pending")).toContain("attente");
    expect(aqJustificationStatusLabel("accepted")).toContain("acceptée");
    expect(aqJustificationStatusLabel("rejected")).toContain("non retenue");
    expect(aqJustificationStatusLabel("weird")).toContain("inconnu");
  });

  it("journalise chaque étape sous un nom stable", () => {
    expect(aqJustificationAuditAction("submit")).toBe("aq.attendance.justification.submit");
    expect(aqJustificationAuditAction("accepted")).toBe("aq.attendance.justification.accepted");
    expect(aqJustificationAuditAction("rejected")).toBe("aq.attendance.justification.rejected");
  });
});

describe("le retour arrière de la migration", () => {
  it("exige une confirmation explicite avant de détruire des pièces jointes", () => {
    // Garde-fou de lecture : le fichier .down.sql ne doit jamais pouvoir
    // supprimer en silence des ordonnances ou des billets. Le comportement réel
    // est rejoué à la main lors de la recette (voir le rapport du lot).
    const sql = readFileSync(resolve(process.cwd(), "drizzle/0017_v5_aq_attendance_justifications.down.sql"), "utf8");
    expect(sql).toContain("v5_force_down");
    expect(sql).toContain("file_name IS NOT NULL");
    expect(sql).toContain("DROP TABLE IF EXISTS aq_attendance_justifications");
  });
});
