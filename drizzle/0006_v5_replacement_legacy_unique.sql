-- V5-6.1 — Réconciliation des règles d'unicité héritées sur teacher_replacements
--
-- CONTEXTE (incident client du 2026-11-25)
-- La recette V5-6 a échoué sur un seul test :
--   « allows a second, non-overlapping window for the same group and substitute »
--   attendu 201, reçu 409.
-- Cause : la base du client porte encore une règle « un remplacement actif par
-- classe et par remplaçant ». La migration 0003 la supprime uniquement lorsque
-- ses colonnes sont EXACTEMENT (school, group_id, substitute_user_id). Toute
-- variante — même règle, colonnes différentes, autre nom, index ou contrainte —
-- survit donc, et c'est PostgreSQL qui refuse la deuxième fenêtre avec un
-- « duplicate key » que l'API traduit en 409.
--
-- Cette migration élargit la réconciliation : est supprimé tout objet UNIQUE de
-- teacher_replacements dont les colonnes (hors `status`) sont un SOUS-ENSEMBLE de
-- (school, group_id, substitute_user_id) et contiennent group_id ET
-- substitute_user_id. Autrement dit : toute forme de l'ancienne règle.
--
-- Ne sont JAMAIS touchés :
--   - la clé primaire ;
--   - l'index (school, group_id, substitute_user_id, starts_at, ends_at) — il
--     contient les bornes, c'est le garde-fou anti-doublon exact du lot V5-2 ;
--   - tout index non unique (calendrier, recherche de chevauchement).
--
-- Idempotente : rejouable sans erreur, sans effet si tout est déjà propre.

BEGIN;

DO $$
DECLARE
  r record;
  kept_columns text[];
  allowed_columns text[] := ARRAY['group_id', 'school', 'substitute_user_id'];
  constraint_name text;
  dropped int := 0;
  remaining text;
BEGIN
  IF to_regclass('public.teacher_replacements') IS NULL THEN
    RAISE NOTICE '0006 : table teacher_replacements absente, rien à réconcilier.';
    RETURN;
  END IF;

  FOR r IN
    SELECT i.indexrelid AS index_oid,
           c.relname AS index_name,
           (SELECT array_agg(a.attname ORDER BY a.attname)
              FROM unnest(i.indkey::int2[]) AS k(attnum)
              JOIN pg_attribute a
                ON a.attrelid = i.indrelid
               AND a.attnum = k.attnum
             WHERE k.attnum > 0) AS column_names
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE i.indrelid = 'public.teacher_replacements'::regclass
       AND i.indisunique
       AND i.indisprimary = false
  LOOP
    -- Index d'expression ou colonne illisible : on ne décide pas à l'aveugle.
    CONTINUE WHEN r.column_names IS NULL;

    kept_columns := ARRAY(
      SELECT column_name
        FROM unnest(r.column_names) AS column_name
       WHERE column_name <> 'status'
       ORDER BY 1
    );

    -- Doit couvrir les deux colonnes de l'ancienne règle…
    CONTINUE WHEN NOT (kept_columns @> ARRAY['group_id', 'substitute_user_id']);
    -- …et ne rien contenir d'autre que l'ancienne règle (une borne de temps
    -- signifie « anti-doublon exact » : on conserve).
    CONTINUE WHEN NOT (kept_columns <@ allowed_columns);

    constraint_name := NULL;
    SELECT con.conname INTO constraint_name
      FROM pg_constraint con
     WHERE con.conindid = r.index_oid
       AND con.contype IN ('u', 'x')
     LIMIT 1;

    IF constraint_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.teacher_replacements DROP CONSTRAINT %I', constraint_name);
      RAISE NOTICE '0006 : contrainte héritée % supprimée (colonnes : %). Les contrôles de chevauchement par fenêtre font foi.', constraint_name, array_to_string(kept_columns, ', ');
    ELSE
      EXECUTE format('DROP INDEX public.%I', r.index_name);
      RAISE NOTICE '0006 : index hérité % supprimé (colonnes : %). Les contrôles de chevauchement par fenêtre font foi.', r.index_name, array_to_string(kept_columns, ', ');
    END IF;
    dropped := dropped + 1;
  END LOOP;

  -- Rapport : ce qui reste d'unique sur la table, pour le journal d'installation.
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO remaining
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
   WHERE i.indrelid = 'public.teacher_replacements'::regclass
     AND i.indisunique;
  RAISE NOTICE '0006 : % règle(s) héritée(s) supprimée(s). Index uniques restants : %.', dropped, coalesce(remaining, 'aucun');
END $$;

-- Vérification en lecture seule après coup (doit renvoyer 0) :
--   SELECT count(*) FROM pg_index i
--     JOIN pg_class c ON c.oid = i.indexrelid
--    WHERE i.indrelid = 'public.teacher_replacements'::regclass
--      AND i.indisunique
--      AND (SELECT array_agg(a.attname ORDER BY a.attname)
--             FROM unnest(i.indkey::int2[]) AS k(attnum)
--             JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
--            WHERE k.attnum > 0 AND a.attname <> 'status')::text[] <@
--          ARRAY['group_id','school','substitute_user_id']::text[];

COMMIT;
