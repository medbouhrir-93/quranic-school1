# Installation

Application Next.js + PostgreSQL. Compte une dizaine de minutes la première fois.

---

## 1. Ce qu'il faut

| Outil | Version | Vérifier |
| --- | --- | --- |
| Node.js | 20 ou 22 | `node -v` |
| PostgreSQL | 16 ou 17 | `psql --version` |
| Git | facultatif, pour cloner | `git --version` |

## 2. Récupérer le code

```bash
git clone https://github.com/medbouhrir-93/quranic-school.git
cd quranic-school
```

## 3. Dépendances

```bash
npm ci
```

## 4. Base de données

```bash
createdb quranic_school
```

Puis applique les migrations **dans l'ordre**, elles sont toutes rejouables :

```bash
for f in drizzle/000*_v5_*.sql; do
  case "$f" in *.down.sql) continue;; esac
  psql -d quranic_school -f "$f"
done
```

Sous PowerShell :

```powershell
Get-ChildItem drizzle\000*_v5_*.sql |
  Where-Object { $_.Name -notlike "*.down.sql" } |
  Sort-Object Name |
  ForEach-Object { psql -d quranic_school -f $_.FullName }
```

Chaque migration a son `*.down.sql` : c'est le chemin de retour, il ne supprime
jamais de données métier.

## 5. Configuration

```bash
cp .env.example .env.local
```

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | adresse PostgreSQL complète |
| `AUTH_SECRET` | clé de signature des sessions (32 caractères minimum) |
| `REPLACEMENT_CRON_SECRET` | protège la tâche planifiée des remplacements |
| `QURAN_QUIZ_ENABLED` | `false` ferme entièrement les questionnaires de Tajwid |

Aucune de ces valeurs n'est versionnée. `.env.local` et `.env.test` sont ignorés
par Git — ne les ajoute jamais à la main.

## 6. Lancer

```bash
npm run dev      # http://localhost:3000
```

Production :

```bash
npm run build
npm start
```

## 7. Créer le premier compte de direction

Le premier utilisateur doit être créé directement en base (il n'existe pas
d'inscription publique — c'est voulu) :

```sql
INSERT INTO users (email, name, role, password_hash)
VALUES ('direction@exemple.org', 'Direction', 'admin', '<empreinte>');
```

L'empreinte se calcule avec le même algorithme que `src/lib/auth.ts`
(`npm run hash -- "mon-mot-de-passe"` si le script est présent). Une fois
connecté, tout se fait depuis l'interface : enseignants, classes, élèves.

---

## 8. Vérifier que tout va bien

```bash
npm run typecheck   # TypeScript, 0 erreur attendue
npm run lint        # ESLint, 0 problème attendu
npm test            # suite complète (786 tests)
```

Les tests d'intégration ont besoin d'une base **dont le nom finit par `_test`** —
le harnais refuse toute autre cible pour ne jamais effacer une vraie base :

```bash
createdb arena_v5_test
# .env.test → DATABASE_URL=postgres://postgres@127.0.0.1:5432/arena_v5_test
npm run test:integration
```

---

## Problèmes fréquents

| Symptôme | Cause | Solution |
| --- | --- | --- |
| `password authentication failed` | mot de passe absent de `DATABASE_URL` | encode-le dans l'URL : `postgres://user:motdepasse@hote:5432/base` |
| `relation "…" does not exist` | migrations non appliquées | refais l'étape 4, dans l'ordre |
| `PowerShell refuse npm` | stratégie d'exécution Windows | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Port 3000 occupé | une autre instance tourne | `npm run dev -- -p 3001` |
| Tests d'intégration en échec sur la première migration | base de test sale | `dropdb arena_v5_test && createdb arena_v5_test` |
