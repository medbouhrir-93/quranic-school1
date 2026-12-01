-- ============================================================================
-- Retour arrière de 0018_v5_finance_cancellation
--
-- Retire les colonnes d'annulation et rétablit les contraintes de statut
-- d'origine. **Les écritures annulées sont un problème** : leur statut
-- `cancelled` n'existerait plus, et la contrainte le refuserait. Le script
-- s'arrête donc plutôt que de choisir à votre place entre deux mauvaises
-- solutions (repasser les lignes en « payé » — faux — ou les supprimer — pire).
--
-- Marche à suivre :
--   1. voir ce qui est annulé :
--        SELECT 'payments' AS t, id, amount, cancel_reason FROM payments WHERE status = 'cancelled'
--        UNION ALL SELECT 'expenses', id, amount, cancel_reason FROM expenses WHERE status = 'cancelled'
--        ... (teacher_payroll, aq_tuition_payments, aq_school_expenses, school_other_income)
--   2. décider, puis forcer explicitement dans la même session :
--        BEGIN;
--        SET LOCAL v5.force_down = 'oui';
--        \i drizzle/0018_v5_finance_cancellation.down.sql
--        COMMIT;
--
-- En mode forcé, les lignes annulées repassent à leur état d'avant
-- (`status_before_cancel`) quand il est connu, sinon à l'état « ouvert » de leur
-- nature : aucune n'est jamais déclarée payée par défaut.
-- ============================================================================

DO $$
DECLARE
  restant integer := 0;
  n integer := 0;
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('SELECT count(*) FROM %I WHERE status = ''cancelled''', t) INTO n;
      restant := restant + n;
    END IF;
  END LOOP;

  IF restant > 0 AND coalesce(current_setting('v5.force_down', true), current_setting('v5_force_down', true), '') <> 'oui' THEN
    RAISE EXCEPTION '0018 (annulation) : % écriture(s) encore annulée(s). Décidez de leur sort, puis SET LOCAL v5.force_down = ''oui''.', restant;
  END IF;
END $$;

BEGIN;

-- 1. Les traces d'annulation disparaissent des lignes encore annulées, qui
--    retrouvent leur état d'avant (ou « ouvert », jamais « payé » par défaut).
DO $$
DECLARE
  t text;
  defaut text;
  a_un boolean;
  a_sbc boolean;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    CONTINUE WHEN to_regclass('public.' || t) IS NULL;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=t AND column_name='status_before_cancel') INTO a_sbc;
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=t AND column_name='cancelled_at') INTO a_un;
    IF NOT a_un THEN CONTINUE; END IF;

    defaut := CASE
      WHEN t IN ('school_other_income') THEN 'pending'
      WHEN t IN ('payments', 'aq_tuition_payments') THEN 'pending'
      ELSE 'due'
    END;

    IF a_sbc THEN
      EXECUTE format(
        'UPDATE %I SET status = coalesce(nullif(status_before_cancel, ''cancelled''), %L), '
        'cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL, status_before_cancel = NULL '
        'WHERE status = ''cancelled''', t, defaut);
    ELSE
      EXECUTE format(
        'UPDATE %I SET status = %L, cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL '
        'WHERE status = ''cancelled''', t, defaut);
    END IF;
  END LOOP;
END $$;

-- 2. Les contraintes de cohérence disparaissent, puis les colonnes.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, t || '_cancellation_check');
    EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS status_before_cancel', t);
    EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS cancel_reason', t);
    EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS cancelled_by', t);
    EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS cancelled_at', t);
  END LOOP;
END $$;

-- 3. Les contraintes de statut d'origine (0015) sont rétablies à l'identique.
DO $$
BEGIN
  IF to_regclass('public.expenses') IS NOT NULL THEN
    ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_status_check;
    ALTER TABLE expenses ADD CONSTRAINT expenses_status_check CHECK (status IN ('due', 'paid'));
  END IF;
  IF to_regclass('public.aq_school_expenses') IS NOT NULL THEN
    ALTER TABLE aq_school_expenses DROP CONSTRAINT IF EXISTS aq_school_expenses_status_check;
    ALTER TABLE aq_school_expenses ADD CONSTRAINT aq_school_expenses_status_check CHECK (status IN ('due', 'paid'));
  END IF;
  IF to_regclass('public.school_other_income') IS NOT NULL THEN
    ALTER TABLE school_other_income DROP CONSTRAINT IF EXISTS school_other_income_status_check;
    ALTER TABLE school_other_income ADD CONSTRAINT school_other_income_status_check CHECK (status IN ('pending', 'received'));
  END IF;
  -- `payments`, `aq_tuition_payments` et `teacher_payroll` n'avaient aucune
  -- contrainte de statut avant ce lot : 0018 n'en a pas posé, il n'y a donc rien
  -- à retirer (on nettoie tout de même d'éventuels restes).
  ALTER TABLE IF EXISTS payments DROP CONSTRAINT IF EXISTS payments_status_check;
  ALTER TABLE IF EXISTS aq_tuition_payments DROP CONSTRAINT IF EXISTS aq_tuition_payments_status_check;
  ALTER TABLE IF EXISTS teacher_payroll DROP CONSTRAINT IF EXISTS teacher_payroll_status_check;
END $$;

DROP INDEX IF EXISTS payments_cancelled_idx;
DROP INDEX IF EXISTS aq_tuition_payments_cancelled_idx;
DROP INDEX IF EXISTS teacher_payroll_cancelled_idx;
DROP INDEX IF EXISTS expenses_cancelled_idx;
DROP INDEX IF EXISTS aq_school_expenses_cancelled_idx;
DROP INDEX IF EXISTS school_other_income_cancelled_idx;

COMMIT;
