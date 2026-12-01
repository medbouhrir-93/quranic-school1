# Contribuer

Merci de vouloir corriger ou améliorer ce projet. Il est utilisé par une école
réelle, avec de vraies familles et de vraies écritures financières : deux règles
priment sur tout le reste — **ne rien perdre**, **ne rien inventer**.

---

## 1. Mettre le projet en route

```bash
git clone <url> && cd <dépôt>
npm ci
cp .env.example .env.local        # renseigner DATABASE_URL
npm run db:push                   # ou psql -f drizzle/0000_baseline.sql
npx vitest run                    # la suite doit être verte AVANT de commencer
npm run dev
```

---

## 2. La règle de travail

1. **Reproduire d'abord.** Un bogue se décrit par un test qui échoue. Si vous ne
   pouvez pas l'écrire, écrivez au moins les étapes exactes dans l'issue.
2. **Le calcul va dans `src/lib`.** Un composant React affiche ; il ne calcule
   pas et ne lit pas l'horloge. C'est ce qui rend le même chiffre vérifiable par
   un test et visible à l'écran.
3. **Une migration = deux fichiers** : `drizzle/00NN_v5_<nom>.sql` et son
   `.down.sql`. Elle doit être **rejouable**, **additive** de préférence, et son
   retour arrière doit refuser de détruire une donnée plutôt que de mentir.
4. **Rien n'est supprimé de force.** Une écriture financière s'annule (date,
   auteur, motif) et se rétablit ; les lignes restent.
5. **Les chiffres d'ESLint et de TypeScript font foi.** On corrige le code. On
   ne met pas `eslint-disable` pour faire passer une PR.
6. **Trois langues.** Toute chaîne visible passe par `t()`. Une nouvelle clé va
   dans `src/i18n/dict/*` avec le français **et** l'arabe.
7. **Ne jamais dégrader l'expérience des enfants.** Les écrans Otrojah sont
   utilisés par des enfants de 6 ans : lisibilité et patience avant effets.

---

## 3. Ce qu'on attend d'une PR

```bash
node_modules/.bin/tsc --noEmit     # doit afficher 0 erreur
npm run lint                       # doit afficher 0 erreur, 0 avertissement
npx vitest run                     # tout doit passer
```

Une PR qui ne passe pas ces trois commandes ne sera pas fusionnée — ce n'est pas
une question de style, c'est ce qui permet de dormir la nuit.

Dans la description :

- **le problème** (qui, quand, quoi) ;
- **la cause** (le fichier, la fonction) ;
- **ce que vous avez changé** et **ce que vous n'avez pas changé** ;
- **les tests ajoutés** et ce qu'ils empêchent de revenir.

---

## 4. Zones sensibles — demandez avant de refondre

| Zone | Pourquoi |
| --- | --- |
| `drizzle/` | une migration mal écrite se paie en données perdues |
| `src/lib/school-access.ts`, `student-access.ts` | périmètre de visibilité (élèves, classes, remplacements) |
| `src/lib/finance-cancellation.ts` | annulation/rétablissement des écritures |
| `src/lib/ahl-alquran/*` | règles pédagogiques Ahl Al-Quran (justifications, examens) |
| `scripts/installer_template_v6.py` | installeur client : migration, sauvegarde, restauration |

---

## 5. Bonnes premières contributions

- Traductions **arabe** et **anglais** plus naturelles (les clés existent déjà).
- Accessibilité : contrastes, navigation clavier, libellés ARIA.
- Tests supplémentaires sur des cas limites (mois sans données, élève sans
  classe, année scolaire incomplète).
- Documentation : un paragraphe manquant dans `docs/` vaut une fonctionnalité.

---

## 6. Sécurité

- Ne **jamais** committer `.env.local`, une sauvegarde de base, ni un export
  contenant des données d'élèves.
- Une faille ? Ouvrez une issue **sans détail exploitable**, ou écrivez à la
  direction de l'école ; n'ouvrez pas de PR publique qui la décrit.
