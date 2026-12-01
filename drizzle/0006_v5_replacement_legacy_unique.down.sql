-- V5-6.1 — Annulation de la réconciliation d'unicité (0006).
--
-- Rien à restaurer, et c'est volontaire : 0006 supprime une règle héritée dont le
-- nom et les colonnes varient d'une base à l'autre. Recréer un index dont on ne
-- connaît pas la forme exacte serait plus risqué que de ne rien faire.
--
-- Conséquence assumée : après annulation, la base reste dans l'état voulu depuis
-- le lot V5-2 (contrôles de chevauchement par fenêtre, sans unicité aveugle).
-- Aucun remplacement, aucun historique d'audit n'est touché.

BEGIN;

DO $$
DECLARE
  remaining text;
BEGIN
  IF to_regclass('public.teacher_replacements') IS NULL THEN
    RAISE NOTICE '0006 (annulation) : table absente, rien à faire.';
    RETURN;
  END IF;

  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO remaining
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
   WHERE i.indrelid = 'public.teacher_replacements'::regclass
     AND i.indisunique;

  RAISE NOTICE '0006 (annulation) : aucune règle recréée. Index uniques actuels : %. Les remplacements et l''audit sont intacts.', coalesce(remaining, 'aucun');
END $$;

COMMIT;
