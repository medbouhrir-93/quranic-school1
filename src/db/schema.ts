import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("parent"),
  phone: text("phone"),
  /** Each user's own interface language: en | fr | ar. */
  language: text("language").notNull().default("en"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staff = pgTable("staff", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  role: text("role").notNull().default("teacher"),
  jobTitle: text("job_title").notNull().default("Quran Teacher"),
  phone: text("phone"),
  status: text("status").notNull().default("active"),
  hiredAt: text("hired_at").notNull(),
  salary: integer("salary").notNull().default(0),
});

export const classes = pgTable("classes", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  level: text("level").notNull(),
  teacherId: integer("teacher_id").references(() => staff.id, { onDelete: "set null" }),
  room: text("room").notNull(),
  schedule: text("schedule").notNull(),
  capacity: integer("capacity").notNull().default(12),
  color: text("color").notNull().default("#1f6b4f"),
  status: text("status").notNull().default("active"),
  /** Reciter recommended for everyone in this class unless a student has their own choice. */
  defaultReciter: text("default_reciter"),
  deliveryMode: text("delivery_mode").notNull().default("onsite"),
  meetingUrl: text("meeting_url"),
  whiteboardUrl: text("whiteboard_url"),
});

export const students = pgTable("students", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  parentId: integer("parent_id").references(() => users.id, { onDelete: "set null" }),
  teacherId: integer("teacher_id").references(() => staff.id, { onDelete: "set null" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "set null" }),
  admissionNo: text("admission_no").notNull().unique(),
  name: text("name").notNull(),
  age: integer("age").notNull(),
  gender: text("gender").notNull().default("male"),
  /**
   * V5-6.24 — identité telle qu'elle arrive du fichier de rentrée.
   * Nullable de bout en bout : une école qui ne connaît pas la date de naissance
   * d'un élève n'a pas à en inventer une.
   */
  birthDate: date("birth_date"),
  guardianName: text("guardian_name"),
  guardianPhone: text("guardian_phone"),
  level: text("level").notNull().default("Foundation"),
  status: text("status").notNull().default("active"),
  memorizedPages: integer("memorized_pages").notNull().default(0),
  points: integer("points").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  lastActive: text("last_active"),
  joinedAt: text("joined_at").notNull(),
  /** The student's own choice of reciter. Empty means "use the class or school default". */
  preferredReciter: text("preferred_reciter"),
  /** When true a teacher has set the reciter for this student and the student cannot change it. */
  reciterLocked: boolean("reciter_locked").notNull().default(false),
  /** Last listening position so a student can resume where they stopped. */
  lastListenedSurah: integer("last_listened_surah"),
  lastListenedAyah: integer("last_listened_ayah"),
});

/**
 * V5-6.17 — Années scolaires.
 *
 * Un élève ne se réinscrit pas « dans l'école » : il se réinscrit **dans une
 * année**, avec une classe. Une seule année peut être active à la fois (index
 * unique partiel en base), pour que deux rentrées ne coexistent jamais.
 */
export const academicYears = pgTable("academic_years", {
  id: serial("id").primaryKey(),
  school: text("school").notNull().default("otrojah"),
  label: text("label").notNull(),
  startsOn: text("starts_on").notNull(),
  endsOn: text("ends_on").notNull(),
  status: text("status").notNull().default("draft"),
  createdAt: text("created_at").notNull().default(sql`to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
});

/**
 * V5-6.17 — Inscription d'un élève dans une année (réinscription).
 *
 * La ligne ne remplace rien : elle AJOUTE la dimension « année » sans déplacer
 * l'élève, sa classe actuelle ni son historique de présences et de mémorisation.
 * `pending` ne change rien d'autre ; `confirmed` est la validation de l'école.
 */
export const studentEnrollments = pgTable("student_enrollments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  yearId: integer("year_id").notNull().references(() => academicYears.id, { onDelete: "cascade" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "set null" }),
  status: text("status").notNull().default("pending"),
  note: text("note"),
  requestedBy: integer("requested_by").references(() => users.id, { onDelete: "set null" }),
  requestedByRole: text("requested_by_role").notNull().default("admin"),
  decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: text("decided_at"),
  createdAt: text("created_at").notNull().default(sql`to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
});

export const learningPlans = pgTable("learning_plans", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }).unique(),
  dailyNewAyahs: integer("daily_new_ayahs").notNull().default(3),
  dailyRevisionAyahs: integer("daily_revision_ayahs").notNull().default(10),
  sessionsPerWeek: integer("sessions_per_week").notNull().default(5),
  focus: text("focus").notNull().default("Fluency and retention"),
  pace: text("pace").notNull().default("Steady"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const memorizations = pgTable("memorizations", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  surahNumber: integer("surah_number").notNull(),
  surahName: text("surah_name").notNull(),
  fromAyah: integer("from_ayah").notNull(),
  toAyah: integer("to_ayah").notNull(),
  page: integer("page").notNull().default(1),
  status: text("status").notNull().default("learning"),
  mastery: integer("mastery").notNull().default(20),
  difficulty: integer("difficulty").notNull().default(3),
  lapses: integer("lapses").notNull().default(0),
  lastRecited: text("last_recited"),
  nextReview: text("next_review").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const revisions = pgTable("revisions", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  memorizationId: integer("memorization_id").references(() => memorizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  scheduledFor: text("scheduled_for").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  result: text("result"),
  errorCount: integer("error_count").notNull().default(0),
  priority: text("priority").notNull().default("normal"),
  source: text("source").notNull().default("smart"),
  notes: text("notes"),
});

export const dailyGoals = pgTable("daily_goals", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  memorizationTarget: integer("memorization_target").notNull().default(3),
  revisionTarget: integer("revision_target").notNull().default(10),
  memorizedCompleted: integer("memorized_completed").notNull().default(0),
  revisedCompleted: integer("revised_completed").notNull().default(0),
}, (table) => [unique("daily_goal_student_date").on(table.studentId, table.date)]);

export const assignments = pgTable("assignments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => students.id, { onDelete: "cascade" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").references(() => staff.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  type: text("type").notNull().default("Hifz"),
  surahName: text("surah_name").notNull(),
  fromAyah: integer("from_ayah").notNull().default(1),
  toAyah: integer("to_ayah").notNull().default(1),
  dueDate: text("due_date").notNull(),
  instructions: text("instructions").notNull(),
  status: text("status").notNull().default("assigned"),
  score: integer("score"),
  feedback: text("feedback"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const evaluations = pgTable("evaluations", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").references(() => staff.id, { onDelete: "set null" }),
  scheduledFor: text("scheduled_for").notNull(),
  status: text("status").notNull().default("scheduled"),
  surahName: text("surah_name").notNull(),
  score: integer("score"),
  tajweed: integer("tajweed"),
  fluency: integer("fluency"),
  mistakes: text("mistakes"),
  comments: text("comments"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const recordings = pgTable("recordings", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  surahName: text("surah_name").notNull(),
  ayah: integer("ayah").notNull(),
  audioData: text("audio_data"),
  transcript: text("transcript"),
  analysis: jsonb("analysis"),
  duration: integer("duration").notNull().default(0),
  teacherFeedback: text("teacher_feedback"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendance = pgTable("attendance", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  status: text("status").notNull().default("present"),
  notes: text("notes"),
}, (table) => [unique("attendance_student_date").on(table.studentId, table.date)]);

/**
 * V5-6.16 — Justification d'absence, avec pièce jointe facultative.
 *
 * Une absence justifiée n'est « reconnue » qu'après décision de l'école :
 * `pending` ne change rien au registre, `accepted` fait passer la ligne
 * `attendance` à `excused`, `rejected` la laisse `absent`. Une justification ne
 * produit JAMAIS un retard : c'est une autre réalité.
 */
export const attendanceJustifications = pgTable("attendance_justifications", {
  id: serial("id").primaryKey(),
  attendanceId: integer("attendance_id").notNull().references(() => attendance.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"),
  fileName: text("file_name"),
  fileType: text("file_type"),
  fileSize: integer("file_size"),
  fileSha256: text("file_sha256"),
  fileData: text("file_data"),
  submittedBy: integer("submitted_by").references(() => users.id, { onDelete: "set null" }),
  submittedByRole: text("submitted_by_role").notNull().default("parent"),
  decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
  decidedAt: text("decided_at"),
  decisionNote: text("decision_note"),
  createdAt: text("created_at").notNull().default(sql`to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
});

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => students.id, { onDelete: "set null" }),
  amount: integer("amount").notNull(),
  kind: text("kind").notNull().default("Tuition"),
  status: text("status").notNull().default("pending"),
  method: text("method"),
  dueDate: text("due_date").notNull(),
  /** First day of the billed session. Reminder timing counts from here (falls back to dueDate). */
  sessionStart: text("session_start"),
  paidAt: text("paid_at"),
  receiptNo: text("receipt_no").notNull().unique(),
  notes: text("notes"),
  /** V5-6.39 — Annulation : une écriture annulée ne compte dans aucun total, */
  /** elle n'est jamais supprimée. Les quatre colonnes vont ensemble (voir 0018). */
  cancelledAt: date("cancelled_at"),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  statusBeforeCancel: text("status_before_cancel"),
});

/**
 * Automated payment follow-up log: one row per stage + channel, so each reminder
 * is sent at most once. Stages: day5 / day10 (email + sms) and in_person (task).
 */
export const paymentReminders = pgTable("payment_reminders", {
  id: serial("id").primaryKey(),
  paymentId: integer("payment_id").notNull().references(() => payments.id, { onDelete: "cascade" }),
  stage: text("stage").notNull(),
  channel: text("channel").notNull(),
  recipient: text("recipient"),
  status: text("status").notNull().default("sending"),
  provider: text("provider"),
  message: text("message"),
  error: text("error"),
  outcome: text("outcome"),
  note: text("note"),
  completedBy: integer("completed_by").references(() => users.id, { onDelete: "set null" }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("payment_reminder_stage_channel").on(table.paymentId, table.stage, table.channel)]);

export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  vendor: text("vendor").notNull(),
  amount: integer("amount").notNull(),
  date: text("date").notNull(),
  notes: text("notes"),
  /** V5-6.34 — `due` : facture reçue, pas encore payée. `paid` : argent sorti. */
  status: text("status").notNull().default("paid"),
  /** Date du règlement — `null` tant que la facture n'est pas payée. */
  settledAt: text("settled_at"),
  /** V5-6.39 — Annulation : une écriture annulée ne compte dans aucun total, */
  /** elle n'est jamais supprimée. Les quatre colonnes vont ensemble (voir 0018). */
  cancelledAt: date("cancelled_at"),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  statusBeforeCancel: text("status_before_cancel"),
});

export const announcements = pgTable("announcements", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  audience: text("audience").notNull().default("Everyone"),
  authorId: integer("author_id").references(() => users.id, { onDelete: "set null" }),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  pinned: boolean("pinned").notNull().default(false),
});

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  type: text("type").notNull().default("School"),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
  description: text("description").notNull(),
  location: text("location").notNull().default("Main campus"),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  studentId: integer("student_id").references(() => students.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  type: text("type").notNull().default("progress"),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const achievements = pgTable("achievements", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  type: text("type").notNull().default("badge"),
  description: text("description").notNull(),
  points: integer("points").notNull().default(0),
  certificateCode: text("certificate_code"),
  earnedAt: timestamp("earned_at", { withTimezone: true }).notNull().defaultNow(),
});

export const challenges = pgTable("challenges", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  type: text("type").notNull().default("class"),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  target: integer("target").notNull().default(7),
  metric: text("metric").notNull().default("consistent days"),
  rewardPoints: integer("reward_points").notNull().default(100),
  status: text("status").notNull().default("active"),
});

export const challengeEntries = pgTable("challenge_entries", {
  id: serial("id").primaryKey(),
  challengeId: integer("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
  studentId: integer("student_id").references(() => students.id, { onDelete: "cascade" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "cascade" }),
  participantName: text("participant_name").notNull(),
  progress: integer("progress").notNull().default(0),
  note: text("note"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [unique("challenge_participant").on(table.challengeId, table.participantName)]);

// ───────────────────────── Al-Qaïda An-Nourania module ─────────────────────────

/** One row per enrolled student and lesson (1–17). No row = not enrolled. */
export const nouraniaProgress = pgTable("nourania_progress", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  lessonId: integer("lesson_id").notNull(),
  status: text("status").notNull().default("locked"), // locked | open | done
  teacherLocked: boolean("teacher_locked").notNull().default(false),
  bestScore: integer("best_score").notNull().default(0),
  stars: integer("stars").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  gamesPassed: jsonb("games_passed").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("nourania_progress_student_lesson").on(table.studentId, table.lessonId)]);

export const nouraniaResults = pgTable("nourania_results", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  lessonId: integer("lesson_id").notNull(),
  gameType: text("game_type").notNull(),
  gameId: integer("game_id"),
  difficulty: integer("difficulty").notNull().default(1),
  mode: text("mode").notNull().default("solo"), // solo | assignment | live | tutor
  correct: integer("correct").notNull().default(0),
  total: integer("total").notNull().default(0),
  score: integer("score").notNull().default(0),
  xp: integer("xp").notNull().default(0),
  durationSec: integer("duration_sec").notNull().default(0),
  details: jsonb("details").$type<{ item: string; skill: string; ok: boolean; heard?: string }[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Running tally per student, item and skill — the basis of the learning analytics. */
export const nouraniaMastery = pgTable("nourania_mastery", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  item: text("item").notNull(),
  skill: text("skill").notNull(),
  lessonId: integer("lesson_id").notNull(),
  correct: integer("correct").notNull().default(0),
  wrong: integer("wrong").notNull().default(0),
  spokenCorrect: integer("spoken_correct").notNull().default(0),
  spokenWrong: integer("spoken_wrong").notNull().default(0),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("nourania_mastery_student_item_skill").on(table.studentId, table.item, table.skill)]);

/** Games built in the Game Studio. Students only ever see status = published. */
export const nouraniaGames = pgTable("nourania_games", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  gameType: text("game_type").notNull(),
  lessonIds: jsonb("lesson_ids").$type<number[]>().notNull().default([]),
  items: jsonb("items").$type<string[]>().notNull().default([]),
  difficulty: integer("difficulty").notNull().default(1),
  questionCount: integer("question_count").notNull().default(10),
  objective: text("objective"),
  source: text("source").notNull().default("manual"), // manual | generator | ai | copy
  status: text("status").notNull().default("draft"), // draft | pending | published
  shared: boolean("shared").notNull().default(false),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  approvedBy: integer("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const nouraniaAssignments = pgTable("nourania_assignments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => students.id, { onDelete: "cascade" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "cascade" }),
  lessonId: integer("lesson_id").notNull(),
  gameType: text("game_type"),
  gameId: integer("game_id").references(() => nouraniaGames.id, { onDelete: "cascade" }),
  difficulty: integer("difficulty").notNull().default(1),
  dueDate: text("due_date"),
  note: text("note"),
  assignedBy: integer("assigned_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A teacher's sign-off on a lesson's Arabic content. Students cannot open a lesson without it. */
export const nouraniaReviews = pgTable("nourania_reviews", {
  id: serial("id").primaryKey(),
  lessonId: integer("lesson_id").notNull().unique(),
  status: text("status").notNull().default("pending"), // pending | approved
  hidden: jsonb("hidden").$type<string[]>().notNull().default([]),
  note: text("note"),
  reviewedBy: integer("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
});

/** A teacher's own recording of an item. Played instead of the device voice when present. */
export const nouraniaAudio = pgTable("nourania_audio", {
  id: serial("id").primaryKey(),
  item: text("item").notNull().unique(),
  audioData: text("audio_data").notNull(),
  mime: text("mime").notNull().default("audio/webm"),
  recordedBy: integer("recorded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const nouraniaCompetitions = pgTable("nourania_competitions", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  mode: text("mode").notNull().default("team"), // team | individual
  lessonIds: jsonb("lesson_ids").$type<number[]>().notNull().default([]),
  classId: integer("class_id").references(() => classes.id, { onDelete: "set null" }),
  status: text("status").notNull().default("closed"),
  teams: jsonb("teams").$type<{ name: string; color: string; studentIds: number[]; score: number }[]>().notNull().default([]),
  startDate: text("start_date"),
  endDate: text("end_date"),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ───────────────────────── Quran Games Platform ─────────────────────────

/** Structured Tajweed & Quranic curriculum topics editable by administrators. */
export const qgTopics = pgTable("qg_topics", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  category: text("category").notNull().default("tajweed"), // tajweed | hifz | morajaa | letters | knowledge
  titleEn: text("title_en").notNull(),
  titleFr: text("title_fr").notNull(),
  titleAr: text("title_ar").notNull(),
  summaryEn: text("summary_en").notNull(),
  summaryFr: text("summary_fr").notNull(),
  summaryAr: text("summary_ar").notNull(),
  subtopics: jsonb("subtopics").$type<string[]>().notNull().default([]),
  letters: jsonb("letters").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Approved, centralized question bank supporting Tajweed, Hifz, Morajaa and Knowledge games. */
export const qgQuestions = pgTable("qg_questions", {
  id: serial("id").primaryKey(),
  topicSlug: text("topic_slug").notNull(),
  category: text("category").notNull().default("tajweed"),
  difficulty: integer("difficulty").notNull().default(1), // 1 | 2 | 3
  ageGroup: text("age_group").notNull().default("6-18"),
  promptEn: text("prompt_en").notNull(),
  promptFr: text("prompt_fr").notNull(),
  promptAr: text("prompt_ar").notNull(),
  quranicText: text("quranic_text"),
  surahRef: text("surah_ref"),
  globalAyah: integer("global_ayah"),
  options: jsonb("options").$type<{ en: string; fr: string; ar: string }[]>().notNull().default([]),
  correctIndex: integer("correct_index").notNull().default(0),
  explanationEn: text("explanation_en").notNull(),
  explanationFr: text("explanation_fr").notNull(),
  explanationAr: text("explanation_ar").notNull(),
  meta: jsonb("meta").$type<Record<string, string | number>>().notNull().default({}),
  verified: boolean("verified").notNull().default(true),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  approvedBy: integer("approved_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type QgStudioQuestion = {
  id: string;
  topicSlug: string;
  difficulty: number;
  prompt: string;
  quranicText?: string;
  surahRef?: string;
  globalAyah?: number | null;
  options: string[];
  correctIndex: number;
  explanation: string;
  audioData?: string | null;
  imageUrl?: string | null;
};

/** Games created via Templates, Manual Builder, or AI Game Studio. */
export const qgCustomGames = pgTable("qg_custom_games", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  templateId: text("template_id").notNull().default("quick-fire"),
  category: text("category").notNull().default("tajweed"),
  topicSlugs: jsonb("topic_slugs").$type<string[]>().notNull().default([]),
  ageGroup: text("age_group").notNull().default("9-12"),
  durationMin: integer("duration_min").notNull().default(10),
  rewardXp: integer("reward_xp").notNull().default(50),
  difficulty: integer("difficulty").notNull().default(2),
  maxParticipants: integer("max_participants").notNull().default(30),
  teamMode: boolean("team_mode").notNull().default(false),
  language: text("language").notNull().default("en"),
  instructions: text("instructions").notNull().default(""),
  scoringRules: text("scoring_rules").notNull().default(""),
  aiPrompt: text("ai_prompt"),
  questions: jsonb("questions").$type<QgStudioQuestion[]>().notNull().default([]),
  source: text("source").notNull().default("manual"), // template | manual | ai
  status: text("status").notNull().default("draft"), // draft | pending | published | archived
  isTemplate: boolean("is_template").notNull().default(false),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  approvedBy: integer("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Persistent play sessions linked to student profiles. */
export const qgSessions = pgTable("qg_sessions", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  gameKey: text("game_key").notNull(),
  customGameId: integer("custom_game_id").references(() => qgCustomGames.id, { onDelete: "set null" }),
  category: text("category").notNull().default("tajweed"),
  topicSlug: text("topic_slug").notNull().default("general"),
  difficulty: integer("difficulty").notNull().default(1),
  questionsTotal: integer("questions_total").notNull().default(0),
  correctCount: integer("correct_count").notNull().default(0),
  accuracy: integer("accuracy").notNull().default(0),
  avgResponseMs: integer("avg_response_ms").notNull().default(0),
  durationSec: integer("duration_sec").notNull().default(0),
  score: integer("score").notNull().default(0),
  xpEarned: integer("xp_earned").notNull().default(0),
  weakTopics: jsonb("weak_topics").$type<string[]>().notNull().default([]),
  details: jsonb("details").$type<{ topicSlug: string; ok: boolean; responseMs?: number }[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Running Tajweed / Quran mastery per student and topic. */
export const qgTopicMastery = pgTable("qg_topic_mastery", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  topicSlug: text("topic_slug").notNull(),
  correct: integer("correct").notNull().default(0),
  wrong: integer("wrong").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  lastPracticed: timestamp("last_practiced", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("qg_topic_mastery_student_topic").on(table.studentId, table.topicSlug)]);

/** Student gaming profile: avatar, Empire buildings/resources, Adventure stages, Flashcard SRS, daily challenges. */
export const qgPlayerProfiles = pgTable("qg_player_profiles", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }).unique(),
  avatarId: text("avatar_id").notNull().default("lantern"),
  unlockedAvatars: jsonb("unlocked_avatars").$type<string[]>().notNull().default(["lantern", "compass"]),
  empireResources: jsonb("empire_resources").$type<{ scrolls: number; gold: number; gems: number }>().notNull().default({ scrolls: 40, gold: 60, gems: 10 }),
  empireBuildings: jsonb("empire_buildings").$type<Record<string, number>>().notNull().default({ library: 1, garden: 1 }),
  empireDecorations: jsonb("empire_decorations").$type<string[]>().notNull().default([]),
  adventureStage: integer("adventure_stage").notNull().default(1),
  adventureStars: jsonb("adventure_stars").$type<Record<string, number>>().notNull().default({}),
  flashcardSrs: jsonb("flashcard_srs").$type<Record<string, { box: number; nextDue: string; mastered: boolean }>>().notNull().default({}),
  dailyChallengeDate: text("daily_challenge_date"),
  dailyChallengeCount: integer("daily_challenge_count").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Teacher assignments for homework or async competitions with deadlines. */
export const qgAssignments = pgTable("qg_assignments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => students.id, { onDelete: "cascade" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "cascade" }),
  gameKey: text("game_key").notNull(),
  customGameId: integer("custom_game_id").references(() => qgCustomGames.id, { onDelete: "cascade" }),
  topicSlug: text("topic_slug"),
  difficulty: integer("difficulty").notNull().default(1),
  mode: text("mode").notNull().default("homework"), // homework | async_competition
  dueDate: text("due_date"),
  note: text("note"),
  assignedBy: integer("assigned_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type QgLiveParticipant = {
  studentId: number;
  name: string;
  avatarId: string;
  teamId?: string;
  score: number;
  correct: number;
  answered: number;
  baselineAccuracy: number;
  answers: Record<string, { choice: number; ok: boolean; responseMs: number }>;
  joinedAt: string;
};

/** Real-time classroom competitions with join codes, pause/resume, individual & team modes. */
export const qgLiveRooms = pgTable("qg_live_rooms", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  hostUserId: integer("host_user_id").references(() => users.id, { onDelete: "set null" }),
  classId: integer("class_id").references(() => classes.id, { onDelete: "set null" }),
  mode: text("mode").notNull().default("live"), // individual | team | live
  gameKey: text("game_key").notNull().default("quick-fire"),
  customGameId: integer("custom_game_id").references(() => qgCustomGames.id, { onDelete: "set null" }),
  topicSlug: text("topic_slug").notNull().default("noon-sakinah"),
  status: text("status").notNull().default("lobby"), // lobby | active | paused | finished
  currentIndex: integer("current_index").notNull().default(0),
  questions: jsonb("questions").$type<QgStudioQuestion[]>().notNull().default([]),
  teams: jsonb("teams").$type<{ id: string; name: string; color: string }[]>().notNull().default([]),
  participants: jsonb("participants").$type<QgLiveParticipant[]>().notNull().default([]),
  deadline: text("deadline"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Admin-configurable rewards, XP rules, and teacher permissions. */
export const qgSettings = pgTable("qg_settings", {
  id: integer("id").primaryKey().default(1),
  xpPerCorrect: integer("xp_per_correct").notNull().default(10),
  xpCompletionBonus: integer("xp_completion_bonus").notNull().default(20),
  xpConsistencyBonus: integer("xp_consistency_bonus").notNull().default(25),
  xpImprovementBonus: integer("xp_improvement_bonus").notNull().default(15),
  dailyGoalGames: integer("daily_goal_games").notNull().default(3),
  teacherCanCreate: boolean("teacher_can_create").notNull().default(true),
  teacherCanUseAi: boolean("teacher_can_use_ai").notNull().default(true),
  teacherCanPublish: boolean("teacher_can_publish").notNull().default(false),
  teacherCanHostLive: boolean("teacher_can_host_live").notNull().default(true),
  enabledCategories: jsonb("enabled_categories").$type<string[]>().notNull().default(["tajweed", "hifz", "morajaa", "letters", "knowledge", "classroom"]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ═══════════════════════════════════════════════════════════════════════════════
// Ahl Al-Quran (أهل القرآن) — Independent Adult Halaqa Management System
// Strictly separated from Otrojah (أترجة) youth school data.
// ═══════════════════════════════════════════════════════════════════════════════

export const aqUsers = pgTable("aq_users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("student"), // admin | teacher | student
  phone: text("phone"),
  notes: text("notes"),
  /** Explicit admin-granted permission letting a teacher create, edit, or delete Halaqas. */
  canManageHalaqas: boolean("can_manage_halaqas").notNull().default(false),
  status: text("status").notNull().default("active"), // active | inactive
  language: text("language").notNull().default("ar"), // ar | fr | en (Arabic-first default)
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aqSessions = pgTable("aq_sessions", {
  token: text("token").primaryKey(),
  userId: integer("user_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Independent adult Halaqa group (name/number, schedule, optional description, status). Never subject-categorized. */
export const aqHalaqas = pgTable("aq_halaqas", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  schedule: text("schedule").notNull().default(""),
  description: text("description"),
  deliveryMode: text("delivery_mode").notNull().default("onsite"),
  meetingUrl: text("meeting_url"),
  whiteboardUrl: text("whiteboard_url"),
  status: text("status").notNull().default("active"), // active | archived
  createdBy: integer("created_by").references(() => aqUsers.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Many-to-many link allowing one or more teachers per Halaqa and multiple Halaqas per teacher. */
export const aqHalaqaTeachers = pgTable("aq_halaqa_teachers", {
  id: serial("id").primaryKey(),
  halaqaId: integer("halaqa_id").notNull().references(() => aqHalaqas.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("aq_halaqa_teacher_unique").on(table.halaqaId, table.teacherId)]);

/** Enrollment records allowing multi-Halaqa membership, transfers, removals, and permanent audit history. */
export const aqEnrollments = pgTable("aq_enrollments", {
  id: serial("id").primaryKey(),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  halaqaName: text("halaqa_name").notNull(),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("active"), // active | transferred | removed
  transferredToHalaqaId: integer("transferred_to_halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  transferredToName: text("transferred_to_name"),
  note: text("note"),
  enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

/** Attendance history preserved across student transfers and Halaqa archiving/deletion. */
export const aqAttendance = pgTable("aq_attendance", {
  id: serial("id").primaryKey(),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  halaqaName: text("halaqa_name").notNull(),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  recordedBy: integer("recorded_by").references(() => aqUsers.id, { onDelete: "set null" }),
  date: text("date").notNull(),
  status: text("status").notNull().default("present"), // present | late | excused | absent
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  // V5: one attendance row per (halaqa, student, date). NOT partial: Postgres can
  // only infer ON CONFLICT targets from a non-partial unique index. Legacy rows
  // with a NULL halaqa_id stay valid because NULLs are distinct in unique indexes.
  uniqueIndex("aq_attendance_halaqa_student_date_unique").on(table.halaqaId, table.studentId, table.date),
]);

/**
 * V5-6.38 — Justification d'absence à Ahl Al-Quran.
 *
 * Miroir de `attendanceJustifications` (lot 6.16), avec trois différences
 * assumées par la seconde école :
 *  - la demande porte sur une **ligne de registre** (`attendanceId`), pas sur une
 *    date : une même date peut exister dans deux halaqas ;
 *  - le demandeur est un adulte inscrit (`aq_users`), pas un parent : il justifie
 *    sa propre absence, l'école peut aussi déposer pour lui ;
 *  - `halaqaId` est dénormalisé pour que l'historique reste lisible même si la
 *    halaqa est archivée puis supprimée.
 *
 * Une demande ne change RIEN au registre : `accepted` fait passer la ligne à
 * `excused`, `rejected` la laisse `absent`. Voir `lib/aq-absence-justification`.
 */
export const aqAttendanceJustifications = pgTable("aq_attendance_justifications", {
  id: serial("id").primaryKey(),
  attendanceId: integer("attendance_id").notNull().references(() => aqAttendance.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"), // pending | accepted | rejected
  fileName: text("file_name"),
  fileType: text("file_type"),
  fileSize: integer("file_size"),
  fileSha256: text("file_sha256"),
  /** Contenu base64 — même convention que `attendanceJustifications`. */
  fileData: text("file_data"),
  submittedBy: integer("submitted_by").references(() => aqUsers.id, { onDelete: "set null" }),
  decidedBy: integer("decided_by").references(() => aqUsers.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("aq_attendance_justifications_pending_unique").on(table.attendanceId).where(sql`status = 'pending'`),
  index("aq_attendance_justifications_student_idx").on(table.studentId, table.createdAt),
  index("aq_attendance_justifications_status_idx").on(table.status, table.createdAt),
]);

/** Quran Recitation (tilawah), Hifz, and Morajaa progress logs preserved permanently. */
export const aqProgress = pgTable("aq_progress", {
  id: serial("id").primaryKey(),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  halaqaName: text("halaqa_name").notNull(),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").references(() => aqUsers.id, { onDelete: "set null" }),
  type: text("type").notNull().default("hifz"), // recitation | hifz | morajaa
  surah: text("surah").notNull(),
  fromAyah: integer("from_ayah").notNull().default(1),
  toAyah: integer("to_ayah").notNull().default(1),
  pages: integer("pages").notNull().default(0),
  rating: text("rating").notNull().default("good"), // excellent | good | needs_review
  notes: text("notes"),
  date: text("date").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Teacher evaluations and qualitative feedback preserved permanently. */
export const aqEvaluations = pgTable("aq_evaluations", {
  id: serial("id").primaryKey(),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  halaqaName: text("halaqa_name").notNull(),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").references(() => aqUsers.id, { onDelete: "set null" }),
  passage: text("passage").notNull(),
  score: integer("score").notNull().default(85),
  rating: text("rating").notNull().default("good"), // excellent | good | needs_support
  feedback: text("feedback").notNull(),
  date: text("date").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Lot 4.1 — Questionnaires de Tajwid (Ahl Al-Quran d'abord, Otrojah ensuite).
 *
 * Quatre ajouts, additifs : la banque d'items, les questionnaires, le lien
 * questionnaire ↔ items, les affectations imposées par l'enseignant et les
 * passations. Rien n'est ajouté aux tables existantes (évaluations, devoirs,
 * progression, Studio).
 */
export const tajweedQuizItems = pgTable("tajweed_quiz_items", {
  id: serial("id").primaryKey(),
  school: text("school").notNull().default("ahl-alquran"),
  segment: text("segment").notNull().default("adult"),
  format: text("format").notNull().default("identify_variant"),
  topicSlug: text("topic_slug").notNull().default("tajweed"),
  rule: text("rule").notNull(),
  variant: text("variant"),
  difficulty: integer("difficulty").notNull().default(1),
  prompt: jsonb("prompt").$type<{ fr: string; en: string; ar: string }>().notNull().default({ fr: "", en: "", ar: "" }),
  options: jsonb("options").$type<{ fr: string; en: string; ar: string }[]>().notNull().default([]),
  /**
   * V5-6.18 — paires de l'association : extrait à gauche, règle à droite, et
   * l'index de la bonne colonne de droite. `null` pour tous les autres formats.
   */
  pairs: jsonb("pairs").$type<{ left: { fr: string; en: string; ar: string }; right: { fr: string; en: string; ar: string } | null; correct: number }[] | null>(),
  correctIndex: integer("correct_index"),
  answerText: jsonb("answer_text").$type<{ fr: string; en: string; ar: string } | null>(),
  explanation: jsonb("explanation").$type<{ fr: string; en: string; ar: string }>().notNull().default({ fr: "", en: "", ar: "" }),
  surah: integer("surah"),
  ayah: integer("ayah"),
  globalAyah: integer("global_ayah"),
  quranicWord: text("quranic_word"),
  letter: text("letter"),
  mora: integer("mora"),
  evidence: text("evidence").notNull().default("expected_only"),
  source: text("source").notNull().default("generated"),
  status: text("status").notNull().default("draft"),
  proposedBy: integer("proposed_by").references(() => aqUsers.id, { onDelete: "set null" }),
  approvedBy: integer("approved_by").references(() => aqUsers.id, { onDelete: "set null" }),
  publishedBy: integer("published_by").references(() => aqUsers.id, { onDelete: "set null" }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  signature: text("signature").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("tajweed_quiz_item_signature_unique").on(table.school, table.signature),
  index("tajweed_quiz_item_status_idx").on(table.school, table.status),
  index("tajweed_quiz_item_rule_idx").on(table.school, table.rule, table.variant),
]);

export const tajweedQuizzes = pgTable("tajweed_quizzes", {
  id: serial("id").primaryKey(),
  school: text("school").notNull().default("ahl-alquran"),
  title: text("title").notNull(),
  segment: text("segment").notNull().default("adult"),
  ruleFilter: jsonb("rule_filter").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("draft"),
  /** V5-6.18 : durée d'examen en secondes. `null` = questionnaire libre, sans chronomètre. */
  timeLimitSeconds: integer("time_limit_seconds"),
  createdBy: integer("created_by").references(() => aqUsers.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tajweedQuizLinks = pgTable("tajweed_quiz_items_link", {
  id: serial("id").primaryKey(),
  quizId: integer("quiz_id").notNull().references(() => tajweedQuizzes.id, { onDelete: "cascade" }),
  itemId: integer("item_id").notNull().references(() => tajweedQuizItems.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(0),
}, (table) => [
  uniqueIndex("tajweed_quiz_link_unique").on(table.quizId, table.itemId),
  index("tajweed_quiz_link_order_idx").on(table.quizId, table.position),
]);

export const tajweedQuizAssignments = pgTable("tajweed_quiz_assignments", {
  id: serial("id").primaryKey(),
  school: text("school").notNull().default("ahl-alquran"),
  quizId: integer("quiz_id").notNull().references(() => tajweedQuizzes.id, { onDelete: "cascade" }),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  halaqaName: text("halaqa_name"),
  studentId: integer("student_id").references(() => aqUsers.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").references(() => aqUsers.id, { onDelete: "set null" }),
  dueDate: text("due_date"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("tajweed_quiz_assignment_halaqa_idx").on(table.school, table.halaqaId),
  index("tajweed_quiz_assignment_student_idx").on(table.studentId),
]);

/**
 * V5-6.18 — Session d'examen chronométré.
 *
 * Une ligne par (questionnaire, élève). Le départ est enregistré CÔTÉ SERVEUR :
 * recharger la page ne remet pas le chronomètre à zéro, ce qui est la seule
 * façon d'avoir un examen chronométré qui ne s'auto-annule pas.
 */
export const aqQuizSessions = pgTable("aq_quiz_sessions", {
  id: serial("id").primaryKey(),
  quizId: integer("quiz_id").notNull().references(() => tajweedQuizzes.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  deadlineAt: timestamp("deadline_at", { withTimezone: true }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
});

export const aqQuizAttempts = pgTable("aq_quiz_attempts", {
  id: serial("id").primaryKey(),
  quizId: integer("quiz_id").notNull().references(() => tajweedQuizzes.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  /** V5-6.33 : une association enregistre sa correspondance paire par paire. */
  answers: jsonb("answers")
    .$type<{ itemId: number; choice: number | null; text?: string; pairs?: (number | null)[] }[]>()
    .notNull()
    .default([]),
  answersCount: integer("answers_count").notNull().default(0),
  score: integer("score").notNull().default(0),
  maxScore: integer("max_score").notNull().default(0),
  openPending: integer("open_pending").notNull().default(0),
  status: text("status").notNull().default("submitted"),
  /** V5-6.18 : temps réellement passé, et dépassement éventuel du délai. */
  durationSeconds: integer("duration_seconds"),
  timedOut: boolean("timed_out").notNull().default(false),
  reviewedBy: integer("reviewed_by").references(() => aqUsers.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  teacherNote: text("teacher_note"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("aq_quiz_attempt_student_idx").on(table.studentId, table.submittedAt),
  index("aq_quiz_attempt_quiz_idx").on(table.quizId),
  index("aq_quiz_attempt_halaqa_idx").on(table.halaqaId, table.submittedAt),
]);

/**
 * V5-6.20 — Plan hebdomadaire Hifz / Muraja'a.
 *
 * Deux tables : la semaine d'un élève, puis ses séances. Une semaine est un
 * calendrier, pas un objectif chiffré : la nouvelle mémorisation tombe sur les
 * jours d'école, la révision espacée sur les mêmes jours, et le vendredi reste
 * un jour sans séance — écrit noir sur blanc pour ne pas ressembler à un oubli.
 * L'index unique `(student_id, week_start)` interdit deux semaines parallèles.
 */
export const hifzWeekPlans = pgTable("hifz_week_plans", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  weekStart: date("week_start", { mode: "string" }).notNull(),
  status: text("status").notNull().default("draft"),
  newAyahTarget: integer("new_ayah_target").notNull().default(0),
  revisionAyahTarget: integer("revision_ayah_target").notNull().default(0),
  focus: text("focus"),
  note: text("note"),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  publishedBy: integer("published_by").references(() => users.id, { onDelete: "set null" }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const hifzWeekSessions = pgTable("hifz_week_sessions", {
  id: serial("id").primaryKey(),
  planId: integer("plan_id").notNull().references(() => hifzWeekPlans.id, { onDelete: "cascade" }),
  dayIndex: integer("day_index").notNull(),
  kind: text("kind").notNull(),
  surahNumber: integer("surah_number"),
  fromAyah: integer("from_ayah"),
  toAyah: integer("to_ayah"),
  targetAyahs: integer("target_ayahs").notNull().default(0),
  label: text("label"),
  status: text("status").notNull().default("scheduled"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  note: text("note"),
});

/** Student learning tasks & assignments preserved permanently. */
export const aqTasks = pgTable("aq_tasks", {
  id: serial("id").primaryKey(),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  halaqaName: text("halaqa_name").notNull(),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").references(() => aqUsers.id, { onDelete: "set null" }),
  type: text("type").notNull().default("hifz"), // recitation | hifz | morajaa
  title: text("title").notNull(),
  passage: text("passage").notNull(),
  instructions: text("instructions"),
  dueDate: text("due_date"),
  status: text("status").notNull().default("pending"), // pending | completed
  studentNote: text("student_note"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ═══════════════════════════════════════════════════════════════════════════════
// Quran Studio (استوديو القرآن) & Recitation Mode (وضع التسميع)
// Separate isolated tables per school (Otrojah vs Ahl Al-Quran).
// ═══════════════════════════════════════════════════════════════════════════════

/** Verified Mushaf Surah cache (Tanzil quran-simple + en.sahih) for full 114-Surah reading. */
export const quranSurahCache = pgTable("quran_surah_cache", {
  surahNumber: integer("surah_number").primaryKey(),
  name: text("name").notNull(),
  arabicName: text("arabic_name").notNull(),
  meaning: text("meaning").notNull(),
  revelation: text("revelation").notNull().default("Meccan"),
  page: integer("page").notNull().default(1),
  firstGlobalAyah: integer("first_global_ayah").notNull(),
  verses: jsonb("verses").$type<[string, string][]>().notNull(),
  cachedAt: timestamp("cached_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Structural mirror of the V5-6 assessment payload (type-only, no runtime import). */
export type RecitationAssessmentPayload = {
  version: string;
  engine: string;
  segment: "child" | "adult";
  school: "otrojah" | "ahl-alquran";
  findings: {
    kind: string;
    ayahNumber: number;
    wordIndex: number;
    expected: string;
    received: string | null;
    evidence: string;
    confidence: number;
    verdict: "confirmed" | "review";
    rule?: string;
    ruleVariant?: string;
    startMs: number | null;
    endMs: number | null;
    detail: { en: string; fr: string; ar: string };
  }[];
  tajweedTargets: unknown[];
  metrics: Record<string, number>;
  practice: unknown[];
  limits: { en: string[]; fr: string[]; ar: string[] };
};

export type StudioAnalysisPayload = {
  engine: "tajweedformer" | "browser-speech" | "manual-transcript";
  engineLabel: string;
  modelVersion?: string | null;
  accuracy: number;
  confidenceAvg: number; // 0..1
  continuityScore: number; // 0..100
  correctWords: number;
  totalWords: number;
  wordChecks: {
    index: number;
    ayahNumber: number;
    expected: string;
    received?: string;
    status: "ok" | "review" | "error"; // Green | Amber | Red
    confidence: number;
    startMs?: number;
    endMs?: number;
    issueType?: "missing" | "repeated" | "incorrect" | "extra" | "pronunciation";
  }[];
  tajweedIndicators: {
    rule: "madd" | "ghunnah" | "shaddah" | "qalqalah" | "continuity";
    status: "ok" | "review" | "error";
    confidence: number;
    detail: string;
    detailAr: string;
    detailFr: string;
  }[];
  suggestions: string[];
  suggestionsAr: string[];
  suggestionsFr: string[];
  disclaimer: string;
};

export type TeacherOverridePayload = {
  dismissedIndices: number[];
  confirmedIndices: number[];
  teacherAudio?: string | null;
};

/** Otrojah Studio Settings (Admin-controlled). */
export const otStudioSettings = pgTable("ot_studio_settings", {
  id: integer("id").primaryKey().default(1),
  enabled: boolean("enabled").notNull().default(true),
  recordingAllowed: boolean("recording_allowed").notNull().default(true),
  consentRequired: boolean("consent_required").notNull().default(true),
  retentionDays: integer("retention_days").notNull().default(90),
  approvedReciters: jsonb("approved_reciters").$type<string[]>().notNull().default(["ar.husary", "ar.minshawi", "ar.mahermuaiqly", "ar.abdulbasitmurattal"]),
  quranLabKey: text("quran_lab_key"),
  privacyNotice: text("privacy_notice").notNull().default("Recordings are private to the student, parent, and assigned teacher. Parent/guardian consent is required before saving."),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Otrojah Recitation Takes (Reading, Memorization, Revision). */
export const otStudioTakes = pgTable("ot_studio_takes", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  assignmentId: integer("assignment_id").references(() => assignments.id, { onDelete: "set null" }),
  mode: text("mode").notNull().default("reading"), // reading | memorization | revision
  surahNumber: integer("surah_number").notNull(),
  surahName: text("surah_name").notNull(),
  fromAyah: integer("from_ayah").notNull().default(1),
  toAyah: integer("to_ayah").notNull().default(1),
  reciterId: text("reciter_id").notNull().default("ar.husary"),
  audioData: text("audio_data"),
  durationSec: integer("duration_sec").notNull().default(0),
  transcript: text("transcript").notNull().default(""),
  engineUsed: text("engine_used").notNull().default("browser-speech"),
  consentGiven: boolean("consent_given").notNull().default(true),
  analysis: jsonb("analysis").$type<StudioAnalysisPayload>(),
  status: text("status").notNull().default("saved"), // saved | submitted | reviewed | needs_revision
  teacherComment: text("teacher_comment"),
  teacherAudio: text("teacher_audio"),
  teacherReviewedBy: integer("teacher_reviewed_by").references(() => users.id, { onDelete: "set null" }),
  teacherOverrides: jsonb("teacher_overrides").$type<TeacherOverridePayload>().notNull().default({ dismissedIndices: [], confirmedIndices: [] }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Otrojah Operational Studio Errors for Admin diagnostics. */
export const otStudioErrors = pgTable("ot_studio_errors", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  source: text("source").notNull(),
  code: text("code").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Ahl Al-Quran Studio Settings (Admin-controlled, isolated from Otrojah). */
export const aqStudioSettings = pgTable("aq_studio_settings", {
  id: integer("id").primaryKey().default(1),
  enabled: boolean("enabled").notNull().default(true),
  recordingAllowed: boolean("recording_allowed").notNull().default(true),
  consentRequired: boolean("consent_required").notNull().default(true),
  retentionDays: integer("retention_days").notNull().default(180),
  approvedReciters: jsonb("approved_reciters").$type<string[]>().notNull().default(["ar.husary", "ar.minshawi", "ar.mahermuaiqly", "ar.abdulbasitmurattal"]),
  quranLabKey: text("quran_lab_key"),
  privacyNotice: text("privacy_notice").notNull().default("التسجيلات خاصة بالطالب ومعلم الحلقة وإدارة أهل القرآن، وتُحفظ وفق سياسة الاحتفاظ المعتمدة."),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Ahl Al-Quran Adult Recitation Takes (isolated from Otrojah). */
export const aqStudioTakes = pgTable("aq_studio_takes", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "cascade" }),
  halaqaId: integer("halaqa_id").references(() => aqHalaqas.id, { onDelete: "set null" }),
  halaqaName: text("halaqa_name"),
  taskId: integer("task_id").references(() => aqTasks.id, { onDelete: "set null" }),
  mode: text("mode").notNull().default("reading"), // reading | memorization | revision
  surahNumber: integer("surah_number").notNull(),
  surahName: text("surah_name").notNull(),
  fromAyah: integer("from_ayah").notNull().default(1),
  toAyah: integer("to_ayah").notNull().default(1),
  reciterId: text("reciter_id").notNull().default("ar.husary"),
  audioData: text("audio_data"),
  durationSec: integer("duration_sec").notNull().default(0),
  transcript: text("transcript").notNull().default(""),
  engineUsed: text("engine_used").notNull().default("browser-speech"),
  consentGiven: boolean("consent_given").notNull().default(true),
  analysis: jsonb("analysis").$type<StudioAnalysisPayload>(),
  status: text("status").notNull().default("saved"), // saved | submitted | reviewed | needs_revision
  teacherComment: text("teacher_comment"),
  teacherAudio: text("teacher_audio"),
  teacherReviewedBy: integer("teacher_reviewed_by").references(() => aqUsers.id, { onDelete: "set null" }),
  teacherOverrides: jsonb("teacher_overrides").$type<TeacherOverridePayload>().notNull().default({ dismissedIndices: [], confirmedIndices: [] }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * V5-6 — Persisted recitation assessments.
 *
 * One row per take (`school` + `takeId`): the full engine payload plus the metrics
 * needed for benchmarking. `studentUserId` is the AUTHENTICATED id of the reciter
 * (users.id for Otrojah, aqUsers.id for Ahl Al-Quran), matching the identity rules
 * of the rest of the studio.
 */
export const studioAssessments = pgTable("studio_assessments", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(), // otrojah | ahl-alquran
  takeId: integer("take_id").notNull(),
  studentUserId: integer("student_user_id").notNull(),
  engine: text("engine").notNull(),
  engineVersion: text("engine_version").notNull(),
  segment: text("segment").notNull().default("child"), // child | adult
  /** Which flags produced this result, for reproducibility. */
  flags: jsonb("flags").$type<Record<string, unknown>>().notNull().default({}),
  metrics: jsonb("metrics").$type<Record<string, number>>().notNull().default({}),
  payload: jsonb("payload").$type<RecitationAssessmentPayload>().notNull(),
  status: text("status").notNull().default("pending"), // pending | reviewed
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("studio_assessment_take_unique").on(table.school, table.takeId),
  index("studio_assessment_student_idx").on(table.school, table.studentUserId),
]);

/** One row per finding, so a teacher can confirm or dismiss each of them. */
export const studioAssessmentFindings = pgTable("studio_assessment_findings", {
  id: serial("id").primaryKey(),
  assessmentId: integer("assessment_id").notNull().references(() => studioAssessments.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  rule: text("rule"),
  ruleVariant: text("rule_variant"),
  ayahNumber: integer("ayah_number").notNull().default(1),
  wordIndex: integer("word_index").notNull().default(0),
  expected: text("expected").notNull().default(""),
  received: text("received"),
  evidence: text("evidence").notNull(), // transcript | phonetic | acoustic | expected_only
  confidence: integer("confidence").notNull().default(0), // 0..100
  verdict: text("verdict").notNull(), // confirmed | review
  startMs: integer("start_ms"),
  endMs: integer("end_ms"),
  decision: text("decision").notNull().default("pending"), // pending | confirmed | dismissed
  decidedBy: integer("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("studio_finding_assessment_idx").on(table.assessmentId),
  index("studio_finding_decision_idx").on(table.decision),
]);

/** Ahl Al-Quran Operational Studio Errors for Admin diagnostics. */
export const aqStudioErrors = pgTable("aq_studio_errors", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => aqUsers.id, { onDelete: "set null" }),
  source: text("source").notNull(),
  code: text("code").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// V5-A3: separate accounting ledgers. All monetary amounts are integer minor units.
export const aqTuitionPayments = pgTable("aq_tuition_payments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => aqUsers.id, { onDelete: "restrict" }),
  amount: integer("amount").notNull(),
  dueDate: text("due_date").notNull(),
  status: text("status").notNull().default("pending"),
  paidAt: text("paid_at"),
  method: text("method"),
  receiptNo: text("receipt_no").notNull().unique(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** V5-6.39 — Annulation : une écriture annulée ne compte dans aucun total, */
  /** elle n'est jamais supprimée. Les quatre colonnes vont ensemble (voir 0018). */
  cancelledAt: date("cancelled_at"),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  statusBeforeCancel: text("status_before_cancel"),
});

export const teacherPayroll = pgTable("teacher_payroll", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(), // otrojah | ahl-alquran
  otrojahStaffId: integer("otrojah_staff_id").references(() => staff.id, { onDelete: "restrict" }),
  aqTeacherId: integer("aq_teacher_id").references(() => aqUsers.id, { onDelete: "restrict" }),
  period: text("period").notNull(), // YYYY-MM
  amount: integer("amount").notNull(),
  status: text("status").notNull().default("due"), // due | paid
  paidAt: text("paid_at"),
  method: text("method"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** V5-6.39 — Annulation : une écriture annulée ne compte dans aucun total, */
  /** elle n'est jamais supprimée. Les quatre colonnes vont ensemble (voir 0018). */
  cancelledAt: date("cancelled_at"),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  statusBeforeCancel: text("status_before_cancel"),
});

// V5-A10: Ahl Al-Quran school expenses; school-specific ledger.
export const aqSchoolExpenses = pgTable("aq_school_expenses", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  vendor: text("vendor").notNull(),
  amount: integer("amount").notNull(),
  date: text("date").notNull(),
  notes: text("notes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** V5-6.34 — `due` : facture reçue, pas encore payée. `paid` : argent sorti. */
  status: text("status").notNull().default("paid"),
  settledAt: text("settled_at"),
  /** V5-6.39 — Annulation : une écriture annulée ne compte dans aucun total, */
  /** elle n'est jamais supprimée. Les quatre colonnes vont ensemble (voir 0018). */
  cancelledAt: date("cancelled_at"),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  statusBeforeCancel: text("status_before_cancel"),
});

// V5-A17: Shared live whiteboard per Ahl Al-Quran halaqa.
export const aqWhiteboards = pgTable("aq_whiteboards", {
  halaqaId: integer("halaqa_id").primaryKey().references(() => aqHalaqas.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull().default(0),
  strokes: jsonb("strokes").notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// V5-A22: reminders are school-scoped, deduplicated by payroll record.
export const payrollReminders = pgTable("payroll_reminders", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(),
  payrollId: integer("payroll_id").notNull().references(() => teacherPayroll.id, { onDelete: "cascade" }).unique(),
  active: boolean("active").notNull().default(true),
  firstNotifiedAt: timestamp("first_notified_at", { withTimezone: true }).notNull().defaultNow(),
  lastNotifiedAt: timestamp("last_notified_at", { withTimezone: true }).notNull().defaultNow(),
  count: integer("count").notNull().default(1),
});

// V5-A20: Whiteboards are isolated by school and class.
export const otrojahWhiteboards = pgTable("otrojah_whiteboards", {
  classId: integer("class_id").primaryKey().references(() => classes.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull().default(0),
  strokes: jsonb("strokes").notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Additional income recorded from the finance dashboard, scoped to one school.
/**
 * V5-6.37 — Les justificatifs d'une écriture financière (facture, reçu, capture).
 *
 * Les octets vivent en base : une école sauvegarde sa base, pas un dossier. La
 * lecture est réservée à l'administration, la taille est bornée par la table.
 */
const bytea = customType<{ data: Buffer; notNull: false; default: false }>({
  dataType() {
    return "bytea";
  },
});

export const schoolFinanceDocuments = pgTable("school_finance_documents", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(),
  kind: text("kind").notNull(), // tuition | payroll | expense | income
  entryId: integer("entry_id").notNull(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  content: bytea("content").notNull(),
  uploadedBy: integer("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("school_finance_documents_entry_idx").on(table.school, table.kind, table.entryId)]);

export const schoolOtherIncome = pgTable("school_other_income", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(),
  category: text("category").notNull(),
  source: text("source").notNull(),
  amount: integer("amount").notNull(),
  date: text("date").notNull(),
  method: text("method"),
  reference: text("reference"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** V5-6.34 — `pending` : promesse de don, non encaissée. `received` : argent arrivé. */
  status: text("status").notNull().default("received"),
  settledAt: text("settled_at"),
  /** V5-6.39 — Annulation : une écriture annulée ne compte dans aucun total, */
  /** elle n'est jamais supprimée. Les quatre colonnes vont ensemble (voir 0018). */
  cancelledAt: date("cancelled_at"),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  statusBeforeCancel: text("status_before_cancel"),
});

/**
 * Teacher attendance: separate from student attendance; school-scoped, server-timed, approved by management.
 *
 * V5 hardening (migration 0001_v5_school_management):
 * - `teacherId` stores the AUTHENTICATED user id (users.id for Otrojah, aqUsers.id for
 *   Ahl Al-Quran), matching the existing API behaviour. `declaredBy` records who submitted
 *   the declaration (differs from teacherId only for admin-on-behalf entries).
 * - `idempotencyKey` makes client retries safe: the same key + teacher + school returns the
 *   existing row instead of creating a duplicate (unique index, see migration).
 * - Exact duplicates (same teacher/group/date/duration) are rejected by the API with 409
 *   unless the client explicitly sends `allowDuplicate: true` for a genuinely identical
 *   second session. No hard unique index is placed on that tuple on purpose.
 * - `cancelled*` implements manager cancellation with a mandatory reason (status=cancelled).
 * - `correction*` implements the post-approval correction flow: a teacher requests a
 *   correction on their own approved hours; management then edits (audited) or rejects.
 *   Direct edits of approved hours are blocked when payroll for that month is already paid.
 */
export const teacherAttendance = pgTable("teacher_attendance", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(),
  teacherId: integer("teacher_id").notNull(),
  groupId: integer("group_id").notNull(),
  workDate: text("work_date"),
  durationMinutes: integer("duration_minutes"),
  checkIn: timestamp("check_in", { withTimezone: true }).notNull().defaultNow(),
  checkOut: timestamp("check_out", { withTimezone: true }),
  status: text("status").notNull().default("pending"),
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  // V5: idempotency + authorship
  idempotencyKey: text("idempotency_key"),
  declaredBy: integer("declared_by"),
  // V5: manager cancellation (status becomes 'cancelled')
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelledBy: integer("cancelled_by"),
  cancelReason: text("cancel_reason"),
  // V5: post-approval correction request
  correctionPending: boolean("correction_pending").notNull().default(false),
  correctionRequestedBy: integer("correction_requested_by"),
  correctionRequestedAt: timestamp("correction_requested_at", { withTimezone: true }),
  correctionReason: text("correction_reason"),
}, (table) => [
  uniqueIndex("teacher_attendance_idempotency_unique").on(table.school, table.teacherId, table.idempotencyKey).where(sql`${table.idempotencyKey} is not null`),
  index("teacher_attendance_lookup_idx").on(table.school, table.teacherId, table.workDate),
]);

/**
 * V5: Temporary teacher replacements (remplacements temporaires).
 *
 * A replacement grants the substitute teacher access to ONE group (Otrojah class or
 * Ahl Al-Quran Halaqa) for a bounded period [startsAt, endsAt). It NEVER modifies the
 * permanent assignment (classes.teacherId / aqHalaqaTeachers). Expiry is computed
 * server-side on every request (status='active' AND now() within the window); the
 * 'expired' status is only materialised by the cron endpoint for reporting.
 *
 * Id semantics (consistent with teacher_attendance.teacherId):
 * - school='otrojah'      -> holderUserId / substituteUserId / createdBy are users.id
 * - school='ahl-alquran'  -> holderUserId / substituteUserId / createdBy are aqUsers.id
 * - groupId is classes.id (Otrojah) or aqHalaqas.id (Ahl Al-Quran). No FK is declared
 *   because the target table depends on `school`; the API validates the group exists.
 *
 * `reason` is private: only school admins and the two involved teachers may read it.
 * It is never exposed to students or parents.
 */
export const teacherReplacements = pgTable("teacher_replacements", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(), // otrojah | ahl-alquran
  groupId: integer("group_id").notNull(),
  holderUserId: integer("holder_user_id").notNull(),
  substituteUserId: integer("substitute_user_id").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  reason: text("reason"),
  status: text("status").notNull().default("active"), // active | revoked | expired | cancelled
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedBy: integer("revoked_by"),
  revokedReason: text("revoked_reason"),
  // V5-2: documented, audited exception to the overlap guard (team teaching,
  // shared Halaqa). Never written without a reason: see the CHECK constraint
  // teacher_replacement_overlap_override_reason.
  overlapOverride: boolean("overlap_override").notNull().default(false),
  overlapOverrideReason: text("overlap_override_reason"),
  overlapOverrideBy: integer("overlap_override_by"),
  overlapOverrideAt: timestamp("overlap_override_at", { withTimezone: true }),
}, (table) => [
  // V5-2: overlap safety is window-based (src/lib/replacement-conflicts.ts),
  // so a second NON-overlapping window for the same substitute is allowed.
  index("teacher_replacement_active_window_idx")
    .on(table.school, table.groupId, table.substituteUserId, table.startsAt, table.endsAt)
    .where(sql`${table.status} = 'active'`),
  index("teacher_replacement_lookup_idx").on(table.school, table.substituteUserId, table.startsAt, table.endsAt),
  index("teacher_replacement_calendar_idx").on(table.school, table.startsAt, table.endsAt).where(sql`${table.status} = 'active'`),
  index("teacher_replacement_group_window_idx").on(table.school, table.groupId, table.startsAt, table.endsAt),
  index("teacher_replacement_holder_idx").on(table.school, table.holderUserId, table.status, table.startsAt),
]);

/**
 * V5: Append-only audit history for school-management actions.
 * Rows are never updated or deleted by the application. `before`/`after` hold the
 * relevant field snapshots (JSONB) so corrections of approved hours remain traceable.
 * `metadata` holds non-sensitive request context (e.g. action variant); never store
 * passwords, tokens, or private audio here.
 */
export const schoolAuditLog = pgTable("school_audit_log", {
  id: serial("id").primaryKey(),
  school: text("school").notNull(), // otrojah | ahl-alquran
  actorUserId: integer("actor_user_id"),
  actorRole: text("actor_role"),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: integer("entity_id"),
  groupId: integer("group_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  reason: text("reason"),
  metadata: jsonb("metadata").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("school_audit_entity_idx").on(table.school, table.entityType, table.entityId),
  index("school_audit_actor_idx").on(table.school, table.actorUserId, table.createdAt),
  index("school_audit_time_idx").on(table.school, table.createdAt),
]);
