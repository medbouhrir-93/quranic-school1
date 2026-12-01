import { inflateRawSync } from "node:zlib";

/**
 * V5-6.22 — Lire et écrire un fichier Excel (.xlsx) sans dépendance.
 *
 * Pourquoi écrire ça plutôt qu'installer une bibliothèque : chez le client,
 * l'installeur ne fait pas `npm install`, il écrit des fichiers et rejoue
 * `npm ci` sur le `package-lock.json` existant. Ajouter une dépendance oblige à
 * livrer un nouveau lockfile — et, en pratique, à espérer que le poste ait accès
 * au registre le jour de la mise à jour. Une école qui ne peut pas importer sa
 * liste parce qu'un paquet n'a pas pu être téléchargé, c'est exactement le genre
 * de panne qu'on ne veut pas créer.
 *
 * Un `.xlsx` est un fichier ZIP contenant du XML. Les deux besoins réels sont
 * étroits :
 *   - **lire** la première feuille d'un classeur (cellules texte, nombres,
 *     dates, chaînes partagées, chaînes en ligne) ;
 *   - **écrire** un modèle simple (en-têtes + quelques lignes).
 *
 * Ce module ne prétend pas être un tableur : ni formules, ni styles, ni
 * plusieurs feuilles, ni commentaires. Il lit ce qu'Excel produit pour une liste
 * d'élèves, et il écrit un modèle qu'Excel ouvre sans broncher.
 *
 * Format ZIP minimal, tel qu'implémenté ici :
 *   - lecture : répertoire central (signature 0x02014b50) → en-têtes locaux ;
 *   - écriture : entrées « stockées » (méthode 0) avec CRC-32, sans compression.
 *     Un modèle de 3 lignes pèse quelques kilo-octets : la compression ne sert à
 *     rien et le stockage évite tout risque d'incompatibilité.
 */

export type XlsxError = { ok: false; error: string };
export type XlsxOk = { ok: true; rows: string[][]; sheet: string };
export type XlsxRows = XlsxOk | XlsxError;

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

/** Décode un fichier ZIP en table `nom → contenu`. */
function unzip(buffer: Uint8Array): Map<string, Uint8Array> | XlsxError {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  // 1. Trouver le répertoire central (fin de fichier, en remontant).
  let eocd = -1;
  for (let offset = buffer.length - 22; offset >= 0 && offset >= buffer.length - 66000; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) return { ok: false, error: "Fichier illisible : ce n'est pas un classeur Excel (.xlsx)." };

  const count = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  const entries = new Map<string, Uint8Array>();

  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(pointer, true) !== CENTRAL_SIGNATURE) {
      return { ok: false, error: "Fichier illisible : répertoire du classeur endommagé." };
    }
    const method = view.getUint16(pointer + 10, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const localOffset = view.getUint32(pointer + 42, true);
    const name = new TextDecoder().decode(buffer.subarray(pointer + 46, pointer + 46 + nameLength));

    if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) {
      return { ok: false, error: `Fichier illisible : entrée « ${name} » introuvable.` };
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(start, start + compressedSize);

    try {
      if (method === 0) entries.set(name, raw);
      else if (method === 8) entries.set(name, new Uint8Array(inflateRawSync(raw)));
      // Autres méthodes (bzip2, LZMA) : ignorées, elles n'apparaissent pas dans
      // un fichier produit par Excel ou LibreOffice.
    } catch {
      return { ok: false, error: `Fichier illisible : l'entrée « ${name} » ne se décompresse pas.` };
    }

    pointer += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

const decode = (bytes: Uint8Array | undefined) => (bytes ? new TextDecoder().decode(bytes) : "");

/** Contenu texte d'une balise `<t>` (chaîne partagée ou en ligne). */
function textOf(xml: string): string {
  const parts: string[] = [];
  const pattern = /<t[^>]*>([\s\S]*?)<\/t>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) parts.push(unescapeXml(match[1]));
  return parts.join("");
}

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Les caractères de contrôle rendent le classeur invalide : Excel refuse
    // d'ouvrir un fichier qui en contient.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

/** « BC12 » → 54 (index de colonne, 0 = A). */
function columnIndex(reference: string): number {
  const letters = /^([A-Z]+)/.exec(reference.toUpperCase());
  if (!letters) return 0;
  let value = 0;
  for (const character of letters[1]) value = value * 26 + (character.charCodeAt(0) - 64);
  return value - 1;
}

/**
 * Lit la première feuille d'un classeur.
 * Les cellules vides conservent leur place : une colonne décalée dans Excel doit
 * rester décalée ici, sinon l'import lit la colonne du voisin.
 */
export function readXlsx(buffer: Uint8Array): XlsxRows {
  if (!buffer.length) return { ok: false, error: "Le fichier est vide." };
  const files = unzip(buffer);
  if ("ok" in files) return files;

  let sheetPath = "xl/worksheets/sheet1.xml";
  if (!files.has(sheetPath)) {
    const candidate = [...files.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort()[0];
    if (!candidate) return { ok: false, error: "Classeur sans feuille de calcul : vérifiez qu'il contient bien une grille remplie." };
    sheetPath = candidate;
  }

  const shared = new Map<number, string>();
  const sharedXml = decode(files.get("xl/sharedStrings.xml"));
  if (sharedXml) {
    const items = sharedXml.split(/<si[ >]/).slice(1);
    items.forEach((item, index) => shared.set(index, textOf(item)));
  }

  const sheetXml = decode(files.get(sheetPath));
  const rows: string[][] = [];
  const rowPattern = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowPattern.exec(sheetXml)) !== null) {
    const cells: string[] = [];
    const cellPattern = /<c([^>]*)>([\s\S]*?)<\/c>|<c([^>]*)\/>/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellPattern.exec(rowMatch[1])) !== null) {
      const attributes = cellMatch[1] ?? cellMatch[3] ?? "";
      const body = cellMatch[2] ?? "";
      const reference = /r="([A-Z]+\d+)"/.exec(attributes)?.[1] ?? "";
      const type = /t="([^"]+)"/.exec(attributes)?.[1] ?? "";
      const target = columnIndex(reference);

      let value = "";
      if (type === "s") {
        const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        value = raw === undefined ? "" : shared.get(Number(raw)) ?? "";
      } else if (type === "inlineStr") {
        value = textOf(body);
      } else if (type === "str" || type === "e") {
        value = unescapeXml(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
      } else {
        value = unescapeXml(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
      }

      if (!cells.length && target > 0) cells.push(...Array.from({ length: target }, () => ""));
      while (cells.length < target) cells.push("");
      cells[target] = value.trim();
    }
    // Une ligne entièrement vide est ignorée : Excel en produit des milliers.
    if (cells.some((cell) => cell !== "")) rows.push(cells);
  }

  if (!rows.length) return { ok: false, error: "La première feuille du classeur est vide." };
  return { ok: true, rows, sheet: sheetPath.split("/").pop() ?? "sheet1.xml" };
}

// ---------------------------------------------------------------------------
// Écriture
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function columnName(index: number): string {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

export type ZipEntry = { name: string; data: Uint8Array };

/**
 * Fabrique un paquet ZIP « stocké » à partir d'une liste d'entrées.
 * Exporté parce que les tests construisent des classeurs que ce module n'écrit
 * pas lui-même (chaînes partagées, par exemple) : c'est la seule façon de
 * vérifier la lecture sur autre chose que notre propre écriture.
 */
export function zipEntries(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + nameBytes.length + entry.data.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, LOCAL_SIGNATURE, true);
    view.setUint16(4, 20, true); // version nécessaire
    view.setUint16(6, 0, true); // pas de drapeau
    view.setUint16(8, 0, true); // stocké
    view.setUint16(10, 0, true); // heure
    view.setUint16(12, 0x21, true); // date (1980-01-01, fixe : sortie reproductible)
    view.setUint32(14, crc, true);
    view.setUint32(18, entry.data.length, true);
    view.setUint32(22, entry.data.length, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(entry.data, 30 + nameBytes.length);
    chunks.push(local);

    const directory = new Uint8Array(46 + nameBytes.length);
    const directoryView = new DataView(directory.buffer);
    directoryView.setUint32(0, CENTRAL_SIGNATURE, true);
    directoryView.setUint16(4, 20, true);
    directoryView.setUint16(6, 20, true);
    directoryView.setUint16(8, 0, true);
    directoryView.setUint16(10, 0, true);
    directoryView.setUint16(12, 0, true);
    directoryView.setUint16(14, 0x21, true);
    directoryView.setUint32(16, crc, true);
    directoryView.setUint32(20, entry.data.length, true);
    directoryView.setUint32(24, entry.data.length, true);
    directoryView.setUint16(28, nameBytes.length, true);
    directoryView.setUint32(42, offset, true);
    directory.set(nameBytes, 46);
    central.push(directory);

    offset += local.length;
  }

  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, EOCD_SIGNATURE, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  const total = offset + centralSize + end.length;
  const output = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of [...chunks, ...central, end]) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}

/**
 * Construit un classeur d'une seule feuille. Les cellules purement numériques
 * restent des nombres (Excel ne les affiche pas avec un triangle vert), le reste
 * est du texte.
 */
export function writeXlsx(rows: string[][], sheetName = "Inscriptions"): Uint8Array {
  const encoder = new TextEncoder();
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Inscriptions";

  const sheetRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((cell, columnIndexValue) => {
          const reference = `${columnName(columnIndexValue)}${rowIndex + 1}`;
          if (cell === "") return "";
          const numeric = /^-?\d+(\.\d+)?$/.test(cell);
          return numeric
            ? `<c r="${reference}"><v>${cell}</v></c>`
            : `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(safeSheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;

  return zipEntries([
    { name: "[Content_Types].xml", data: encoder.encode(contentTypes) },
    { name: "_rels/.rels", data: encoder.encode(rootRels) },
    { name: "xl/workbook.xml", data: encoder.encode(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: encoder.encode(workbookRels) },
    { name: "xl/worksheets/sheet1.xml", data: encoder.encode(sheet) },
  ]);
}

/** Utilitaire de test et de recette : le même contenu, en base64. */
export const toBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");
export const fromBase64 = (value: string): Uint8Array => new Uint8Array(Buffer.from(value, "base64"));
