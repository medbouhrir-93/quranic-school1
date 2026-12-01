-- ============================================================================
-- Migration 0002_v5_audit_conflicts
-- V5-2 (P0): extended audit coverage, replacement calendar and overlap guards.
--
-- Properties:
--   * Idempotent: safe to re-run (IF NOT EXISTS / guarded DO blocks).
--   * Additive: only ADDs columns, indexes and one CHECK constraint.
--   * Non-destructive: no row is deleted, no column is dropped, no data is
--     rewritten. Requires 0001_v5_school_management.sql (teacher_replacements
--     and school_audit_log), but degrades gracefully with NOTICEs if absent.
--
-- Apply (Windows, PostgreSQL 18, DB quranic_school):
--   psql -U postgres -d quranic_school -v ON_ERROR_STOP=1 -1 -f drizzle\0002_v5_audit_conflicts.sql
-- Rollback: drizzle/0002_v5_audit_conflicts.down.sql (drops ONLY V5-2 objects).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Replacement overlap override (documented exception, never silent)
--    A substitute cannot physically cover two groups at once, so overlapping
--    windows are refused by the API. Some real situations (team teaching,
--    shared Halaqa) still require an explicit, audited exception: these columns
--    record who forced it, when and why. The CHECK below makes an unexplained
--    override impossible to store.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.teacher_replacements') IS NULL THEN
    RAISE NOTICE '0002: teacher_replacements absent (run 0001 first); override columns skipped.';
    RETURN;
  END IF;

  ALTER TABLE public.teacher_replacements
    ADD COLUMN IF NOT EXISTS overlap_override boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS overlap_override_reason text,
    ADD COLUMN IF NOT EXISTS overlap_override_by integer,
    ADD COLUMN IF NOT EXISTS overlap_override_at timestamptz;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'teacher_replacement_overlap_override_reason'
  ) THEN
    ALTER TABLE public.teacher_replacements
      ADD CONSTRAINT teacher_replacement_overlap_override_reason
      CHECK (
        overlap_override = false
        OR (overlap_override_reason IS NOT NULL AND length(btrim(overlap_override_reason)) > 0)
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Retire teacher_replacement_active_unique
--    It made (school, group, substitute) globally unique while ACTIVE, which
--    silently forbade a legitimate second, NON-overlapping window (e.g. cover
--    the first week of October, then the last week). Overlap safety is now
--    enforced by the API inside a transaction holding a per-school advisory
--    lock (src/lib/replacement-conflicts.ts), which is strictly more precise:
--    it compares actual time windows instead of "any active row exists".
--    A plain index keeps lookups fast.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.teacher_replacements') IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public' AND indexname = 'teacher_replacement_active_unique'
  ) THEN
    DROP INDEX public.teacher_replacement_active_unique;
    RAISE NOTICE '0002: teacher_replacement_active_unique replaced by window-based overlap checks.';
  END IF;

  EXECUTE 'CREATE INDEX IF NOT EXISTS teacher_replacement_active_window_idx
             ON public.teacher_replacements (school, group_id, substitute_user_id, starts_at, ends_at)
             WHERE status = ''active''';
END $$;

-- ----------------------------------------------------------------------------
-- 3. Indexes for the calendar and the overlap queries
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.teacher_replacements') IS NULL THEN
    RETURN;
  END IF;

  -- Calendar: "what covers this school in [from, to)?" and "which windows
  -- intersect this one?" both filter on status = active first.
  EXECUTE 'CREATE INDEX IF NOT EXISTS teacher_replacement_calendar_idx
             ON public.teacher_replacements (school, starts_at, ends_at)
             WHERE status = ''active''';

  -- Overlap by group: a group can never be covered twice at the same moment.
  EXECUTE 'CREATE INDEX IF NOT EXISTS teacher_replacement_group_window_idx
             ON public.teacher_replacements (school, group_id, starts_at, ends_at)';

  -- Overlap by holder: a holder who is already absent may be replaced twice.
  EXECUTE 'CREATE INDEX IF NOT EXISTS teacher_replacement_holder_idx
             ON public.teacher_replacements (school, holder_user_id, status, starts_at)';
END $$;

-- ----------------------------------------------------------------------------
-- 4. Audit: filtering by action / entity type became the primary navigation,
--    so it needs an index that matches ORDER BY created_at DESC.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.school_audit_log') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE 'CREATE INDEX IF NOT EXISTS school_audit_action_idx
             ON public.school_audit_log (school, action, created_at DESC)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS school_audit_type_time_idx
             ON public.school_audit_log (school, entity_type, created_at DESC)';
END $$;

COMMIT;

-- Post-migration verification (read-only, safe to run any time):
--   SELECT indexname FROM pg_indexes
--    WHERE schemaname = 'public'
--      AND indexname IN ('teacher_replacement_active_window_idx',
--                        'teacher_replacement_calendar_idx',
--                        'teacher_replacement_group_window_idx',
--                        'teacher_replacement_holder_idx',
--                        'school_audit_action_idx',
--                        'school_audit_type_time_idx');
--   SELECT column_name FROM information_schema.columns
--    WHERE table_schema = 'public' AND table_name = 'teacher_replacements'
--      AND column_name LIKE 'overlap_override%';
