-- ============================================================================
-- Retour arrière de 0012_v5_hifz_weekly_plan
--
-- Supprime les deux tables du plan hebdomadaire. Ces tables contiennent des
-- plans rédigés : le retour arrière REFUSE de les détruire tant qu'une semaine
-- publiée existe, plutôt que d'effacer le travail des enseignants sans le dire.
--
-- Marche à suivre :
--   1. lister ce qui serait perdu :
--        SELECT s.name, p.week_start, p.status
--          FROM hifz_week_plans p JOIN students s ON s.id = p.student_id
--         WHERE p.status <> 'draft' ORDER BY p.week_start DESC;
--   2. décider, puis forcer explicitement dans la même session :
--        SET LOCAL my.allow_data_loss = '1';
--        \i drizzle/0012_v5_hifz_weekly_plan.down.sql
--      (ou, en SQL pur : BEGIN; SET LOCAL my.allow_data_loss = '1'; puis le
--       contenu ci-dessous sans son propre BEGIN/COMMIT.)
--   3. ou supprimer les seules semaines brouillon, qui ne sont pas encore
--      visibles par les familles, puis relancer ce fichier.
--
-- Aucune autre table n'est touchée : élèves, présence, mémorisations et
-- révisions restent intactes.
-- ============================================================================

DO $$
DECLARE
    published integer;
    allow_loss text := current_setting('my.allow_data_loss', true);
BEGIN
    SELECT count(*) INTO published FROM public.hifz_week_plans WHERE status <> 'draft';
    IF published > 0 AND coalesce(allow_loss, '0') <> '1' THEN
        RAISE EXCEPTION
            'Retour arrière refusé : % semaine(s) publiée(s) seraient perdues. Voir l''en-tête de ce fichier (SET LOCAL my.allow_data_loss = ''1'').',
            published;
    END IF;
END $$;

BEGIN;

DROP INDEX IF EXISTS public.hifz_week_session_status_idx;
DROP INDEX IF EXISTS public.hifz_week_session_day_kind;
DROP TABLE IF EXISTS public.hifz_week_sessions;

DROP INDEX IF EXISTS public.hifz_week_plan_status_idx;
DROP INDEX IF EXISTS public.hifz_week_plan_student_week;
DROP TABLE IF EXISTS public.hifz_week_plans;

DO $$
BEGIN
    RAISE NOTICE '0012 : tables du plan hebdomadaire retirées (aucune autre donnée touchée).';
END $$;

COMMIT;
