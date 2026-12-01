export type School = "otrojah" | "ahl-alquran";
export type Kind = "students" | "teachers" | "parents" | "assistants";

const columns: Record<School, Record<Kind, string[]>> = {
  otrojah: {
    students: ["name", "admissionNo", "age", "level", "status", "classId", "teacherId", "parentId"],
    teachers: ["name", "email", "phone", "status"],
    parents: ["name", "email", "phone"],
    assistants: ["name", "email", "phone", "status"],
  },
  "ahl-alquran": {
    students: ["name", "email", "phone", "halaqaId", "notes"],
    teachers: ["name", "email", "phone", "halaqaId", "notes"],
    parents: ["name", "email", "phone", "notes"],
    assistants: ["name", "email", "phone", "notes"],
  },
};

export function csvColumns(school: string | null, kind: string | null): string[] | null {
  if (school !== "otrojah" && school !== "ahl-alquran") return null;
  if (kind !== "students" && kind !== "teachers" && kind !== "parents" && kind !== "assistants") return null;
  return columns[school][kind];
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') {
      if (cell.length) throw new Error("Invalid CSV quoting");
      quoted = true;
    } else if (ch === ",") {
      row.push(cell.trim()); cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error("Unclosed CSV quote");
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function previewCsv(text: string, expected: string[], kind: string) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error("Empty CSV");
  if (rows.length > 10001) throw new Error("Maximum 10000 records per file");
  const headers = rows[0];
  const errors: { line: number; message: string }[] = [];
  const missing = expected.filter((c) => !headers.includes(c));
  const unexpected = headers.filter((c) => !expected.includes(c));
  if (new Set(headers).size !== headers.length) errors.push({ line: 1, message: "Duplicate column names" });
  if (missing.length) errors.push({ line: 1, message: `Missing columns: ${missing.join(", ")}` });
  if (unexpected.length) errors.push({ line: 1, message: `Unexpected columns: ${unexpected.join(", ")}` });
  const records = rows.slice(1).map((cells, i) => {
    const line = i + 2;
    if (cells.length !== headers.length) errors.push({ line, message: `Expected ${headers.length} values, got ${cells.length}` });
    const record = Object.fromEntries(headers.map((key, index) => [key, cells[index] ?? ""]));
    if (!record.name?.trim()) errors.push({ line, message: "Name required" });
    if (expected.includes("admissionNo") && !record.admissionNo?.trim()) errors.push({ line, message: "Admission number required" });
    if (expected.includes("age") && (!record.age || !/^\d+$/.test(record.age) || Number(record.age) > 120)) errors.push({ line, message: "Age must be between 1 and 120" });
    if (record.status && !["active", "inactive"].includes(record.status)) errors.push({ line, message: "Invalid status" });
    if ((kind !== "students" || expected.includes("email")) && !record.email?.trim()) errors.push({ line, message: "Email required" });
    if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) errors.push({ line, message: "Invalid email" });
    for (const key of ["age", "classId", "teacherId", "parentId", "halaqaId"]) {
      if (record[key] && (!/^\d+$/.test(record[key]) || Number(record[key]) <= 0)) errors.push({ line, message: `Invalid ${key}` });
    }
    return record;
  });
  const seen = new Set<string>();
  for (const [i, record] of records.entries()) {
    const identifier = (record.email || record.admissionNo || "").toLowerCase();
    if (!identifier) continue;
    if (seen.has(identifier)) errors.push({ line: i + 2, message: "Duplicate identifier in CSV" });
    seen.add(identifier);
  }
  return { valid: errors.length === 0, total: records.length, columns: headers, errors: errors.slice(0, 100), truncatedErrors: errors.length > 100, preview: records.slice(0, 10), writeEnabled: false };
}
