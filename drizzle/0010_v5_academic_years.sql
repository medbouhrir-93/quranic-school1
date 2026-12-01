-- V5-6.17 — Années scolaires et réinscriptions.
--
-- ADDITIF : deux tables, aucune colonne existante modifiée. Un élève, sa classe
-- et son historique restent dans `students` / `attendance` / `memorizations` :
-- l'inscription annuelle est une COUCHE, pas un déplacement de données.
--
-- Deux invariants portés par la base elle-même :
--   1. une seule année ACTIVE par école (index unique partiel) — sinon deux
--      « rentrées » coexisteraient et les listes se contrediraient ;
--   2. un élève n'a qu'une inscription par année (unicité student_id, year_id) :
--      réinscrire deux fois met à jour la même ligne au lieu de créer un doublon.

CREATE TABLE IF NOT EXISTS public.academic_years (
  id         serial PRIMARY KEY,
  school     text NOT NULL DEFAULT 'otrojah',
  label      text NOT NULL,
  starts_on  text NOT NULL,
  ends_on    text NOT NULL,
  status     text NOT NULL DEFAULT 'draft',
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
  CONSTRAINT academic_years_status_check CHECK (status IN ('draft', 'active', 'closed')),
  CONSTRAINT academic_years_dates_check CHECK (starts_on < ends_on),
  CONSTRAINT academic_years_label_check CHECK (length(btrim(label)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS academic_years_school_label_unique
  ON public.academic_years (school, label);

-- Une seule année active par école.
CREATE UNIQUE INDEX IF NOT EXISTS academic_years_one_active
  ON public.academic_years (school)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.student_enrollments (
  id                serial PRIMARY KEY,
  student_id        integer NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  year_id           integer NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  class_id          integer REFERENCES public.classes(id) ON DELETE SET NULL,
  status            text NOT NULL DEFAULT 'pending',
  note              text,
  requested_by      integer REFERENCES public.users(id) ON DELETE SET NULL,
  requested_by_role text NOT NULL DEFAULT 'admin',
  decided_by        integer REFERENCES public.users(id) ON DELETE SET NULL,
  decided_at        text,
  created_at        text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
  CONSTRAINT student_enrollments_status_check CHECK (status IN ('pending', 'confirmed', 'refused', 'withdrawn'))
);

CREATE UNIQUE INDEX IF NOT EXISTS student_enrollments_student_year_unique
  ON public.student_enrollments (student_id, year_id);

CREATE INDEX IF NOT EXISTS student_enrollments_year_idx
  ON public.student_enrollments (year_id, status);
