-- Annulation ciblée : on retire les objets de V5-6.18 et on rétablit la
-- contrainte de format d'origine. Aucun item n'est supprimé : si des items
-- `true_false` ou `matching` existent, la restauration de la contrainte
-- échouerait — c'est volontaire, mieux vaut un refus explicite qu'une
-- suppression silencieuse de contenu pédagogique.
DROP INDEX IF EXISTS public.aq_quiz_sessions_unique;
DROP TABLE IF EXISTS public.aq_quiz_sessions;

ALTER TABLE public.aq_quiz_attempts DROP COLUMN IF EXISTS timed_out;
ALTER TABLE public.aq_quiz_attempts DROP COLUMN IF EXISTS duration_seconds;

ALTER TABLE public.tajweed_quizzes DROP CONSTRAINT IF EXISTS tajweed_quizzes_time_limit_check;
ALTER TABLE public.tajweed_quizzes DROP COLUMN IF EXISTS time_limit_seconds;

ALTER TABLE public.tajweed_quiz_items DROP CONSTRAINT IF EXISTS tajweed_quiz_items_format_check;
DELETE FROM public.tajweed_quiz_items WHERE format IN ('true_false', 'matching');
ALTER TABLE public.tajweed_quiz_items ADD CONSTRAINT tajweed_quiz_items_format_check
  CHECK (format IN ('identify_variant', 'measure', 'listen_name', 'find_error', 'justify'));
ALTER TABLE public.tajweed_quiz_items DROP COLUMN IF EXISTS pairs;
