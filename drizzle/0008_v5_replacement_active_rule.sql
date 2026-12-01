-- V5-6.3 — Réconciliation DÉFINITIVE de la règle « un remplacement actif »
--          sur teacher_replacements, DANS TOUS LES SCHÉMAS
--
-- POURQUOI CETTE MIGRATION EXISTE
-- L'installation V5-6.2 du 2026-11-25 a échoué chez le client sur un seul test :
--   « allows a second, non-overlapping window for the same group and substitute »
--   409 au lieu de 201, objet cité par PostgreSQL : teacher_replacement_active_unique.
--
-- Trois réconciliations existaient déjà, et aucune ne l'a attrapée :
--   0002 : supprime CETTE règle, mais seulement si elle est un INDEX autonome
--          dans le schéma `public` ;
--   0003 : ne supprime que les objets dont les colonnes sont EXACTEMENT
--          (group_id, school, substitute_user_id) ;
--   0006 : élargit à un SOUS-ENSEMBLE de ces trois colonnes.
-- Une règle héritée qui est une CONTRAINTE, ou qui vit dans un autre schéma que
-- `public`, ou qui porte une colonne supplémentaire, survit donc aux trois — et
-- l'API continue de refuser une deuxième fenêtre légitime.
--
-- CE QUE FAIT CETTE MIGRATION
-- Pour CHAQUE table nommée teacher_replacements, dans TOUS les schémas non
-- système, elle supprime tout objet UNIQUE (index ou contrainte) qui :
--   1. contient group_id ET substitute_user_id parmi ses colonnes clés ;
--   2. ne contient AUCUNE borne de temps (starts_at / ends_at).
-- Le point 2 protège le garde-fou anti-doublon exact du lot V5-2, conservé.
--
-- Puis elle VÉRIFIE son résultat et lève une exception s'il reste quoi que ce
-- soit : l'installation s'arrête à l'étape 5 avec le schéma et le nom exact de
-- l'objet, au lieu d'échouer plus loin sur un test obscur.
--
-- Idempotente : rejouable sans erreur, sans effet si tout est déjà propre.

BEGIN;

DO $$
DECLARE
  relation record;
  r record;
  constraint_name text;
  dropped int := 0;
  kept text;
  remaining text;
  offenders text := '';
BEGIN
  FOR relation IN
    SELECT c.oid,
           quote_ident(n.nspname) || '.' || quote_ident(c.relname) AS qualified,
           n.nspname || '.' || c.relname AS label,
           n.nspname AS schema_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relname = 'teacher_replacements'
       AND c.relkind IN ('r', 'p')
       AND n.nspname NOT IN ('pg_catalog', 'information_schema')
     ORDER BY 1
  LOOP
    FOR r IN
      SELECT i.indexrelid AS index_oid,
             c.relname AS index_name,
             pg_get_indexdef(i.indexrelid) AS definition,
             (SELECT array_agg(a.attname::text)
                FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
                JOIN pg_attribute a
                  ON a.attrelid = i.indrelid
                 AND a.attnum = k.attnum
               WHERE k.attnum > 0
                 AND k.ord <= i.indnkeyatts) AS key_columns
        FROM pg_index i
        JOIN pg_class c ON c.oid = i.indexrelid
       WHERE i.indrelid = relation.oid
         AND i.indisunique
         AND i.indisprimary = false
    LOOP
      -- 1. La règle métier porte sur le couple (classe, remplaçant).
      CONTINUE WHEN NOT (coalesce(r.key_columns, '{}') @> ARRAY['group_id', 'substitute_user_id']::text[]);
      -- 2. Une borne de temps = anti-doublon exact du V5-2 : on n'y touche pas.
      CONTINUE WHEN (coalesce(r.key_columns, '{}') @> ARRAY['starts_at', 'ends_at']::text[]);
      CONTINUE WHEN r.definition LIKE '%starts_at%' OR r.definition LIKE '%ends_at%';

      SELECT con.conname INTO constraint_name
        FROM pg_constraint con
       WHERE con.conindid = r.index_oid
         AND con.contype IN ('u', 'x')
       LIMIT 1;

      IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', relation.qualified, constraint_name);
        RAISE NOTICE '0008 : contrainte héritée %.% supprimée. Les contrôles de chevauchement par fenêtre font foi.', relation.label, constraint_name;
      ELSE
        -- Un index se qualifie par SON schéma, pas par la table qui le porte.
        EXECUTE format('DROP INDEX %I.%I', relation.schema_name, r.index_name);
        RAISE NOTICE '0008 : index hérité %.% supprimé. Les contrôles de chevauchement par fenêtre font foi.', relation.label, r.index_name;
      END IF;
      dropped := dropped + 1;
    END LOOP;

    -- Rapport informatif par table.
    SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO kept
      FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
     WHERE i.indrelid = relation.oid AND i.indisunique;
    RAISE NOTICE '0008 : %. Index uniques restants : %.', relation.label, coalesce(kept, 'aucun');

    -- VÉRIFICATION : plus aucune règle héritée sur CETTE table.
    SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO remaining
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE i.indrelid = relation.oid
       AND i.indisunique
       AND i.indisprimary = false
       AND (SELECT array_agg(a.attname::text)
              FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
              JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
             WHERE k.attnum > 0 AND k.ord <= i.indnkeyatts) @> ARRAY['group_id', 'substitute_user_id']::text[]
       AND NOT ((SELECT array_agg(a.attname::text)
                   FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
                   JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
                  WHERE k.attnum > 0 AND k.ord <= i.indnkeyatts) @> ARRAY['starts_at', 'ends_at']::text[]);

    IF remaining IS NOT NULL THEN
      offenders := offenders || relation.label || ' → ' || remaining || ' ; ';
    END IF;
  END LOOP;

  IF offenders <> '' THEN
    RAISE EXCEPTION
      '0008 : règle(s) d''unicité héritée(s) toujours active(s) : %. Une deuxième fenêtre pour la même classe et le même remplaçant resterait refusée en 409.',
      offenders
      USING HINT = 'Signalez cette ligne : cet objet doit être ajouté à la liste des formes réconciliées.';
  END IF;

  RAISE NOTICE '0008 : % règle(s) héritée(s) supprimée(s) au total.', dropped;
END $$;

COMMIT;
