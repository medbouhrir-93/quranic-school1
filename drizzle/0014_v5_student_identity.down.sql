-- ============================================================================
-- Retour arrière de 0014_v5_student_identity
--
-- Retire les trois colonnes ajoutées par le lot V5-6.24.
--
-- ATTENTION : ces colonnes contiennent des données SAISIES (dates de naissance,
-- noms et téléphones de tuteurs). Ce fichier refuse de les effacer tant qu'il
-- reste au moins une valeur, plutôt que de détruire en silence un travail de
-- rentrée.
--
-- Marche à suivre :
--   1. voir ce qui serait perdu :
--        SELECT admission_no, name, birth_date, guardian_name, guardian_phone
--          FROM students
--         WHERE birth_date IS NOT NULL OR guardian_name IS NOT NULL OR guardian_phone IS NOT NULL
--         ORDER BY name;
--   2. exporter si nécessaire :
--        \copy (SELECT * FROM students) TO 'eleves-avant-retour.csv' CSV HEADER
--   3. décider, puis forcer explicitement dans la même session :
--        BEGIN;
--        SET LOCAL my.allow_data_loss = '1';
--        \i drizzle/0014_v5_student_identity.down.sql
--        COMMIT;
--
-- Le code du lot précédent (V5-6.23 et avant) ne connaît pas ces colonnes : les
-- laisser en place ne gêne rien. Ce retour arrière n'a donc de sens que si vous
-- revenez à un code qui, lui, exige leur absence.
-- ============================================================================

BEGIN;

DO $$
DECLARE
    filled integer;
BEGIN
    IF coalesce(current_setting('my.allow_data_loss', true), '0') <> '1' THEN
        SELECT count(*) INTO filled
          FROM public.students
         WHERE birth_date IS NOT NULL OR guardian_name IS NOT NULL OR guardian_phone IS NOT NULL;
        IF filled > 0 THEN
            RAISE EXCEPTION
                'Retour arrière refusé : % élève(s) ont une identité saisie (date de naissance, tuteur, téléphone). Exportez-la, puis relancez avec SET LOCAL my.allow_data_loss = ''1''.',
                filled;
        END IF;
    END IF;
END $$;

ALTER TABLE public.students DROP CONSTRAINT IF EXISTS students_guardian_phone_sane;
ALTER TABLE public.students DROP CONSTRAINT IF EXISTS students_birth_date_sane;
ALTER TABLE public.students DROP COLUMN IF EXISTS guardian_phone;
ALTER TABLE public.students DROP COLUMN IF EXISTS guardian_name;
ALTER TABLE public.students DROP COLUMN IF EXISTS birth_date;

COMMIT;
