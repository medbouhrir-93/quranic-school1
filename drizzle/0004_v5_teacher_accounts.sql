-- V5-3.2 — Rattachement des enseignants à un compte utilisateur
--
-- POURQUOI CETTE MIGRATION
-- ------------------------
-- L'écran « Enseignants & employés » n'écrit qu'une ligne `staff`. Or les heures
-- (teacher_attendance.teacherId) et les remplacements sont indexés sur
-- users.id. Un enseignant ajouté depuis cet écran n'avait donc aucun compte :
-- il n'apparaissait ni dans « Présence des enseignants », ni dans la feuille
-- d'heures — alors que la paie, elle, pointe `teacher_payroll.otrojah_staff_id`
-- (staff.id) et continuait de fonctionner. C'est exactement l'asymétrie
-- constatée par l'école.
--
-- CE QUE FAIT CETTE MIGRATION (idempotente, rejouable)
-- 1. rattache les lignes `staff` à un compte `users` existant de même e-mail ;
-- 2. crée le compte manquant (rôle 'teacher') pour les enseignants qui n'en
--    ont pas et qui possèdent un e-mail exploitable.
--
-- Les comptes créés ici ne permettent PAS de se connecter : le mot de passe est
-- volontairement inutilisable (verifySchoolPassword() refuse une valeur sans
-- « sel:clé »). Ils servent d'identité pour les heures ; l'accès au portail
-- reste provisionné séparément. Aucune donnée existante n'est supprimée.

BEGIN;

-- 1. Lien par e-mail (insensible à la casse et aux espaces) ------------------
UPDATE staff s
SET user_id = u.id
FROM users u
WHERE s.user_id IS NULL
  AND btrim(coalesce(s.email, '')) <> ''
  AND lower(btrim(s.email)) = lower(u.email);

-- 2. Comptes manquants -------------------------------------------------------
WITH candidates AS (
  SELECT DISTINCT ON (lower(btrim(s.email)))
         s.id       AS staff_id,
         s.name     AS name,
         lower(btrim(s.email)) AS email,
         s.phone    AS phone
  FROM staff s
  WHERE s.user_id IS NULL
    AND lower(coalesce(s.role, '')) = 'teacher'
    AND btrim(coalesce(s.email, '')) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM users u WHERE lower(u.email) = lower(btrim(s.email))
    )
  ORDER BY lower(btrim(s.email)), s.id
), created AS (
  INSERT INTO users (name, email, password_hash, role, phone, language)
  SELECT c.name, c.email, 'unusable-' || md5(random()::text), 'teacher', c.phone, 'fr'
  FROM candidates c
  RETURNING id, lower(email) AS email
)
UPDATE staff s
SET user_id = c.id
FROM created c
WHERE s.user_id IS NULL
  AND lower(btrim(s.email)) = c.email;

-- 3. Rapport lisible dans la sortie de l'installateur ------------------------
DO $$
DECLARE
  total      integer;
  linked     integer;
  still_off  integer;
BEGIN
  SELECT count(*) INTO total FROM staff WHERE lower(coalesce(role, '')) = 'teacher';
  SELECT count(*) INTO linked FROM staff WHERE lower(coalesce(role, '')) = 'teacher' AND user_id IS NOT NULL;
  SELECT count(*) INTO still_off FROM staff WHERE lower(coalesce(role, '')) = 'teacher' AND user_id IS NULL;
  RAISE NOTICE '0004: %/% enseignants rattachés à un compte, % sans compte (e-mail manquant ou en conflit).',
    linked, total, still_off;
END $$;

COMMIT;
