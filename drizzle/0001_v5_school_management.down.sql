-- ============================================================================
-- Rollback for 0001_v5_school_management (V5 School Management & Permissions)
-- Drops ONLY objects created by the up migration. Existing application data
-- (students, finance, attendance history) is never touched.
--
-- WARNING: dropping teacher_replacements / school_audit_log deletes V5 history.
-- Prefer restoring from the pre-migration backup (see scripts/install-v5.ps1)
-- over running this file on a production database with V5 data.
-- ============================================================================

BEGIN;

DROP INDEX IF EXISTS public.aq_attendance_halaqa_student_date_unique;
DROP INDEX IF EXISTS public.teacher_attendance_status_idx;
DROP INDEX IF EXISTS public.teacher_attendance_group_date_idx;
DROP INDEX IF EXISTS public.teacher_attendance_lookup_idx;
DROP INDEX IF EXISTS public.teacher_attendance_idempotency_unique;

ALTER TABLE public.teacher_attendance
  DROP COLUMN IF EXISTS correction_reason,
  DROP COLUMN IF EXISTS correction_requested_at,
  DROP COLUMN IF EXISTS correction_requested_by,
  DROP COLUMN IF EXISTS correction_pending,
  DROP COLUMN IF EXISTS cancel_reason,
  DROP COLUMN IF EXISTS cancelled_by,
  DROP COLUMN IF EXISTS cancelled_at,
  DROP COLUMN IF EXISTS declared_by,
  DROP COLUMN IF EXISTS idempotency_key;

DROP INDEX IF EXISTS public.school_audit_time_idx;
DROP INDEX IF EXISTS public.school_audit_actor_idx;
DROP INDEX IF EXISTS public.school_audit_entity_idx;
DROP TABLE IF EXISTS public.school_audit_log;

DROP INDEX IF EXISTS public.teacher_replacement_group_idx;
DROP INDEX IF EXISTS public.teacher_replacement_lookup_idx;
DROP INDEX IF EXISTS public.teacher_replacement_active_unique;
DROP TABLE IF EXISTS public.teacher_replacements;

COMMIT;
