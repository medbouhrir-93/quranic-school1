-- Annulation ciblée : on ne retire QUE les objets de V5-6.17.
DROP INDEX IF EXISTS public.student_enrollments_year_idx;
DROP INDEX IF EXISTS public.student_enrollments_student_year_unique;
DROP TABLE IF EXISTS public.student_enrollments;
DROP INDEX IF EXISTS public.academic_years_one_active;
DROP INDEX IF EXISTS public.academic_years_school_label_unique;
DROP TABLE IF EXISTS public.academic_years;
