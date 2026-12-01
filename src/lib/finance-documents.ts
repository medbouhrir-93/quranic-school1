import { FINANCE_KINDS, isFinanceKind, type FinanceKind } from "@/lib/finance-entry";

/**
 * V5-6.37 — Ce qu'un justificatif a le droit d'être.
 *
 * Une école joint une facture (PDF), une photo de reçu (JPEG), une capture
 * d'écran d'un virement (PNG) ou le bordereau d'une banque. Rien d'autre : un
 * fichier `.exe` ou `.svg` (qui peut porter du script) n'a aucune raison d'entrer.
 *
 * Ces règles sont écrites une fois, lues par la route et par l'écran : un refus
 * côté serveur qui ne serait pas annoncé côté écran ferait tourner en rond.
 */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 Mio
export const MAX_DOCUMENTS_PER_ENTRY = 8;

export const ALLOWED_DOCUMENT_TYPES: { mime: string; label: string; extensions: string[] }[] = [
  { mime: "application/pdf", label: "PDF", extensions: [".pdf"] },
  { mime: "image/jpeg", label: "JPEG", extensions: [".jpg", ".jpeg"] },
  { mime: "image/png", label: "PNG", extensions: [".png"] },
  { mime: "image/webp", label: "WebP", extensions: [".webp"] },
  { mime: "image/heic", label: "HEIC", extensions: [".heic", ".heif"] },
];

export type DocumentRejection = { code: "type" | "size" | "empty" | "entry" | "count" | "name"; message: string };

export const DOCUMENT_REJECTIONS: Record<DocumentRejection["code"], string> = {
  type: "Format non accepté : PDF, JPEG, PNG, WebP ou HEIC.",
  size: `Fichier trop lourd : 5 Mio au maximum par justificatif.`,
  empty: "Le fichier est vide.",
  entry: "Écriture inconnue : le justificatif doit être rattaché à une écriture existante.",
  count: `Cette écriture a déjà ${MAX_DOCUMENTS_PER_ENTRY} justificatifs : retirez-en un avant d'en ajouter un autre.`,
  name: "Nom de fichier invalide.",
};

export function allowedMime(mime: string): boolean {
  return ALLOWED_DOCUMENT_TYPES.some((entry) => entry.mime === mime.toLowerCase());
}

/** Ce que le navigateur a le droit de proposer dans le sélecteur de fichiers. */
export const DOCUMENT_ACCEPT = ALLOWED_DOCUMENT_TYPES.flatMap((entry) => [entry.mime, ...entry.extensions]).join(",");

/**
 * Nettoie un nom de fichier venu du client.
 *
 * On ne garde que le dernier segment (pas de `../../../`), on retire les caractères
 * de contrôle et les séparateurs, et on borne la longueur. Le nom sert à
 * l'affichage et à l'en-tête `Content-Disposition` ; il ne touche jamais le disque.
 */
export function safeFilename(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/["<>|:*?]/g, "_")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return null;
  return cleaned.slice(0, 120);
}

/**
 * Valide un justificatif avant de l'écrire.
 *
 * `mime` vient du navigateur : il peut mentir. On l'accepte donc **en plus** d'une
 * vérification des premiers octets, qui reconnaît les cinq formats autorisés — un
 * `application/pdf` qui commence par `MZ` (exécutable Windows) est refusé.
 */
export function validateDocument(input: {
  name: unknown;
  mime: unknown;
  size: unknown;
  bytes: Uint8Array | null;
}): { ok: true; filename: string; mime: string; size: number } | { ok: false; rejection: DocumentRejection } {
  const filename = safeFilename(input.name);
  if (!filename) return { ok: false, rejection: { code: "name", message: DOCUMENT_REJECTIONS.name } };
  const declared = typeof input.mime === "string" ? input.mime.toLowerCase() : "";
  const size = typeof input.size === "number" ? input.size : Number.NaN;
  if (!Number.isFinite(size) || size <= 0 || !input.bytes || input.bytes.length === 0) {
    return { ok: false, rejection: { code: "empty", message: DOCUMENT_REJECTIONS.empty } };
  }
  if (size > MAX_DOCUMENT_BYTES || input.bytes.length > MAX_DOCUMENT_BYTES) {
    return { ok: false, rejection: { code: "size", message: DOCUMENT_REJECTIONS.size } };
  }
  const sniffed = sniffMime(input.bytes);
  if (!sniffed || (declared && allowedMime(declared) && declared !== sniffed && !sameFamily(declared, sniffed))) {
    return { ok: false, rejection: { code: "type", message: DOCUMENT_REJECTIONS.type } };
  }
  return { ok: true, filename, mime: sniffed, size: input.bytes.length };
}

/** JPEG et HEIC partagent parfois un en-tête proche : on tolère la famille. */
function sameFamily(declared: string, sniffed: string): boolean {
  if (declared === sniffed) return true;
  return declared.startsWith("image/") && sniffed.startsWith("image/");
}

/** Reconnaît les cinq formats autorisés par leurs premiers octets. */
export function sniffMime(bytes: Uint8Array): string | null {
  const b = bytes;
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((value, position) => b[offset + position] === value);

  if (startsWith([0x25, 0x50, 0x44, 0x46])) return "application/pdf"; // %PDF
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  // HEIC : boîte ISO « ftyp » puis marque heic/heix/mif1.
  if (startsWith([0x66, 0x74, 0x79, 0x70], 4)) {
    const brand = String.fromCharCode(...b.slice(8, 12));
    if (["heic", "heix", "hevc", "mif1", "msf1"].includes(brand)) return "image/heic";
  }
  return null;
}

/** Le nom à présenter dans l'en-tête de téléchargement, sans casser l'en-tête. */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_");
  return `inline; filename="${ascii.replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function isDocumentKind(value: unknown): value is FinanceKind {
  return isFinanceKind(value) && (FINANCE_KINDS as string[]).includes(value);
}
