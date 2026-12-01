-- ============================================================================
-- Migration 0013_v5_week_starts_on_friday
-- V5-6.21 — L'école ouvre le vendredi : la semaine pédagogique est réalignée.
--
-- Décision du client : la semaine va du **vendredi au jeudi**, et il n'y a
-- **aucun jour de repos fixe**. Le lot V5-6.20 avait retenu « samedi → vendredi »
-- avec le vendredi férié ; ce n'était pas l'usage de l'école.
--
-- Cette migration ne change AUCUNE structure : elles sont déjà en place (0012).
-- Elle réaligne les données existantes, et seulement celles-là :
--
--   1. les lignes de repos de l'ancien vendredi (jour 6 sous l'ancien ancrage)
--      sont retirées : le vendredi est désormais le premier jour ouvré ;
--   2. les séances sont décalées d'un jour (ancien samedi = nouveau jour 1) —
--      **une séance garde sa date réelle**, c'est l'intention pédagogique qui
--      compte, pas son numéro de case ;
--   3. l'ancre de la semaine recule au vendredi précédent ;
--   4. les jours devenus vides reçoivent une ligne « Jour sans séance », pour
--      qu'aucun trou ne ressemble à un oubli.
--
-- Propriétés :
--   * Idempotente : seules les semaines ancrées sur un samedi sont touchées ;
--     après passage, elles sont ancrées sur un vendredi et ne correspondent plus.
--   * Transactionnelle : BEGIN / COMMIT, compatible `psql -1`.
--   * Non destructive pour le travail : aucune séance de mémorisation ou de
--     révision n'est supprimée ; seules les lignes `rest` de l'ancien vendredi
--     disparaissent, et elles sont recréées le cas échéant.
--   * Refuse de s'exécuter si deux semaines se retrouveraient sur le même
--     couple (élève, vendredi) : mieux vaut s'arrêter que fusionner des plans.
--
-- Retour arrière : drizzle/0013_v5_week_starts_on_friday.down.sql
-- ============================================================================

BEGIN;

-- 0. Garde-fou : la nouvelle ancre ne doit pas entrer en collision avec une
--    semaine déjà existante pour le même élève.
DO $$
DECLARE
    clash integer;
BEGIN
    SELECT count(*) INTO clash
      FROM public.hifz_week_plans old
      JOIN public.hifz_week_plans new
        ON new.student_id = old.student_id
       AND new.week_start = old.week_start - 1
     WHERE EXTRACT(DOW FROM old.week_start) = 6;  -- 6 = samedi
    IF clash > 0 THEN
        RAISE EXCEPTION
            'Réalignement refusé : % semaines se retrouveraient sur le même vendredi. Traitez-les à la main avant de relancer.',
            clash;
    END IF;
END $$;

-- 1. L'ancien vendredi férié disparaît : le vendredi devient le premier jour.
DELETE FROM public.hifz_week_sessions s
 USING public.hifz_week_plans p
 WHERE s.plan_id = p.id
   AND s.kind = 'rest'
   AND s.day_index = 6
   AND EXTRACT(DOW FROM p.week_start) = 6;

-- 2. Décalage d'un jour : ancien samedi (0) → nouveau samedi (1).
--    On retire l'unicité (semaine, jour, type) le temps du décalage : déplacer
--    des lignes une à une heurte l'index quand la case d'arrivée est occupée.
--    Tout se passe dans la même transaction : aucune fenêtre où l'index manque.
DROP INDEX IF EXISTS public.hifz_week_session_day_kind;

UPDATE public.hifz_week_sessions s
   SET day_index = s.day_index + 1
  FROM public.hifz_week_plans p
 WHERE s.plan_id = p.id
   AND EXTRACT(DOW FROM p.week_start) = 6;

CREATE UNIQUE INDEX IF NOT EXISTS hifz_week_session_day_kind
    ON public.hifz_week_sessions (plan_id, day_index, kind);

-- 3. L'ancre recule au vendredi précédent.
UPDATE public.hifz_week_plans
   SET week_start = week_start - 1
 WHERE EXTRACT(DOW FROM week_start) = 6;

-- 4. Libellés de repos neutralisés (plus de « Vendredi — pas de séance »).
UPDATE public.hifz_week_sessions
   SET label = 'Jour sans séance'
 WHERE kind = 'rest'
   AND label LIKE 'Vendredi%';

-- 5. Aucun jour ne doit rester vide : une ligne de repos explicite.
INSERT INTO public.hifz_week_sessions (plan_id, day_index, kind, target_ayahs, label, status)
SELECT p.id, d.day_index, 'rest', 0, 'Jour sans séance', 'scheduled'
  FROM public.hifz_week_plans p
 CROSS JOIN generate_series(0, 6) AS d(day_index)
 WHERE EXTRACT(DOW FROM p.week_start) = 5  -- 5 = vendredi
   AND NOT EXISTS (
       SELECT 1 FROM public.hifz_week_sessions s
        WHERE s.plan_id = p.id AND s.day_index = d.day_index
   )
ON CONFLICT (plan_id, day_index, kind) DO NOTHING;

DO $$
DECLARE
    plans integer;
    moved integer;
BEGIN
    SELECT count(*) INTO plans FROM public.hifz_week_plans WHERE EXTRACT(DOW FROM week_start) = 5;
    SELECT count(*) INTO moved FROM public.hifz_week_sessions;
    RAISE NOTICE '0013 : semaine réalignée sur le vendredi — % semaine(s) concernée(s), % séance(s) au total (aucune mémorisation perdue).', plans, moved;
END $$;

COMMIT;
