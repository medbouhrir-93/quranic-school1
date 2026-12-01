# École coranique — gestion complète

Application web de gestion d'une école coranique : élèves, classes et halaqas,
présences, mémorisation, évaluations de récitation, finances, bulletins, rapports
et journal d'audit.

Deux écoles cohabitent dans la même installation :

| École | Public | Ce qu'elle gère |
| --- | --- | --- |
| **Otrojah** | enfants | classes, planning hebdomadaire, jeux éducatifs, bulletins aux familles |
| **Ahl Al-Quran** | adultes | halaqas, tâches, progression, présences, finances propres |

---

## Démarrer

```bash
npm ci                     # dépendances
createdb quranic_school    # base PostgreSQL 16 ou 17
cp .env.example .env.local # puis renseigner DATABASE_URL et AUTH_SECRET
npm run dev                # http://localhost:3000
```

Les migrations sont à appliquer une fois — la marche à suivre complète, y compris
le premier compte de direction, est dans **[`docs/INSTALLATION.md`](docs/INSTALLATION.md)**.

---

## Ce que fait le logiciel

**Otrojah (enfants)** — inscriptions et réinscriptions, import Excel d'une liste de
rentrée, classes et emploi du temps, présences avec justification et pièce jointe,
mémorisation Hifz / Muraja'a en plan hebdomadaire (semaine du vendredi), évaluation
de la récitation dans Quran Studio, questionnaires de Tajwid (vrai/faux,
association, examen chronométré), bulletins et rapports aux familles, dossier
complet d'un élève en une page.

**Ahl Al-Quran (adultes)** — halaqas et enseignants multiples, tâches et
progression, présences et justificatifs, programme de Tajwid en quatre niveaux,
questionnaires imposés à une halaqa, un élève nommé ou toute l'école.

**Les deux** — finances avec validation, correction, annulation et rétablissement
des écritures, justificatifs, rapport mensuel, feuille d'heures des enseignants,
remplacements de titulaire, années scolaires, journal d'audit de chaque action.

---

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev` | développement |
| `npm run build` / `npm start` | production |
| `npm test` | suite complète (786 tests) |
| `npm run test:unit` / `test:integration` | une moitié à la fois |
| `npm run typecheck` | TypeScript, 0 erreur attendue |
| `npm run lint` | ESLint, 0 problème attendu |

Les tests d'intégration reconstruisent une base jetable : son nom doit finir par
`_test`, sinon le harnais refuse de démarrer (garde-fou volontaire).

---

## Organisation

```
src/app/       pages et routes API
src/lib/       règles métier pures (testables sans base)
src/components écrans et composants partagés
drizzle/       migrations 0001 → 0019, chacune avec son *.down.sql
tests/         unit/, integration/, benchmark/
docs/          installation · architecture · historique des lots
```

Le détail des choix techniques, des droits et des conventions est dans
**[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)**.

---

## Documentation

| Fichier | Contenu |
| --- | --- |
| [`docs/INSTALLATION.md`](docs/INSTALLATION.md) | installation, configuration, dépannage |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | pile, dossiers, droits, migrations, conventions |
| [`docs/HISTORIQUE-DES-LOTS.md`](docs/HISTORIQUE-DES-LOTS.md) | les 53 lots livrés, une ligne chacun |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | comment proposer une modification |

---

## Licence

MIT — voir [`LICENSE`](LICENSE).
