-- ============================================================================
-- Migration 0019_v5_payroll_paid_date
-- V5-6.43 — « Une paie payée a une date » — sans bloquer l'annulation.
--
-- Le constat vient de l'installation réelle du lot 6.39 chez le client :
--
--   new row for relation "teacher_payroll"
--   violates check constraint "teacher_payroll_paid_date"
--
-- Sa base porte une contrainte qu'aucune migration V5 ne crée : une rémunération
-- au statut « paid » doit avoir un `paid_at`. Elle est juste — sauf qu'elle
-- devient fausse dès qu'on annule. Le lot 6.39 **garde** la date de règlement
-- quand une écriture payée est annulée (c'est la trace de ce qui a eu lieu) ;
-- une règle écrite comme « payé ⇔ daté » refuse alors l'annulation.
--
-- Cette migration ne supprime aucune donnée. Elle remplace uniquement la forme
-- trop stricte par la forme juste :
--
--     AVANT : (status = 'paid') = (paid_at IS NOT NULL)      -- biconditionnel
--     APRÈS : (status <> 'paid') OR (paid_at IS NOT NULL)    -- une implication
--
-- Autrement dit : « si c'est payé, c'est daté » reste vrai ; « si ce n'est pas
-- payé, ce n'est pas daté » cesse d'être imposé — c'est exactement ce qui
-- empêchait de conserver la date d'une écriture annulée après coup.
--
-- Portée : les six tables d'écritures (deux écoles). Les contraintes créées par
-- le lot 6.39 (`*_cancellation_check`) ne sont jamais touchées.
-- Idempotente : rejouable ; une base sans ces contraintes ne voit rien changer.
-- Retour arrière : drizzle/0019_v5_payroll_paid_date.down.sql
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  c record;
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
    -- Toute contrainte CHECK de cette table qui parle de la date de règlement,
    -- sans être la contrainte d'annulation du lot 6.39.
    FOR c IN
      SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
      WHERE conrelid = format('public.%I', t)::regclass
        AND contype = 'c'
        AND conname NOT LIKE '%cancellation_check'
        AND (pg_get_constraintdef(oid) ILIKE '%paid_at%' OR pg_get_constraintdef(oid) ILIKE '%settled_at%')
    LOOP
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, c.conname);
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I CHECK (status <> ''paid'' OR paid_at IS NOT NULL)',
        t, c.conname
      );
      RAISE NOTICE '0019 : % sur % assouplie (la date reste exigée pour une écriture payée, plus pour une écriture annulée).',
        c.conname, t;
    END LOOP;
  END LOOP;
END $$;

COMMIT;
