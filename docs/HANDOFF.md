# OnlineBoard — Passation entre sessions

Document de reprise pour une session Claude qui continue le projet sans contexte.
**Lire aussi `PLAN.md`** : feuille de route (§11), décisions (§10), identité visuelle (§8.4).

## État
- Phases 0 → 3 terminées, déployées et vérifiées (voir cases cochées dans `PLAN.md`).
- Prochaine : **Phase 4**, puis 5, 6, 7.
- Production : https://jdr.manaorbit.app

## Règles de travail (impératives)
- **Branche unique** : `claude/optimistic-galileo-l6optj`. C'est la branche par défaut du dépôt **et** celle que Hostinger déploie. Toujours `git pull --rebase` avant de pousser (un bot y commit le build dans `/www`).
- Langue de l'interface et des messages : **français**. Commentaires de code en français sans accents.
- Pas de Cloud Functions sans nécessité absolue : le compte de service n'a que *Firebase Admin* + *Service Usage Admin* (pas les rôles Functions / Cloud Build / Artifact Registry). Préférer règles Firestore + client.
- Toute nouvelle collection = règles Firestore/Storage **et** tests dans `firebase/tests/` (émulateurs).
- Design : respecter l'identité « table de cartographe » (classes `.panel`, `.panel-ornate`, `.cut-sm`, `.label-mono`, `.rule-double`, `.hatch`, `.hex`, tokens `night/vellum/wax/verdigris/lapis/ochre/crimson`, polices Fraunces / Instrument Sans / IBM Plex Mono). Pas d'arrondis.
- Pousser après chaque sous-phase terminée et verte (CI + Deploy Firebase + Deploy web).
- L'utilisateur fera ses propres tests à la fin : ne pas l'attendre, ne pas poser de questions bloquantes ; choisir l'option la plus raisonnable et la noter dans `PLAN.md`.

## Architecture
```
apps/web/src
  app/            routeur (table plein écran /play/:cid chargée à la demande), AppLayout
  board/          moteur PixiJS impératif (BoardEngine, TokenSprite, textures)
  features/
    auth/ campaigns/ invites/ session/ assets/ command/
    table/        TablePage + panneaux (chat, scènes, jetons, fiches, joueurs), realtime.ts (RTDB)
    rules/        éditeur du système de règles
    characters/   fiche (CharacterSheet), API, portraits
  pages/campaign/ pages du hub (rail numéroté)
  ui/             design system
packages/engine   logique pure testée : dés, grille, système de règles, modèles
packages/shared   types Firestore + constantes
firebase/         firestore.rules, storage.rules, database.rules.json, index, tests
tests/e2e/        scénarios Playwright multi-navigateurs (voir README)
```
- Temps réel : Realtime DB protégée par une **clé par campagne** (`campaigns/{cid}/secrets/rtdb`, lisible par les membres) — voir `features/table/realtime.ts` et `database.rules.json`.
- Lecture restreinte côté joueurs : toujours aligner la requête sur la règle (`where('hidden','==',false)`, `array-contains-any ['*', uid]`…).

## Commandes
```bash
pnpm install
pnpm lint            # Biome (pnpm exec biome check --write . pour corriger)
pnpm typecheck
pnpm test            # unitaires (engine, shared, web)
pnpm test:rules      # règles Firestore/RTDB/Storage sur émulateurs (Java requis, présent)
pnpm build
```
E2E : voir `tests/e2e/README.md` (Playwright préinstallé, `require('playwright')`).
Avant `pnpm test:rules`, arrêter tout émulateur déjà lancé (ports partagés).

## Pièges connus
- Biome reformate : relancer `pnpm exec biome check --write .` avant de committer.
- Glisser-déposer HTML5 : Playwright `locator.dragTo()` fonctionne avec Chromium.
- Clics rapides sur des compteurs : garder une valeur locale optimiste (voir `ResourceBlock`).
- Règles Firestore : utiliser `data.get('champ', defaut)` pour les champs ajoutés après coup.
- Ne jamais `rm` avec un joker sur un chemin relatif (refusé par l'outil) : écraser plutôt.

## Déploiement (automatique sur push)
- `CI` : lint, typecheck, tests, tests de règles, build.
- `Deploy web (Hostinger)` : build → commit bot dans `/www`.
- `Deploy Firebase` : règles + index (déclenché si `firebase/**` change).
- Vérifier : `gh api "repos/BeerDeus/onlineboard/actions/runs?per_page=5&head_sha=$(git rev-parse HEAD)"`.
