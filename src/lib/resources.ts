import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  achievements, announcements, assignments, attendance, challengeEntries, challenges, classes,
  evaluations, events, expenses, memorizations, notifications, payments, recordings, revisions, staff, students,
} from "@/db/schema";

export type ResourceTable = PgTable & { id: PgColumn };
export const resources: Record<string, { table: ResourceTable; fields: string[]; teacherWrite?: boolean }> = {
  students: { table: students, fields: ["userId", "parentId", "teacherId", "classId", "admissionNo", "name", "age", "gender", "birthDate", "guardianName", "guardianPhone", "level", "status", "memorizedPages", "points", "streak", "lastActive", "joinedAt"] },
  staff: { table: staff, fields: ["userId", "name", "email", "role", "jobTitle", "phone", "status", "hiredAt", "salary"] },
  // V5-6.42 — la fiche d'une classe porte aussi **le lien de la réunion** : la
  // salle dit où l'on entre, le lien dit comment entrer quand c'est à distance.
  // `teacherWrite` est ouvert, mais la route le restreint aux seuls champs du
  // lien et de sa classe (voir `TEACHER_CLASS_FIELDS`).
  classes: { table: classes, fields: ["name", "level", "teacherId", "room", "schedule", "capacity", "color", "status", "deliveryMode", "meetingUrl", "whiteboardUrl"], teacherWrite: true },
  memorizations: { table: memorizations, fields: ["studentId", "surahNumber", "surahName", "fromAyah", "toAyah", "page", "status", "mastery", "difficulty", "lapses", "lastRecited", "nextReview"], teacherWrite: true },
  revisions: { table: revisions, fields: ["studentId", "memorizationId", "title", "scheduledFor", "completedAt", "result", "errorCount", "priority", "source", "notes"], teacherWrite: true },
  assignments: { table: assignments, fields: ["studentId", "classId", "teacherId", "title", "type", "surahName", "fromAyah", "toAyah", "dueDate", "instructions", "status", "score", "feedback"], teacherWrite: true },
  evaluations: { table: evaluations, fields: ["studentId", "teacherId", "scheduledFor", "status", "surahName", "score", "tajweed", "fluency", "mistakes", "comments"], teacherWrite: true },
  attendance: { table: attendance, fields: ["studentId", "classId", "date", "status", "notes"], teacherWrite: true },
  recordings: { table: recordings, fields: ["studentId", "surahName", "ayah", "audioData", "transcript", "analysis", "duration", "teacherFeedback", "createdAt"], teacherWrite: true },
  payments: { table: payments, fields: ["studentId", "amount", "kind", "status", "method", "dueDate", "sessionStart", "paidAt", "receiptNo", "notes"] },
  expenses: { table: expenses, fields: ["category", "vendor", "amount", "date", "notes"] },
  announcements: { table: announcements, fields: ["title", "body", "audience", "authorId", "publishedAt", "pinned"] },
  events: { table: events, fields: ["title", "type", "startDate", "endDate", "description", "location"] },
  notifications: { table: notifications, fields: ["userId", "studentId", "title", "body", "type", "read"], teacherWrite: true },
  achievements: { table: achievements, fields: ["studentId", "title", "type", "description", "points", "certificateCode", "earnedAt"] },
  challenges: { table: challenges, fields: ["title", "description", "type", "startDate", "endDate", "target", "metric", "rewardPoints", "status"] },
  challengeEntries: { table: challengeEntries, fields: ["challengeId", "studentId", "classId", "participantName", "progress", "note", "updatedAt"], teacherWrite: true },
};

export function cleanResourceFields(resource: string, input: Record<string, unknown>) {
  const config = resources[resource];
  if (!config) return null;
  return Object.fromEntries(config.fields.filter((key) => key in input).map((key) => [key, input[key]]));
}
