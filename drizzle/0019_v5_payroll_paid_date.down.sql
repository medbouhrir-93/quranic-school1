-- ============================================================================
-- Retour arrière de 0019_v5_payroll_paid_date
--
-- La forme stricte d'origine (« payé ⇔ daté ») n'est PAS restaurée quand elle
-- contredirait des faits déjà enregistrés : une écriture annulée conserve sa
-- date de règlement (lot 6.39), et la réimposer obligerait à effacer cette date
-- — donc à détruire une trace. Le retour arrière refuse de mentir :
--   * aucune écriture annulée datée  -> la contrainte stricte est remise ;
--   * au moins une                   -> la forme souple reste, avec un avis.
-- Aucune donnée, aucune colonne, aucun index n'est touché.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  c record;
  conflicts integer;
  total integer := 0;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'teacher_payroll',
    'payments',
    'aq_tuition_payments',
    'expenses',
    'aq_school_expenses',
    'school_other_income'
  ]
  LOOP
    FOR c IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = format('public.%I', t)::regclass
        AND contype = 'c'
        AND conname NOT LIKE '%cancellation_check'
        AND pg_get_constraintdef(oid) ILIKE '%paid_at%'
        AND pg_get_constraintdef(oid) ILIKE '%status <> ''paid''%'
    LOOP
      EXECUTE format(
        'SELECT count(*) FROM %I WHERE paid_at IS NOT NULL AND status <> ''paid''', t
      ) INTO conflicts;
      IF conflicts = 0 THEN
        EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, c.conname);
        EXECUTE format(
          'ALTER TABLE %I ADD CONSTRAINT %I CHECK ((status = ''paid'') = (paid_at IS NOT NULL))',
          t, c.conname
        );
        RAISE NOTICE '0019 : contrainte stricte restaurée sur % (%).', t, c.conname;
      ELSE
        RAISE NOTICE '0019 : % sur % laissée souple — % écriture(s) annulée(s) gardent leur date.',
          c.conname, t, conflicts;
        total := total + 1;
      END IF;
    END LOOP;
  END LOOP;
  IF total > 0 THEN
    RAISE NOTICE '0019 : retour arrière partiel assumé (aucune trace effacée).';
  END IF;
END $$;

COMMIT;
