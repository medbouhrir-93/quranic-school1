-- ============================================================================
-- Rollback 0002_v5_audit_conflicts — removes ONLY the objects created by 0002.
-- No business data is deleted: dropping the override columns only discards the
-- recorded exceptions (export them first if you need a paper trail).
-- Note: teacher_replacement_active_unique (dropped by 0002) is recreated here so
-- that a rollback of the code also restores the V5-1 guarantee. If the data now
-- contains overlapping active windows the index is skipped with a NOTICE and the
-- rest of the rollback still completes.
-- ============================================================================

BEGIN;

DROP INDEX IF EXISTS public.school_audit_type_time_idx;
DROP INDEX IF EXISTS public.school_audit_action_idx;

DROP INDEX IF EXISTS public.teacher_replacement_holder_idx;
DROP INDEX IF EXISTS public.teacher_replacement_group_window_idx;
DROP INDEX IF EXISTS public.teacher_replacement_calendar_idx;
DROP INDEX IF EXISTS public.teacher_replacement_active_window_idx;

DO $$
BEGIN
  IF to_regclass('public.teacher_replacements') IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'teacher_replacement_overlap_override_reason'
  ) THEN
    ALTER TABLE public.teacher_replacements
      DROP CONSTRAINT teacher_replacement_overlap_override_reason;
  END IF;

  ALTER TABLE public.teacher_replacements
    DROP COLUMN IF EXISTS overlap_override_at,
    DROP COLUMN IF EXISTS overlap_override_by,
    DROP COLUMN IF EXISTS overlap_override_reason,
    DROP COLUMN IF EXISTS overlap_override;

  -- Restore the V5-1 uniqueness guarantee (only if no data would violate it).
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public' AND indexname = 'teacher_replacement_active_unique'
  ) THEN
    BEGIN
      EXECUTE 'CREATE UNIQUE INDEX teacher_replacement_active_unique
                 ON public.teacher_replacements (school, group_id, substitute_user_id)
                 WHERE status = ''active''';
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'Rollback: overlapping active replacements exist, teacher_replacement_active_unique NOT recreated.';
    END;
  END IF;
END $$;

COMMIT;
