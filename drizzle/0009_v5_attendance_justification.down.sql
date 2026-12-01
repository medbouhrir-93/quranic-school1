-- Annulation ciblée : on ne retire QUE les objets de V5-6.16.
DROP INDEX IF EXISTS public.attendance_justification_pending_unique;
DROP INDEX IF EXISTS public.attendance_justifications_student_idx;
DROP TABLE IF EXISTS public.attendance_justifications;
