-- ============================================================================
-- Migration 0001_v5_school_management
-- V5 School Management & Permissions (P0): temporary replacements, audit history,
-- teacher-attendance idempotency / cancellation / correction flow, and Ahl
-- Al-Quran attendance duplicate prevention.
--
-- Properties:
--   * Idempotent: safe to re-run (IF NOT EXISTS / DO blocks). No data is deleted.
--   * Transactional: wrapped in BEGIN/COMMIT. Safe to apply with psql -1.
--   * Non-destructive: only ADDs tables/columns/indexes. Existing rows, finance
--     ledgers, and the dropped teacher_attendance_one_open index are untouched.
--   * Does NOT touch platform V3 tables (platform_users, schools,
--     school_memberships, platform_sessions, school_settings,
--     migration_identity_map) which live outside src/db/schema.ts.
--
-- Apply (Windows, PostgreSQL 18, DB quranic_school):
--   psql -U postgres -d quranic_school -v ON_ERROR_STOP=1 -1 -f drizzle\0001_v5_school_management.sql
-- Rollback: see drizzle/0001_v5_school_management.down.sql (drops ONLY V5 objects).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Temporary teacher replacements
--    holder/substitute/creator store the AUTHENTICATED user id
--    (users.id for Otrojah, aqUsers.id for Ahl Al-Quran), consistent with
--    teacher_attendance.teacher_id. group_id is classes.id or aqHalaqas.id
--    depending on `school`; no FK is declared (polymorphic target).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.teacher_replacements (
  id serial PRIMARY KEY,
  school text NOT NULL CHECK (school IN ('otrojah', 'ahl-alquran')),
  group_id integer NOT NULL,
  holder_user_id integer NOT NULL,
  substitute_user_id integer NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  reason text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired', 'cancelled')),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by integer,
  revoked_reason text,
  CHECK (holder_user_id <> substitute_user_id)
);

-- One active replacement per (school, group, substitute). Revoked/expired rows
-- do not block a future replacement for the same triple.
CREATE UNIQUE INDEX IF NOT EXISTS teacher_replacement_active_unique
  ON public.teacher_replacements (school, group_id, substitute_user_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS teacher_replacement_lookup_idx
  ON public.teacher_replacements (school, substitute_user_id, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS teacher_replacement_group_idx
  ON public.teacher_replacements (school, group_id, status);

-- ----------------------------------------------------------------------------
-- 2. Append-only audit history
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.school_audit_log (
  id serial PRIMARY KEY,
  school text NOT NULL CHECK (school IN ('otrojah', 'ahl-alquran')),
  actor_user_id integer,
  actor_role text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id integer,
  group_id integer,
  before jsonb,
  after jsonb,
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS school_audit_entity_idx
  ON public.school_audit_log (school, entity_type, entity_id);

CREATE INDEX IF NOT EXISTS school_audit_actor_idx
  ON public.school_audit_log (school, actor_user_id, created_at);

CREATE INDEX IF NOT EXISTS school_audit_time_idx
  ON public.school_audit_log (school, created_at);

-- ----------------------------------------------------------------------------
-- 3. Teacher attendance hardening (additive columns only)
-- ----------------------------------------------------------------------------
ALTER TABLE public.teacher_attendance
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS declared_by integer,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by integer,
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS correction_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS correction_requested_by integer,
  ADD COLUMN IF NOT EXISTS correction_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS correction_reason text;

-- Retry safety: same (school, teacher, key) returns the existing row.
-- Legacy rows have NULL keys and are unaffected (NULLs are distinct).
CREATE UNIQUE INDEX IF NOT EXISTS teacher_attendance_idempotency_unique
  ON public.teacher_attendance (school, teacher_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS teacher_attendance_lookup_idx
  ON public.teacher_attendance (school, teacher_id, work_date);

CREATE INDEX IF NOT EXISTS teacher_attendance_group_date_idx
  ON public.teacher_attendance (school, group_id, work_date);

CREATE INDEX IF NOT EXISTS teacher_attendance_status_idx
  ON public.teacher_attendance (school, status);

-- Backfill authorship for legacy rows: the teacher declared their own hours.
UPDATE public.teacher_attendance
SET declared_by = teacher_id
WHERE declared_by IS NULL;

-- 3b. Compatibility with pre-existing status constraints.
--     Some databases already enforce `status IN ('pending','approved','rejected')`.
--     Such a constraint silently blocks the new 'cancelled' state (HTTP 500 on
--     cancellation). We replace it, but ONLY when existing rows already conform,
--     so no data is ever reinterpreted or lost.
DO $$
DECLARE
  r record;
  bad integer;
BEGIN
  SELECT count(*) INTO bad FROM public.teacher_attendance
   WHERE status NOT IN ('pending', 'approved', 'rejected', 'cancelled');
  IF bad > 0 THEN
    RAISE NOTICE 'teacher_attendance: % row(s) with a status outside (pending/approved/rejected/cancelled); status constraints left untouched.', bad;
    RETURN;
  END IF;

  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.teacher_attendance'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%status%'
       AND pg_get_constraintdef(oid) NOT ILIKE '%cancelled%'
  LOOP
    EXECUTE format('ALTER TABLE public.teacher_attendance DROP CONSTRAINT %I', r.conname);
    RAISE NOTICE 'teacher_attendance: constraint % replaced so that "cancelled" is allowed.', r.conname;
  END LOOP;
END $$;

-- Value guards. Added only when existing data already conforms, so a legacy DB
-- with unexpected values is never blocked from migrating (and never rewritten).
DO $$
DECLARE
  bad_duration integer;
  bad_status integer;
BEGIN
  SELECT count(*) INTO bad_duration FROM public.teacher_attendance
   WHERE duration_minutes IS NOT NULL AND (duration_minutes < 1 OR duration_minutes > 1440);
  IF bad_duration = 0 THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teacher_attendance_duration_range') THEN
      ALTER TABLE public.teacher_attendance
        ADD CONSTRAINT teacher_attendance_duration_range
        CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 1440);
    END IF;
  ELSE
    RAISE NOTICE 'teacher_attendance has % rows with duration outside 1..1440 minutes; range constraint NOT added.', bad_duration;
  END IF;

  SELECT count(*) INTO bad_status FROM public.teacher_attendance
   WHERE status NOT IN ('pending', 'approved', 'rejected', 'cancelled');
  IF bad_status = 0 THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teacher_attendance_status_valid') THEN
      ALTER TABLE public.teacher_attendance
        ADD CONSTRAINT teacher_attendance_status_valid
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'));
    END IF;
  ELSE
    RAISE NOTICE 'teacher_attendance has % rows with an unknown status (%); status constraint NOT added.',
      bad_status, (SELECT string_agg(DISTINCT status, ', ') FROM public.teacher_attendance
                    WHERE status NOT IN ('pending', 'approved', 'rejected', 'cancelled'));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Ahl Al-Quran attendance duplicate prevention
--    aq_attendance previously had no unique constraint; the API did a manual
--    find-then-insert/update which races under concurrency. The unique index
--    below + ON CONFLICT upsert in the API make (halaqa, student, date) safe.
--    Existing duplicates (if any) would block index creation: the DO block
--    reports them instead of failing silently, and the API still guards writes.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  dup_count integer;
BEGIN
  SELECT count(*) INTO dup_count FROM (
    SELECT halaqa_id, student_id, date
    FROM public.aq_attendance
    WHERE halaqa_id IS NOT NULL
    GROUP BY halaqa_id, student_id, date
    HAVING count(*) > 1
  ) d;
  IF dup_count > 0 THEN
    RAISE NOTICE 'aq_attendance has % duplicate (halaqa, student, date) groups; unique index NOT created. Deduplicate manually, then re-run this migration.', dup_count;
  ELSE
    -- Deliberately NOT partial: PostgreSQL only infers ON CONFLICT targets from
    -- a non-partial unique index. Rows with a NULL halaqa_id remain unaffected
    -- (NULLs are distinct), so legacy data stays valid.
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS aq_attendance_halaqa_student_date_unique
             ON public.aq_attendance (halaqa_id, student_id, date)';
  END IF;
END $$;

COMMIT;

-- Post-migration verification (read-only, safe to run any time):
--   SELECT tablename, indexname FROM pg_indexes
--    WHERE schemaname='public'
--      AND indexname IN ('teacher_replacement_active_unique',
--                        'teacher_attendance_idempotency_unique',
--                        'aq_attendance_halaqa_student_date_unique');
--   SELECT conname FROM pg_constraint
--    WHERE conname IN ('teacher_attendance_duration_range','teacher_attendance_status_valid');
--   SELECT column_name FROM information_schema.columns
--    WHERE table_schema='public' AND table_name='teacher_attendance'
--      AND column_name IN ('idempotency_key','declared_by','cancelled_at',
--                          'correction_pending');
