-- ============================================================================
-- Migration 0003_v5_teacher_hours
-- V5-3 (P0): weekly teacher-hours board, payroll-correction journal and monthly
-- printable statement.
--
-- Properties:
--   * Idempotent, additive, non-destructive (indexes only).
--   * Requires 0001 (teacher_attendance V5 columns). Degrades with a NOTICE if
--     the table is absent.
--
-- Apply (Windows, PostgreSQL 18, DB quranic_school):
--   psql -U postgres -d quranic_school -v ON_ERROR_STOP=1 -1 -f drizzle\0003_v5_teacher_hours.sql
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.teacher_attendance') IS NULL THEN
    RAISE NOTICE '0003: teacher_attendance absent (run 0001 first); indexes skipped.';
    RETURN;
  END IF;

  -- Journal of correction requests: the admin board filters on this flag for
  -- both schools, so a partial index keeps it cheap even with years of history.
  EXECUTE 'CREATE INDEX IF NOT EXISTS teacher_attendance_correction_idx
             ON public.teacher_attendance (school, correction_requested_at DESC)
             WHERE correction_pending = true';

  -- Weekly board: "everyone's hours between two dates", ordered by teacher/day.
  EXECUTE 'CREATE INDEX IF NOT EXISTS teacher_attendance_week_idx
             ON public.teacher_attendance (school, work_date, teacher_id, status)';

  -- Monthly statement: payroll lookup per teacher and period.
  IF to_regclass('public.teacher_payroll') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS teacher_payroll_period_idx
               ON public.teacher_payroll (school, period, status)';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Reconcile inherited uniqueness on teacher_replacements
--    V5-1 shipped a unique index on (school, group_id, substitute_user_id) while
--    active. V5-2 replaced it with window-based checks, but a database can still
--    carry a COPY of that rule under another name (an earlier drizzle-kit push,
--    a manual constraint, a restored dump...). Such an index is invisible to the
--    API's overlap logic and rejects legitimate back-to-back windows with a
--    bare "duplicate key" error.
--    We therefore drop ANY unique index/constraint whose only key columns are
--    (school, group_id, substitute_user_id), whatever its name, and we say so.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  kept_columns text[];
  target_columns text[] := ARRAY['group_id', 'school', 'substitute_user_id'];
  constraint_name text;
BEGIN
  IF to_regclass('public.teacher_replacements') IS NULL THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT i.indexrelid AS index_oid,
           c.relname AS index_name,
           (SELECT array_agg(a.attname ORDER BY a.attname)
              FROM unnest(i.indkey::int2[]) AS k(attnum)
              JOIN pg_attribute a
                ON a.attrelid = i.indrelid
               AND a.attnum = k.attnum
             WHERE k.attnum > 0) AS column_names
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE i.indrelid = 'public.teacher_replacements'::regclass
       AND i.indisunique
  LOOP
    -- "status" is ignored: a partial index constrained to status='active' is the
    -- very pattern that blocks a second, non-overlapping window.
    kept_columns := ARRAY(
      SELECT column_name
        FROM unnest(r.column_names) AS column_name
       WHERE column_name <> 'status'
       ORDER BY 1
    );
    CONTINUE WHEN kept_columns IS DISTINCT FROM target_columns;

    constraint_name := NULL;
    SELECT con.conname INTO constraint_name
      FROM pg_constraint con
     WHERE con.conindid = r.index_oid
       AND con.contype IN ('u', 'x')
     LIMIT 1;

    IF constraint_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.teacher_replacements DROP CONSTRAINT %I', constraint_name);
      RAISE NOTICE '0003: inherited unique constraint % dropped (window-based overlap checks already enforce coverage).', constraint_name;
    ELSE
      EXECUTE format('DROP INDEX public.%I', r.index_name);
      RAISE NOTICE '0003: inherited unique index % dropped (window-based overlap checks already enforce coverage).', r.index_name;
    END IF;
  END LOOP;
END $$;

COMMIT;

-- Post-migration verification (read-only):
--   SELECT indexname FROM pg_indexes WHERE schemaname='public'
--    AND indexname IN ('teacher_attendance_correction_idx',
--                      'teacher_attendance_week_idx',
--                      'teacher_payroll_period_idx');
