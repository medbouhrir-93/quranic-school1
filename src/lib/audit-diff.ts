/**
 * V5-2 — Audit helpers for entity CRUD (students, class groups, staff, payments).
 *
 * Rules enforced here:
 *  - Only CHANGED fields are stored (a 60-column student row must not produce a
 *    60-key blob on every save), except on create/delete where the full record
 *    is meaningful.
 *  - Sensitive columns are never written to the audit log, even if a caller
 *    passes the whole row by mistake.
 *  - Audit failures never fail the business write: the request has already
 *    succeeded and must not be turned into a 500 by logging.
 */
import type { AuditEntry, School } from "./school-access";
import { writeAudit } from "./school-access";

/** Columns copied into `before`/`after` are limited to these sizes. */
const MAX_VALUE_LENGTH = 400;
const MAX_FIELDS = 40;

/** Never persisted: secrets, session material and large binary payloads. */
const SENSITIVE_KEYS = new Set([
  "password",
  "passwordhash",
  "password_hash",
  "token",
  "secret",
  "sessiontoken",
  "session_token",
  "audiodata",
  "audio_data",
  "audiourl",
  "audio_url",
  "teacherAudio",
  "teacher_audio",
]);

function isSensitive(key: string): boolean {
  return SENSITIVE_KEYS.has(key) || SENSITIVE_KEYS.has(key.toLowerCase());
}

function clamp(value: unknown): unknown {
  if (value == null) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    return value.length > MAX_VALUE_LENGTH ? `${value.slice(0, MAX_VALUE_LENGTH)}…` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return `[${value.length} item(s)]`;
  if (typeof value === "object") {
    const text = JSON.stringify(value);
    return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : value;
  }
  return String(value);
}

/** Shallow, sanitised copy of a row, capped at MAX_FIELDS keys. */
export function summarizeRow(row: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!row) return null;
  const output: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of Object.entries(row)) {
    if (isSensitive(key)) continue;
    output[key] = clamp(value);
    if (++count >= MAX_FIELDS) break;
  }
  return output;
}

export type FieldDiff = {
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  changed: string[];
};

/**
 * Field-by-field diff between two versions of the same row.
 * Returns null when nothing relevant changed (a no-op save must not pollute
 * the history). Values are compared after clamping so a truncated string does
 * not produce a phantom change.
 */
export function diffRows(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): FieldDiff | null {
  const beforeRow = summarizeRow(before) ?? {};
  const afterRow = summarizeRow(after) ?? {};
  const keys = new Set([...Object.keys(beforeRow), ...Object.keys(afterRow)]);
  const diffBefore: Record<string, unknown> = {};
  const diffAfter: Record<string, unknown> = {};
  const changed: string[] = [];
  for (const key of keys) {
    const left = beforeRow[key] ?? null;
    const right = afterRow[key] ?? null;
    const leftText = typeof left === "object" ? JSON.stringify(left) : String(left ?? "");
    const rightText = typeof right === "object" ? JSON.stringify(right) : String(right ?? "");
    if (leftText === rightText) continue;
    changed.push(key);
    if (key in beforeRow) diffBefore[key] = left;
    if (key in afterRow) diffAfter[key] = right;
  }
  if (!changed.length) return null;
  return { before: diffBefore, after: diffAfter, changed };
}

export type ResourceAuditInput = {
  school: School;
  actorUserId: number | null;
  actorRole: string | null;
  /** Full action name, e.g. "student.update" or "payment.settle". */
  action: string;
  entityType: string;
  entityId: number | null;
  groupId?: number | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
  metadata?: Record<string, unknown>;
};

/**
 * Write one audit entry for an entity change. Never throws: a logging failure
 * must not roll back (or 500) a write the user already completed.
 */
export async function recordEntityAudit(input: ResourceAuditInput): Promise<void> {
  const entry: AuditEntry = {
    school: input.school,
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    groupId: input.groupId ?? null,
    before: summarizeRow(input.before ?? null),
    after: summarizeRow(input.after ?? null),
    reason: input.reason ?? null,
    metadata: input.metadata ?? {},
  };
  try {
    await writeAudit(entry);
  } catch (error) {
    console.error(`Audit write failed (${input.action})`, error);
  }
}

/**
 * Audit for a create/update/delete expressed as a diff.
 * Returns false when the update was a no-op (nothing to log).
 */
export async function recordChangeAudit(
  input: ResourceAuditInput & { before?: Record<string, unknown> | null; after?: Record<string, unknown> | null },
): Promise<boolean> {
  if (input.action.endsWith(".update")) {
    const diff = diffRows(input.before, input.after);
    if (!diff) return false;
    await recordEntityAudit({ ...input, before: diff.before, after: diff.after, metadata: { ...(input.metadata ?? {}), changed: diff.changed } });
    return true;
  }
  await recordEntityAudit(input);
  return true;
}
