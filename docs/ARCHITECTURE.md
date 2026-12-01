# Architecture

Ce qui est ici, pourquoi, et où regarder avant de toucher quelque chose.

---

## Pile technique

| Couche | Choix | Pourquoi |
| --- | --- | --- |
| Framework | Next.js (App Router) | un seul serveur pour les pages et l'API |
| Langage | TypeScript strict | `npm run typecheck` doit rester à 0 |
| Base | PostgreSQL + Drizzle ORM | requêtes typées, migrations SQL lisibles |
| Style | Tailwind / CSS modules | pas de dépendance UI lourde |
| Tests | Vitest | unitaires sans base, intégration sur base jetable |

Neuf dépendances de production seulement : la contrainte est volontaire, chaque
ajout doit se justifier.

---

## Deux écoles, une installation

| École | Table d'ancrage | Public |
| --- | --- | --- |
| **Otrojah** | `classes`, `students` | enfants |
| **Ahl Al-Quran** | `aq_halaqas`, `aq_users` | adultes |

Les deux mondes se ressemblent (présences, finances, rapports) mais **ne partagent
pas leurs tables** : `aq_*` pour Ahl Al-Quran, les autres pour Otrojah. Une colonne
`school` existe là où une ligne peut appartenir à l'une ou l'autre (écritures
financières, par exemple). Toute requête qui mélange les deux est un défaut.

---

## Dossiers

```
src/
  app/            pages et routes API (App Router)
    api/          une route par ressource, méthodes GET/POST/PATCH/DELETE
  components/     composants partagés
  lib/            règles métier pures, testables sans base
drizzle/          0001…0019 : migrations montantes + *.down.sql
tests/
  unit/           aucune base : fonctions pures, validation, calculs
  integration/    base jetable reconstruite à chaque exécution
  benchmark/      mesure ignorée par défaut
scripts/          lint, export de la banque de questionnaires
docs/             installation, architecture, historique des lots
```

**La règle de partage** : une règle métier vit dans `src/lib/` et ne connaît ni
HTTP ni SQL. Une route `src/app/api/**/route.ts` fait trois choses — lire la
requête, vérifier les droits, appeler la règle. C'est ce qui permet de tester les
règles sans base, et de les réutiliser sur deux écrans.

---

## Droits

Trois rôles : `admin` (direction), `teacher`, `student` ; les parents accèdent par
le compte de leur enfant.

| Qui | Voit | Modifie |
| --- | --- | --- |
| Direction | les deux écoles | tout |
| Enseignant | ses classes et ses halaqas | ses élèves, ses présences, ses évaluations |
| Élève | sa classe, ses notes, ses questionnaires | ses réponses |
| Parent | la fiche de son enfant | rien |

Le contrôle est **toujours côté serveur** : l'interface masque, l'API refuse. Un
enseignant hors périmètre reçoit un `403`, jamais une liste vide qui laisserait
croire qu'il n'y a rien.

---

## Migrations

- Numérotées `0001` → `0019`, jamais modifiées après livraison : un correctif est
  une migration de plus.
- **Rejouables** : `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`,
  contraintes ajoutées après vérification.
- Chacune a son `*.down.sql`, qui **refuse** de s'exécuter s'il détruirait une
  donnée métier (il lève une exception explicite plutôt que de perdre une ligne).
- Une nouvelle colonne ajoutée côté base sans son champ côté API est un défaut
  silencieux : `resources.ts` liste les champs écrivables, il faut l'étendre aussi.

---

## Conventions

| Sujet | Convention |
| --- | --- |
| Nommage SQL | `snake_case`, tables au pluriel |
| Nommage TypeScript | `camelCase`, types en `PascalCase` |
| Erreurs API | `{ error: "…" }` + code HTTP juste (400, 403, 404, 409) |
| Dates | `timestamptz` en base, ISO 8601 sur le réseau |
| Argent | entiers en centimes, jamais de flottant |
| Textes visibles | français ; les messages d'erreur disent quoi faire, pas seulement ce qui a échoué |

---

## Ajouter une fonctionnalité

1. La règle dans `src/lib/`, avec ses tests unitaires (sans base).
2. Si la base change : une migration numérotée + son `down.sql` + le champ dans
   `resources.ts` et `types.ts`.
3. La route API, qui vérifie les droits avant tout le reste.
4. L'écran, qui n'invente aucune règle : il affiche ce que l'API renvoie.
5. Un test d'intégration qui prouve le cas nominal **et** le refus (403, 400, 409).
6. `npm run typecheck && npm run lint && npm test` avant de livrer.
