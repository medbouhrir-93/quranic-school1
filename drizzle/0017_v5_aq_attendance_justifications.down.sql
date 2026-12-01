-- ============================================================================
-- Retour arrière de 0017_v5_aq_attendance_justifications
--
-- Supprime le registre des justifications de la seconde école — donc les motifs
-- et les pièces jointes (ordonnances, billets, attestations) qu'il contient.
-- Ce fichier refuse de le faire tant qu'il reste au moins une pièce jointe,
-- plutôt que de détruire en silence des données personnelles.
--
-- Marche à suivre :
--   1. voir ce qui serait perdu :
--        SELECT id, student_id, status, file_name, file_size
--          FROM aq_attendance_justifications WHERE file_name IS NOT NULL ORDER BY id;
--   2. décider, puis forcer explicitement dans la même session :
--        BEGIN;
--        SET LOCAL v5.force_down = 'oui';
--        \i drizzle/0017_v5_aq_attendance_justifications.down.sql
--        COMMIT;
--
-- Remarque : les absences déjà passées à `excused` par une décision acceptée
-- RESTENT `excused`. Le retour arrière supprime le dossier de la demande, il ne
-- réécrit pas l'histoire du registre.
-- ============================================================================

DO $$
DECLARE
  restant integer;
BEGIN
  IF to_regclass('public.aq_attendance_justifications') IS NULL THEN
    RETURN;
  END IF;
  EXECUTE 'SELECT count(*) FROM aq_attendance_justifications WHERE file_name IS NOT NULL' INTO restant;
  IF restant > 0 AND coalesce(current_setting('v5.force_down', true), current_setting('v5_force_down', true), '') <> 'oui' THEN
    RAISE EXCEPTION '0017 (annulation) : % pièce(s) jointe(s) encore présente(s). Exportez-les, puis SET LOCAL v5.force_down = ''oui''.', restant;
  END IF;
END $$;

BEGIN;
DROP INDEX IF EXISTS aq_attendance_justifications_status_idx;
DROP INDEX IF EXISTS aq_attendance_justifications_student_idx;
DROP INDEX IF EXISTS aq_attendance_justifications_pending_unique;
DROP TABLE IF EXISTS aq_attendance_justifications;
COMMIT;
