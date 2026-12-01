-- V5-6.18 — Vrai/faux, association, et examen chronométré.
--
-- CE LOT MODIFIE des tables existantes (contrairement à 0005→0010) :
--   * `tajweed_quiz_items.format` accepte deux nouvelles valeurs ;
--   * une colonne `pairs` porte les paires de l'association ;
--   * `tajweed_quizzes.time_limit_seconds` porte la durée d'un examen ;
--   * `aq_quiz_attempts` enregistre la durée réelle et le dépassement.
--
-- Toutes les colonnes ajoutées sont NULLABLES ou pourvues d'un défaut : aucune
-- ligne existante n'est réécrite, aucun item ancien ne devient invalide.

-- 1. Nouveaux formats -------------------------------------------------------
ALTER TABLE public.tajweed_quiz_items ADD COLUMN IF NOT EXISTS pairs jsonb;

ALTER TABLE public.tajweed_quiz_items DROP CONSTRAINT IF EXISTS tajweed_quiz_items_format_check;
ALTER TABLE public.tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_format_check
  CHECK (format IN ('identify_variant', 'measure', 'listen_name', 'find_error', 'justify', 'true_false', 'matching'));

-- 2. Durée d'un questionnaire (NULL = sans chronomètre) ---------------------
ALTER TABLE public.tajweed_quizzes ADD COLUMN IF NOT EXISTS time_limit_seconds integer;
ALTER TABLE public.tajweed_quizzes DROP CONSTRAINT IF EXISTS tajweed_quizzes_time_limit_check;
ALTER TABLE public.tajweed_quizzes ADD CONSTRAINT tajweed_quizzes_time_limit_check
  CHECK (time_limit_seconds IS NULL OR (time_limit_seconds >= 60 AND time_limit_seconds <= 7200));

-- 3. Durée réelle d'une passation ------------------------------------------
ALTER TABLE public.aq_quiz_attempts ADD COLUMN IF NOT EXISTS duration_seconds integer;
ALTER TABLE public.aq_quiz_attempts ADD COLUMN IF NOT EXISTS timed_out boolean NOT NULL DEFAULT false;

-- 4. Session d'examen : le chronomètre ne repart PAS à zéro au rechargement.
--    Une ligne par (questionnaire, élève) : rouvrir la page reprend le temps
--    restant, au lieu d'offrir un nouveau délai complet.
CREATE TABLE IF NOT EXISTS public.aq_quiz_sessions (
  id           serial PRIMARY KEY,
  quiz_id      integer NOT NULL REFERENCES public.tajweed_quizzes(id) ON DELETE CASCADE,
  student_id   integer NOT NULL REFERENCES public.aq_users(id) ON DELETE CASCADE,
  started_at   timestamptz NOT NULL DEFAULT now(),
  deadline_at  timestamptz,
  submitted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS aq_quiz_sessions_unique
  ON public.aq_quiz_sessions (quiz_id, student_id);
