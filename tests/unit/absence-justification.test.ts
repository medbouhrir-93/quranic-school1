import { describe, expect, it } from "vitest";
import {
  MAX_ATTACHMENT_BYTES,
  applyJustificationDecision,
  base64Bytes,
  checkJustificationRequest,
  justificationStatusLabel,
} from "@/lib/absence-justification";
import { buildStudentAttendanceHistory, historyToCsv } from "@/lib/attendance-history";

/**
 * V5-6.16 — Les trois distinctions qui protègent l'école.
 * Un oubli de saisie n'est pas une absence, un retard n'est pas une absence,
 * une absence justifiée est reconnue et non réclamée.
 */

const pdf = (bytes: number) => Buffer.alloc(bytes, 7).toString("base64");

describe("dépôt d'une justification", () => {
  const reason = "Certificat médical pour la grippe";

  it("refuse un jour sans registre : un oubli de saisie n'est pas une absence", () => {
    const result = checkJustificationRequest({ attendanceStatus: null, reason });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("no_record");
      expect(result.message).toContain("n'est pas une absence");
    }
  });

  it("refuse un retard : un retard n'est jamais converti en absence justifiée", () => {
    const result = checkJustificationRequest({ attendanceStatus: "late", reason });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("is_late");
  });

  it("refuse de justifier une présence", () => {
    const result = checkJustificationRequest({ attendanceStatus: "present", reason });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("not_absent");
  });

  it("accepte une absence, avec ou sans pièce jointe", () => {
    const withoutFile = checkJustificationRequest({ attendanceStatus: "absent", reason });
    expect(withoutFile.ok).toBe(true);

    const withFile = checkJustificationRequest({
      attendanceStatus: "absent",
      reason,
      attachment: { name: "certificat.pdf", type: "application/pdf", base64: pdf(1200) },
    });
    expect(withFile.ok).toBe(true);
    if (withFile.ok) {
      expect(withFile.attachment?.fileSize).toBe(1200);
      expect(withFile.attachment?.fileType).toBe("application/pdf");
    }
  });

  it("accepte une absence déjà reconnue : la preuve peut être versée après coup", () => {
    expect(checkJustificationRequest({ attendanceStatus: "excused", reason }).ok).toBe(true);
  });

  it("exige un motif explicite", () => {
    const result = checkJustificationRequest({ attendanceStatus: "absent", reason: "  covid  " });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("reason_too_short");
  });

  it("refuse un format de pièce jointe non lisible par l'école", () => {
    const result = checkJustificationRequest({
      attendanceStatus: "absent",
      reason,
      attachment: { name: "archive.zip", type: "application/zip", base64: pdf(10) },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("file_type_refused");
  });

  it("refuse une pièce jointe trop lourde, en nommant la limite", () => {
    const result = checkJustificationRequest({
      attendanceStatus: "absent",
      reason,
      attachment: { name: "scan.pdf", type: "application/pdf", base64: pdf(MAX_ATTACHMENT_BYTES + 1024) },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("file_too_large");
      expect(result.message).toContain("Mio");
    }
  });

  it("calcule la taille réelle d'un base64 sans le décoder", () => {
    expect(base64Bytes("")).toBe(0);
    expect(base64Bytes(Buffer.from("abc").toString("base64"))).toBe(3);
    expect(base64Bytes(Buffer.alloc(1024).toString("base64"))).toBe(1024);
  });
});

describe("décision de l'école", () => {
  it("accepter transforme l'absence en absence justifiée", () => {
    const outcome = applyJustificationDecision({ attendanceStatus: "absent", decision: "accepted" });
    expect(outcome.attendanceStatus).toBe("excused");
    expect(outcome.changed).toBe(true);
    expect(outcome.familyMessage).toContain("reconnue");
  });

  it("refuser laisse l'absence non justifiée", () => {
    const outcome = applyJustificationDecision({ attendanceStatus: "absent", decision: "rejected" });
    expect(outcome.attendanceStatus).toBe("absent");
    expect(outcome.changed).toBe(false);
  });

  it("ne transforme jamais une présence ou un retard", () => {
    for (const status of ["present", "late"]) {
      const outcome = applyJustificationDecision({ attendanceStatus: status, decision: "accepted" });
      expect(outcome.attendanceStatus).toBe(status);
      expect(outcome.changed).toBe(false);
    }
  });

  it("accepter une absence déjà reconnue ne change rien mais ne réclame rien", () => {
    const outcome = applyJustificationDecision({ attendanceStatus: "excused", decision: "accepted" });
    expect(outcome.changed).toBe(false);
    expect(outcome.familyMessage).toContain("aucune démarche");
  });

  it("nomme l'état d'une demande au lieu d'afficher un code", () => {
    expect(justificationStatusLabel("pending")).toContain("attente");
    expect(justificationStatusLabel("accepted")).toContain("acceptée");
    expect(justificationStatusLabel("rejected")).toContain("non retenue");
  });
});

describe("historique individuel", () => {
  const rows = [
    { id: 1, studentId: 7, date: "2026-09-01", status: "present" },
    { id: 2, studentId: 7, date: "2026-09-02", status: "late" },
    { id: 3, studentId: 7, date: "2026-09-03", status: "absent" },
    { id: 4, studentId: 7, date: "2026-09-04", status: "excused" },
    { id: 5, studentId: 8, date: "2026-09-04", status: "absent" },
    { id: 6, studentId: 7, date: "2026-10-01", status: "absent", notes: "malade" },
  ];

  it("ne compte que les jours réellement renseignés", () => {
    const history = buildStudentAttendanceHistory({ studentId: 7, rows });
    expect(history.recorded).toBe(5);
    expect(history.present).toBe(1);
    expect(history.late).toBe(1);
    expect(history.absent).toBe(2);
    expect(history.excused).toBe(1);
  });

  it("compte le retard comme présence dans le taux, jamais comme absence", () => {
    const history = buildStudentAttendanceHistory({ studentId: 7, rows });
    // (1 présence + 1 retard) / 5 jours renseignés = 40 %
    expect(history.rate).toBe(40);
    expect(history.absent).toBe(2);
  });

  it("distingue absence justifiée et non justifiée dans la frise", () => {
    const history = buildStudentAttendanceHistory({ studentId: 7, rows });
    const kinds = history.events.map((event) => `${event.date}:${event.kind}`);
    expect(kinds).toContain("2026-09-04:absence_justified");
    expect(kinds).toContain("2026-09-03:absence_not_justified");
    expect(kinds).toContain("2026-09-02:late");
    // Le plus récent d'abord.
    expect(history.events[0].date).toBe("2026-10-01");
  });

  it("regroupe par mois, du plus récent au plus ancien", () => {
    const history = buildStudentAttendanceHistory({ studentId: 7, rows });
    expect(history.months.map((month) => month.period)).toEqual(["2026-10", "2026-09"]);
    expect(history.months[1].recorded).toBe(4);
    expect(history.months[1].rate).toBe(50);
  });

  it("ne laisse pas une demande en attente modifier les chiffres", () => {
    const history = buildStudentAttendanceHistory({
      studentId: 7,
      rows,
      justifications: [{ attendanceId: 3, status: "pending", createdAt: "2026-09-05", hasAttachment: true }],
    });
    expect(history.absent).toBe(2);
    expect(history.excused).toBe(1);
    expect(history.pendingJustifications).toBe(1);
    expect(history.events.find((event) => event.attendanceId === 3)?.justification?.status).toBe("pending");
  });

  it("garde la demande la plus récente quand une absence a été redéposée", () => {
    const history = buildStudentAttendanceHistory({
      studentId: 7,
      rows,
      justifications: [
        { attendanceId: 3, status: "rejected", createdAt: "2026-09-05", decidedAt: "2026-09-06", hasAttachment: false },
        { attendanceId: 3, status: "pending", createdAt: "2026-09-07", hasAttachment: true },
      ],
    });
    expect(history.events.find((event) => event.attendanceId === 3)?.justification?.status).toBe("pending");
    expect(history.pendingJustifications).toBe(1);
  });

  it("un taux sans jour renseigné reste non calculable, jamais 0 %", () => {
    const history = buildStudentAttendanceHistory({ studentId: 7, rows: [] });
    expect(history.rate).toBeNull();
    expect(history.recorded).toBe(0);
  });

  it("exporte un CSV lisible, avec le statut en clair", () => {
    const history = buildStudentAttendanceHistory({ studentId: 7, rows });
    const csv = historyToCsv("Élève Test", history);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Absences justifiées,1");
    expect(csv).toContain("2026-09-03,Absence non justifiée");
    expect(csv).toContain("Taux de présence (%),40");
  });
});
