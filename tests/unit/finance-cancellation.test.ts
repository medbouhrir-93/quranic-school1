import { describe, expect, it } from "vitest";
import {
  CANCELLED_STATUS,
  MAX_CANCEL_REASON,
  MIN_CANCEL_REASON,
  cancellationNote,
  checkCancellation,
  checkRestoration,
  countCancelled,
  isCancelled,
  isOpenAndBillable,
  sumBillable,
} from "@/lib/finance-cancellation";

/**
 * V5-6.39 — Annuler une écriture financière, sans l'effacer.
 *
 * Ce que ces tests protègent : on annule tout ce qui est ouvert **ou déjà
 * réglé** (c'est la règle de l'école), jamais deux fois, jamais sans motif ; et
 * une écriture annulée sort des totaux sans disparaître des listes.
 */

describe("ce qui peut être annulé", () => {
  it("une écriture en attente peut être annulée", () => {
    const check = checkCancellation({ kind: "tuition", status: "pending", reason: "Doublon du reçu 2026-014." });
    expect(check.ok).toBe(true);
  });

  it("une écriture déjà payée aussi — la direction corrige ce qui est validé", () => {
    for (const [kind, status] of [
      ["tuition", "paid"],
      ["payroll", "paid"],
      ["expense", "paid"],
      ["income", "received"],
    ] as const) {
      const check = checkCancellation({ kind, status, reason: "Saisie sur le mauvais bénéficiaire." });
      expect(check.ok).toBe(true);
    }
  });

  it("refuse d'annuler deux fois", () => {
    const check = checkCancellation({ kind: "expense", status: CANCELLED_STATUS, reason: "Motif suffisamment long." });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("already_cancelled");
  });

  it("exige un motif lisible", () => {
    const short = checkCancellation({ kind: "expense", status: "due", reason: "erreur" });
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.code).toBe("reason_too_short");

    const long = checkCancellation({ kind: "expense", status: "due", reason: "x".repeat(MAX_CANCEL_REASON + 1) });
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.code).toBe("reason_too_long");
  });

  it("nettoie le motif (espaces multiples, bords)", () => {
    const check = checkCancellation({ kind: "expense", status: "due", reason: "  doublon   de la facture  114  " });
    expect(check.ok).toBe(true);
    if (check.ok) expect(check.reason).toBe("doublon de la facture 114");
  });

  it("refuse un statut qui n'appartient pas à cette nature d'écriture", () => {
    const check = checkCancellation({ kind: "income", status: "due", reason: "Motif suffisamment long." });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("unknown_status");
  });

  it(`le minimum est de ${MIN_CANCEL_REASON} caractères, bornes comprises`, () => {
    expect(checkCancellation({ kind: "expense", status: "due", reason: "x".repeat(MIN_CANCEL_REASON - 1) }).ok).toBe(false);
    expect(checkCancellation({ kind: "expense", status: "due", reason: "x".repeat(MIN_CANCEL_REASON) }).ok).toBe(true);
  });
});

describe("rétablir", () => {
  it("rend l'état d'avant, jamais un état inventé", () => {
    const settled = checkRestoration({ kind: "expense", status: CANCELLED_STATUS, statusBefore: "paid" });
    expect(settled).toEqual({ ok: true, status: "paid" });
    const open = checkRestoration({ kind: "expense", status: CANCELLED_STATUS, statusBefore: "due" });
    expect(open).toEqual({ ok: true, status: "due" });
  });

  it("retombe sur l'état ouvert quand l'état d'avant est inconnu (ligne d'avant 0018)", () => {
    expect(checkRestoration({ kind: "payroll", status: CANCELLED_STATUS, statusBefore: null })).toEqual({ ok: true, status: "due" });
    expect(checkRestoration({ kind: "income", status: CANCELLED_STATUS, statusBefore: "bizarre" })).toEqual({ ok: true, status: "pending" });
  });

  it("ne prétend jamais qu'une écriture rétablie est payée", () => {
    const restored = checkRestoration({ kind: "tuition", status: CANCELLED_STATUS });
    expect(restored.ok).toBe(true);
    if (restored.ok) expect(restored.status).toBe("pending");
  });

  it("refuse de rétablir une écriture qui n'est pas annulée", () => {
    const check = checkRestoration({ kind: "expense", status: "paid", statusBefore: null });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.code).toBe("not_cancelled");
  });
});

describe("les totaux", () => {
  const rows = [
    { status: "paid", amount: 10000 },
    { status: "due", amount: 2500 },
    { status: CANCELLED_STATUS, amount: 99999 },
    { status: "paid", amount: 500 },
  ];

  it("ignorent les lignes annulées", () => {
    expect(sumBillable(rows)).toBe(13000);
  });

  it("respectent un filtre métier en plus de l'annulation", () => {
    expect(sumBillable(rows, (row) => row.status === "paid")).toBe(10500);
  });

  it("comptent les annulations, pour que l'écran puisse le dire", () => {
    expect(countCancelled(rows)).toBe(1);
    expect(countCancelled([])).toBe(0);
  });

  it("une écriture annulée n'est jamais « en retard »", () => {
    expect(isOpenAndBillable("expense", CANCELLED_STATUS)).toBe(false);
    expect(isOpenAndBillable("expense", "due")).toBe(true);
    expect(isOpenAndBillable("expense", "paid")).toBe(false);
  });

  it("reconnaît le mot écrit en base, et lui seul", () => {
    expect(isCancelled("cancelled")).toBe(true);
    expect(isCancelled("Cancelled")).toBe(false);
    expect(isCancelled(null)).toBe(false);
    expect(isCancelled(undefined)).toBe(false);
  });
});

describe("ce que l'écran écrit sous le motif", () => {
  it("nomme la date, l'auteur et le motif", () => {
    const note = cancellationNote({ cancelledAt: "2026-11-30", cancelledBy: "Direction", reason: "Doublon" });
    expect(note).toBe("annulée le 2026-11-30 · par Direction · motif : Doublon");
  });

  it("reste lisible quand une partie manque", () => {
    expect(cancellationNote({ reason: "Doublon" })).toBe("motif : Doublon");
    expect(cancellationNote({})).toBe("");
  });
});
