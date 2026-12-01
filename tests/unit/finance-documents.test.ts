import { describe, expect, it } from "vitest";
import {
  MAX_DOCUMENT_BYTES,
  contentDisposition,
  safeFilename,
  sniffMime,
  validateDocument,
} from "@/lib/finance-documents";

/**
 * V5-6.37 — Ce qu'un justificatif a le droit d'être.
 *
 * Le point sensible : le type annoncé par le navigateur peut mentir. Un exécutable
 * renommé `facture.pdf` ne doit pas entrer dans la base sous prétexte qu'il s'appelle
 * « facture ».
 */
const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const heic = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // « MZ »

describe("reconnaissance du format réel", () => {
  it("reconnaît les cinq formats acceptés", () => {
    expect(sniffMime(pdf)).toBe("application/pdf");
    expect(sniffMime(jpeg)).toBe("image/jpeg");
    expect(sniffMime(png)).toBe("image/png");
    expect(sniffMime(webp)).toBe("image/webp");
    expect(sniffMime(heic)).toBe("image/heic");
  });

  it("ne reconnaît pas un exécutable", () => {
    expect(sniffMime(exe)).toBeNull();
  });
});

describe("validation d'un justificatif", () => {
  it("accepte un PDF et retient la taille réelle", () => {
    const verdict = validateDocument({ name: "facture-novembre.pdf", mime: "application/pdf", size: pdf.length, bytes: pdf });
    expect(verdict.ok).toBe(true);
    if (verdict.ok) {
      expect(verdict.mime).toBe("application/pdf");
      expect(verdict.size).toBe(pdf.length);
    }
  });

  it("refuse un exécutable renommé en PDF", () => {
    const verdict = validateDocument({ name: "facture.pdf", mime: "application/pdf", size: exe.length, bytes: exe });
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.rejection.code).toBe("type");
  });

  it("refuse un format inconnu même correctement annoncé", () => {
    const svg = new Uint8Array([0x3c, 0x73, 0x76, 0x67]); // <svg
    const verdict = validateDocument({ name: "preuve.svg", mime: "image/svg+xml", size: svg.length, bytes: svg });
    expect(verdict.ok).toBe(false);
  });

  it("refuse un fichier vide", () => {
    const verdict = validateDocument({ name: "vide.pdf", mime: "application/pdf", size: 0, bytes: new Uint8Array() });
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.rejection.code).toBe("empty");
  });

  it("refuse au-delà de 5 Mio", () => {
    const verdict = validateDocument({
      name: "gros.pdf",
      mime: "application/pdf",
      size: MAX_DOCUMENT_BYTES + 1,
      bytes: pdf,
    });
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.rejection.code).toBe("size");
  });

  it("refuse un nom qui tente de sortir du dossier", () => {
    const verdict = validateDocument({
      name: "../../../etc/passwd.pdf",
      mime: "application/pdf",
      size: pdf.length,
      bytes: pdf,
    });
    // Le nom est nettoyé, jamais utilisé comme chemin : on garde le dernier segment.
    expect(verdict.ok).toBe(true);
    if (verdict.ok) expect(verdict.filename).toBe("passwd.pdf");
  });
});

describe("noms de fichiers", () => {
  it("garde le dernier segment et retire les caractères de contrôle", () => {
    expect(safeFilename("C:\\Users\\ecole\\recu.pdf")).toBe("recu.pdf");
    expect(safeFilename("facture\u0000.pdf")).toBe("facture.pdf");
    expect(safeFilename("   ")).toBeNull();
    expect(safeFilename(null)).toBeNull();
  });

  it("borne la longueur", () => {
    const name = "a".repeat(400) + ".pdf";
    expect(safeFilename(name)?.length).toBe(120);
  });
});

describe("en-tête de téléchargement", () => {
  it("reste valide avec un nom accentué", () => {
    const header = contentDisposition("facture-électricité.pdf");
    expect(header).toContain("inline;");
    expect(header).toContain("filename*=UTF-8''");
    // La version simple ne doit contenir que de l'ASCII imprimable entre guillemets.
    const plain = header.split('filename="')[1].split('"')[0];
    expect(plain).toMatch(/^[\x20-\x7e]*$/);
  });
});
