-- V5-6.3 — Annulation de 0008.
--
-- 0008 supprime une règle d'unicité HÉRITÉE dont la définition exacte variait
-- d'un poste à l'autre. On ne peut donc pas la recréer à l'identique, et ce
-- serait de toute façon un recul : cette règle rend l'API inutilisable
-- (deuxième fenêtre légitime refusée en 409).
--
-- L'annulation est donc volontairement SANS EFFET sur la base. Elle existe pour
-- que le mécanisme de retour arrière de l'installateur reste uniforme, et elle
-- ne prétend pas restaurer quoi que ce soit : aucun message trompeur.

BEGIN;

DO $$
BEGIN
  RAISE NOTICE '0008 (annulation) : sans effet. La règle héritée supprimée ne peut pas être recréée à l''identique, et ne doit pas l''être.';
END $$;

COMMIT;
