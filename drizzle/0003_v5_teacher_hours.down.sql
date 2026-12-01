-- ============================================================================
-- Rollback 0003_v5_teacher_hours — drops ONLY the three indexes created by 0003.
-- No column and no row is touched.
-- ============================================================================

BEGIN;

DROP INDEX IF EXISTS public.teacher_payroll_period_idx;
DROP INDEX IF EXISTS public.teacher_attendance_week_idx;
DROP INDEX IF EXISTS public.teacher_attendance_correction_idx;

COMMIT;
