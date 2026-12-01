import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { classes, dailyGoals, learningPlans, staff, students, users } from "@/db/schema";
import { localDate } from "@/lib/planner";
import { csvColumns, parseCsv, previewCsv } from "@/lib/csv-preview";

/** Transactional, insert-only import. Existing records are never updated. */
export async function importOtrojahCsv(kind: string, csv: string) {
  if (kind !== "students" && kind !== "teachers" && kind !== "assistants") {
    throw new Error("This category requires an account-invitation workflow and cannot yet be imported.");
  }
  const expected = csvColumns("otrojah", kind)!;
  const preview = previewCsv(csv, expected, kind);
  if (!preview.valid || preview.total === 0) throw new Error("CSV validation failed or file is empty.");
  if (preview.total > 500) throw new Error("Import limit is 500 rows per batch.");
  const [header, ...lines] = parseCsv(csv);
  const records = lines.map(cells => Object.fromEntries(header.map((key, i) => [key, cells[i] ?? ""])));
  return db.transaction(async tx => {
    if (kind === "students") {
      const admissions = records.map(r => r.admissionNo.trim());
      if (admissions.some(v => !v)) throw new Error("Every student must have an admissionNo.");
      if (new Set(admissions.map(v => v.toLowerCase())).size !== admissions.length) throw new Error("Duplicate admission numbers in CSV.");
      if ((await tx.select({ id: students.id }).from(students).where(inArray(students.admissionNo, admissions)).limit(1)).length) throw new Error("An admission number already exists.");
      const classIds = [...new Set(records.map(r => Number(r.classId)).filter(Boolean))];
      const teacherIds = [...new Set(records.map(r => Number(r.teacherId)).filter(Boolean))];
      const parentIds = [...new Set(records.map(r => Number(r.parentId)).filter(Boolean))];
      const validClasses = classIds.length ? await tx.select({ id: classes.id, teacherId: classes.teacherId }).from(classes).where(inArray(classes.id, classIds)) : [];
      const validTeachers = teacherIds.length ? await tx.select({ id: staff.id, role: staff.role }).from(staff).where(inArray(staff.id, teacherIds)) : [];
      const validParents = parentIds.length ? await tx.select({ id: users.id, role: users.role }).from(users).where(inArray(users.id, parentIds)) : [];
      if (validClasses.length !== classIds.length || validTeachers.length !== teacherIds.length || validParents.length !== parentIds.length) throw new Error("Unknown class, teacher, or parent reference.");
      if (validTeachers.some(t => t.role !== "teacher") || validParents.some(p => p.role !== "parent")) throw new Error("Invalid teacher or parent role.");
      for (const r of records) {
        const classRow = validClasses.find(c => c.id === Number(r.classId));
        if (classRow && r.teacherId && classRow.teacherId !== Number(r.teacherId)) throw new Error("Student teacher does not match the assigned class.");
        if (!r.age || Number(r.age) > 120) throw new Error("Student age must be between 1 and 120.");
        if (r.status && !["active", "inactive"].includes(r.status)) throw new Error("Invalid student status.");
      }
      for (const r of records) {
        const [created] = await tx.insert(students).values({
          name: r.name, admissionNo: r.admissionNo, age: Number(r.age), level: r.level || "Foundation",
          status: r.status || "active", classId: r.classId ? Number(r.classId) : null,
          teacherId: r.teacherId ? Number(r.teacherId) : null, parentId: r.parentId ? Number(r.parentId) : null,
          joinedAt: localDate(),
        }).returning({ id: students.id, level: students.level });
        const dailyNewAyahs = created.level === "Advanced" ? 8 : created.level === "Intermediate" ? 5 : 3;
        await tx.insert(learningPlans).values({ studentId: created.id, dailyNewAyahs, dailyRevisionAyahs: dailyNewAyahs * 3 });
        await tx.insert(dailyGoals).values({ studentId: created.id, date: localDate(), memorizationTarget: dailyNewAyahs, revisionTarget: dailyNewAyahs * 3 });
      }
    } else {
      const emails = records.map(r => r.email.trim().toLowerCase());
      if (new Set(emails).size !== emails.length) throw new Error("Duplicate emails in CSV.");
      const existing = await tx.select({ email: staff.email }).from(staff).where(inArray(staff.email, emails));
      const accounts = await tx.select({ email: users.email }).from(users).where(inArray(users.email, emails));
      if (existing.length || accounts.length) throw new Error("An email already exists in the school.");
      for (const r of records) if (r.status && !["active", "inactive"].includes(r.status)) throw new Error("Invalid staff status.");
      for (const r of records) await tx.insert(staff).values({
        name: r.name, email: r.email.trim().toLowerCase(), phone: r.phone || null,
        role: kind === "teachers" ? "teacher" : "assistant",
        jobTitle: kind === "teachers" ? "Quran Teacher" : "Assistant",
        status: r.status || "active", hiredAt: localDate(),
      });
    }
    return { imported: records.length, kind, school: "otrojah", importId: randomUUID(), existingRecordsUpdated: 0 };
  });
}
