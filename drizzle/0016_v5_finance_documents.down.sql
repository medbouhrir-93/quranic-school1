-- ============================================================================
-- Retour arrière de 0016_v5_finance_documents
--
-- Supprime la table des justificatifs — donc les fichiers eux-mêmes : factures,
-- reçus, captures de virement. Ce fichier refuse de le faire tant qu'il en reste
-- au moins un, plutôt que de détruire en silence des pièces comptables.
--
-- Marche à suivre :
--   1. voir ce qui serait perdu :
--        SELECT school, kind, entry_id, filename, size FROM school_finance_documents ORDER BY id;
--   2. exporter les fichiers si nécessaire (psql, en tant que superutilisateur) :
--        \copy (SELECT id, filename, encode(content, 'base64') FROM school_finance_documents) TO 'justificatifs.csv' CSV HEADER
--   3. décider, puis forcer explicitement dans la même session :
--        BEGIN;
--        SET LOCAL v5.force_down = 'oui';
--        \i drizzle/0016_v5_finance_documents.down.sql
--        COMMIT;
-- ============================================================================

DO $$
DECLARE
  restant integer;
BEGIN
  IF to_regclass('public.school_finance_documents') IS NULL THEN
    RETURN;
  END IF;
  EXECUTE 'SELECT count(*) FROM school_finance_documents' INTO restant;
  IF restant > 0 AND coalesce(current_setting('v5.force_down', true), current_setting('v5_force_down', true), '') <> 'oui' THEN
    RAISE EXCEPTION '0016 (annulation) : % justificatif(s) encore présents. Exportez-les, puis SET LOCAL v5.force_down = ''oui''.', restant;
  END IF;
END $$;

BEGIN;
DROP INDEX IF EXISTS school_finance_documents_entry_idx;
DROP TABLE IF EXISTS school_finance_documents;
COMMIT;
