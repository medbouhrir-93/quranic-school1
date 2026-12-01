/**
 * V5-2 — Replacement overlap guard.
 *
 * A substitute teacher cannot physically cover two groups at the same instant,
 * and a group cannot be covered twice at the same instant. Both cases used to be
 * caught only by a unique index on (school, group, substitute) which was both
 * too strict (it forbade a second, non-overlapping window) and incomplete (it
 * said nothing about the substitute being busy elsewhere).
 *
 * This module compares real time windows, half-open [startsAt, endsAt), and is
 * the single source of truth used by:
 *   - POST /api/replacements (action "create", "extend", "check")
 *   - the calendar preview in the admin panel
 *
 * Concurrency: callers MUST run findReplacementConflicts() inside the same
 * transaction that writes the row, after lockReplacementWindow(tx, school).
 * The advisory lock serialises "check then insert" so two concurrent requests
 * can never both pass the check.
 */
import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { teacherReplacements } from "@/db/schema";
import type { School } from "./school-access";

export type ReplacementConflictKind =
  /** The substitute already covers another group during the same window. */
  | "substitute_busy"
  /** This group already has another replacement covering part of the window. */
  | "group_already_covered"
  /** The holder is themselves covering another group during the window. */
  | "holder_busy";

export type ReplacementConflict = {
  kind: ReplacementConflictKind;
  replacementId: number;
  groupId: number;
  holderUserId: number;
  substituteUserId: number;
  startsAt: string;
  endsAt: string;
};

/**
 * Conflicts that can never be overridden: the data would be self-contradictory
 * (two coverage owners for one group) rather than merely unusual.
 */
const BLOCKING: ReadonlySet<ReplacementConflictKind> = new Set([
  "group_already_covered",
  "holder_busy",
]);

export function isBlockingConflict(kind: ReplacementConflictKind): boolean {
  return BLOCKING.has(kind);
}

/**
 * Half-open window intersection: [aStart, aEnd) ∩ [bStart, bEnd) ≠ ∅.
 * Touching windows (one ends exactly when the next starts) do NOT conflict,
 * which is what makes back-to-back shifts possible.
 */
export function windowsOverlap(aStart: Date | string | number, aEnd: Date | string | number, bStart: Date | string | number, bEnd: Date | string | number): boolean {
  const as = new Date(aStart).getTime();
  const ae = new Date(aEnd).getTime();
  const bs = new Date(bStart).getTime();
  const be = new Date(bEnd).getTime();
  if ([as, ae, bs, be].some((value) => Number.isNaN(value))) return false;
  if (ae <= as || be <= bs) return false;
  return as < be && bs < ae;
}

/** Minimal select surface shared by db and a Drizzle transaction. */
type SelectExecutor = {
  select: typeof db.select;
};

export type ConflictQuery = {
  school: School;
  groupId: number;
  holderUserId: number;
  substituteUserId: number;
  startsAt: Date;
  endsAt: Date;
  /** Ignore this replacement (used when extending an existing one). */
  excludeId?: number | null;
};

/**
 * Classify one candidate window against a single existing row. Pure, so the
 * rules are unit-testable without a database.
 */
export function classifyConflict(
  candidate: { groupId: number; holderUserId: number; substituteUserId: number; startsAt: Date; endsAt: Date },
  existing: { id: number; groupId: number; holderUserId: number; substituteUserId: number; startsAt: Date | string; endsAt: Date | string },
): ReplacementConflict | null {
  if (!windowsOverlap(candidate.startsAt, candidate.endsAt, existing.startsAt, existing.endsAt)) return null;

  let kind: ReplacementConflictKind | null = null;
  if (existing.groupId === candidate.groupId) kind = "group_already_covered";
  else if (existing.substituteUserId === candidate.substituteUserId) kind = "substitute_busy";
  else if (existing.substituteUserId === candidate.holderUserId) kind = "holder_busy";
  if (!kind) return null;

  return {
    kind,
    replacementId: existing.id,
    groupId: existing.groupId,
    holderUserId: existing.holderUserId,
    substituteUserId: existing.substituteUserId,
    startsAt: new Date(existing.startsAt).toISOString(),
    endsAt: new Date(existing.endsAt).toISOString(),
  };
}

/**
 * Active replacements of the school that intersect [startsAt, endsAt).
 * Rows that are revoked, expired or cancelled never block anything.
 */
export async function findReplacementConflicts(
  query: ConflictQuery,
  executor: SelectExecutor = db,
): Promise<ReplacementConflict[]> {
  const conditions = [
    eq(teacherReplacements.school, query.school),
    eq(teacherReplacements.status, "active"),
    lt(teacherReplacements.startsAt, query.endsAt),
    gt(teacherReplacements.endsAt, query.startsAt),
  ];
  if (query.excludeId) conditions.push(ne(teacherReplacements.id, query.excludeId));

  const rows = await executor
    .select({
      id: teacherReplacements.id,
      groupId: teacherReplacements.groupId,
      holderUserId: teacherReplacements.holderUserId,
      substituteUserId: teacherReplacements.substituteUserId,
      startsAt: teacherReplacements.startsAt,
      endsAt: teacherReplacements.endsAt,
    })
    .from(teacherReplacements)
    .where(and(...conditions));

  const conflicts: ReplacementConflict[] = [];
  for (const row of rows) {
    const conflict = classifyConflict(query, row);
    if (conflict) conflicts.push(conflict);
  }
  return conflicts.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** True when at least one conflict cannot be overridden by an administrator. */
export function hasBlockingConflict(conflicts: ReplacementConflict[]): boolean {
  return conflicts.some((conflict) => isBlockingConflict(conflict.kind));
}

/** Transaction handle accepted by lockReplacementWindow (Drizzle tx or db). */
type LockExecutor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };

/**
 * Serialise the check-then-write sequence for one school. Scoped per school
 * rather than per teacher so that the two ends of a conflict (substitute busy /
 * group covered) always take the same lock, which makes deadlocks impossible.
 * Released automatically at COMMIT/ROLLBACK.
 */
export async function lockReplacementWindow(executor: LockExecutor, school: School): Promise<void> {
  await executor.execute(sql`select pg_advisory_xact_lock(hashtext(${"v5-replacements:" + school}))`);
}

/** Human readable, translated message for one conflict. */
export function conflictLabel(kind: ReplacementConflictKind, lang: "en" | "fr" | "ar"): string {
  const labels = {
    substitute_busy: {
      en: "The substitute already covers another group during this period",
      fr: "Le remplaçant couvre déjà un autre groupe sur cette période",
      ar: "المعلم البديل يغطي مجموعة أخرى خلال هذه الفترة",
    },
    group_already_covered: {
      en: "This group is already covered by another replacement during this period",
      fr: "Ce groupe est déjà couvert par un autre remplacement sur cette période",
      ar: "هذه المجموعة مغطاة بإنابة أخرى خلال هذه الفترة",
    },
    holder_busy: {
      en: "The holder is themselves substituting another group during this period",
      fr: "Le titulaire remplace lui-même un autre groupe sur cette période",
      ar: "المعلم الأصلي ينوب عن مجموعة أخرى خلال هذه الفترة",
    },
  } as const;
  return labels[kind][lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en"];
}

export type { School };
export { db };
