-- ============================================================================
-- Retour arrière de 0013_v5_week_starts_on_friday
--
-- Remet les semaines sur l'ancien ancrage (samedi → vendredi avec vendredi
-- férié), tel que le lot V5-6.20 l'avait conçu. Utile si vous revenez au code
-- précédent : sans cela, l'ancien code chercherait des semaines ancrées sur un
-- samedi et n'en trouverait aucune.
--
-- Symétrique de la migration :
--   1. les repos du nouveau premier jour (vendredi, jour 0) sont retirés ;
--   2. les séances reculent d'un jour ;
--   3. l'ancre avance au samedi suivant ;
--   4. l'ancien vendredi férié est réécrit comme jour de repos.
--
-- Même garde-fou qu'à l'aller : refus si deux semaines se retrouveraient sur le
-- même samedi. Aucune mémorisation, aucune révision n'est supprimée.
-- ============================================================================

DO $$
DECLARE
    clash integer;
BEGIN
    SELECT count(*) INTO clash
      FROM public.hifz_week_plans old
      JOIN public.hifz_week_plans new
        ON new.student_id = old.student_id
       AND new.week_start = old.week_start + 1
     WHERE EXTRACT(DOW FROM old.week_start) = 5;  -- vendredi
    IF clash > 0 THEN
        RAISE EXCEPTION
            'Retour arrière refusé : % semaines se retrouveraient sur le même samedi. Traitez-les à la main avant de relancer.',
            clash;
    END IF;
END $$;

BEGIN;

-- 1. Repos du vendredi (devenu jour 0) : il redevient un jour ouvré sous
--    l'ancien modèle ? Non : sous l'ancien modèle il était férié, il sera
--    recréé à l'étape 4 au bon index. On retire donc les lignes de repos du
--    jour 0 pour éviter un doublon après décalage.
DELETE FROM public.hifz_week_sessions s
 USING public.hifz_week_plans p
 WHERE s.plan_id = p.id
   AND s.kind = 'rest'
   AND s.day_index = 0
   AND EXTRACT(DOW FROM p.week_start) = 5;

-- 2. Les séances reculent d'un jour : nouveau samedi (1) → ancien samedi (0).
--    Même précaution qu'à l'aller : l'unicité est retirée le temps du décalage,
--    puis rétablie dans la même transaction.
DROP INDEX IF EXISTS public.hifz_week_session_day_kind;

UPDATE public.hifz_week_sessions s
   SET day_index = s.day_index - 1
  FROM public.hifz_week_plans p
 WHERE s.plan_id = p.id
   AND EXTRACT(DOW FROM p.week_start) = 5;

CREATE UNIQUE INDEX IF NOT EXISTS hifz_week_session_day_kind
    ON public.hifz_week_sessions (plan_id, day_index, kind);

-- 3. L'ancre avance au samedi suivant.
UPDATE public.hifz_week_plans
   SET week_start = week_start + 1
 WHERE EXTRACT(DOW FROM week_start) = 5;

-- 4. L'ancien vendredi férié (jour 6) redevient une ligne de repos explicite.
INSERT INTO public.hifz_week_sessions (plan_id, day_index, kind, target_ayahs, label, status)
SELECT p.id, 6, 'rest', 0, 'Vendredi — pas de séance', 'scheduled'
  FROM public.hifz_week_plans p
 WHERE EXTRACT(DOW FROM p.week_start) = 6
   AND NOT EXISTS (
       SELECT 1 FROM public.hifz_week_sessions s
        WHERE s.plan_id = p.id AND s.day_index = 6
   )
ON CONFLICT (plan_id, day_index, kind) DO NOTHING;

DO $$
BEGIN
    RAISE NOTICE '0013 (retour arrière) : semaines réancrées sur le samedi.';
END $$;

COMMIT;
