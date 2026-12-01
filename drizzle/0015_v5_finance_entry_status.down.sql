-- ============================================================================
-- Retour arrière de 0015_v5_finance_entry_status
--
-- Retire les trois colonnes ajoutées par le lot V5-6.34 (statut, date de
-- règlement, index partiels).
--
-- ATTENTION : `settled_at` contient des dates de règlement SAISIES, et `status`
-- distingue ce qui est payé de ce qui ne l'est pas. Ce fichier refuse de les
-- effacer tant qu'il reste au moins une ligne « en attente » : la supprimer
-- reviendrait à déclarer payé ce qui ne l'est pas.
--
-- Marche à suivre :
--   1. voir ce qui serait perdu :
--        SELECT 'dépense', id, vendor, amount, date, status FROM expenses WHERE status <> 'paid'
--        UNION ALL
--        SELECT 'dépense', id, vendor, amount, date, status FROM aq_school_expenses WHERE status <> 'paid'
--        UNION ALL
--        SELECT 'recette', id, source, amount, date, status FROM school_other_income WHERE status <> 'received';
--   2. décider, puis forcer explicitement dans la même session :
--        BEGIN;
--        SET LOCAL v5.force_down = 'oui';
--        \i drizzle/0015_v5_finance_entry_status.down.sql
--        COMMIT;
-- ============================================================================

DO $$
DECLARE
  restant integer;
BEGIN
  SELECT (SELECT count(*) FROM expenses WHERE status <> 'paid')
       + (SELECT count(*) FROM aq_school_expenses WHERE status <> 'paid')
       + (SELECT count(*) FROM school_other_income WHERE status <> 'received')
    INTO restant;
  IF restant > 0 AND coalesce(current_setting('v5.force_down', true), current_setting('v5_force_down', true), '') <> 'oui' THEN
    RAISE EXCEPTION '0015 (annulation) : % ligne(s) encore en attente. Exportez-les, puis SET LOCAL v5.force_down = ''oui''.', restant;
  END IF;
END $$;

BEGIN;

DROP INDEX IF EXISTS expenses_due_idx;
DROP INDEX IF EXISTS aq_school_expenses_due_idx;
DROP INDEX IF EXISTS school_other_income_pending_idx;

ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_status_check;
ALTER TABLE expenses DROP COLUMN IF EXISTS settled_at;
ALTER TABLE expenses DROP COLUMN IF EXISTS status;

ALTER TABLE aq_school_expenses DROP CONSTRAINT IF EXISTS aq_school_expenses_status_check;
ALTER TABLE aq_school_expenses DROP COLUMN IF EXISTS settled_at;
ALTER TABLE aq_school_expenses DROP COLUMN IF EXISTS status;

ALTER TABLE school_other_income DROP CONSTRAINT IF EXISTS school_other_income_status_check;
ALTER TABLE school_other_income DROP COLUMN IF EXISTS settled_at;
ALTER TABLE school_other_income DROP COLUMN IF EXISTS status;

COMMIT;
