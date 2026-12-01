import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aqUsers, staff, students, users } from "@/db/schema";
import { csvColumns, type Kind, type School } from "@/lib/csv-preview";

/** Escape CSV syntax and prevent spreadsheet formula execution on opening an export. */
function cell(value: unknown): string {
  let raw = value == null ? "" : String(value);
  if (/^[\s\u0000-\u001f]*[=+@\-]/.test(raw)) raw = "'" + raw;
  return '"' + raw.replace(/"/g, '""') + '"';
}

export async function exportSchoolCsv(school: School, kind: Kind): Promise<string> {
  const columns = csvColumns(school, kind);
  if (!columns) throw new Error("Invalid export category");
  let records: Record<string, unknown>[] = [];
  if (school === "otrojah") {
    if (kind === "students") {
      records = (await db.select({ name: students.name, admissionNo: students.admissionNo, age: students.age, level: students.level, status: students.status, classId: students.classId, teacherId: students.teacherId, parentId: students.parentId }).from(students)).map(row => ({ ...row }));
    } else if (kind === "parents") {
      records = (await db.select({ name: users.name, email: users.email, phone: users.phone }).from(users).where(eq(users.role, "parent"))).map(row => ({ ...row }));
    } else {
      records = (await db.select({ name: staff.name, email: staff.email, phone: staff.phone, status: staff.status }).from(staff).where(eq(staff.role, kind === "teachers" ? "teacher" : "assistant"))).map(row => ({ ...row }));
    }
  } else {
    // Ahl Al-Quran currently has only admin, teacher and student accounts.
    // Parent and assistant exports are empty until dedicated roles exist.
    if (kind === "students" || kind === "teachers") {
      records = (await db.select({ name: aqUsers.name, email: aqUsers.email, phone: aqUsers.phone, notes: aqUsers.notes }).from(aqUsers).where(eq(aqUsers.role, kind === "students" ? "student" : "teacher"))).map(row => ({ ...row, halaqaId: "" }));
    }
  }
  return "\uFEFF" + [columns.map(cell).join(","), ...records.map(record => columns.map(column => cell(record[column])).join(","))].join("\r\n") + "\r\n";
}
