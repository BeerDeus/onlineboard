# OnlineBoard — Passation entre sessions

Document de reprise pour une session Claude qui continue le projet sans contexte.
**Lire aussi `PLAN.md`** : feuille de route (§11), décisions (§10), identité visuelle (§8.4).

## État
- **Phases 0 → 7 terminées**, déployées et vérifiées (toutes les cases de `PLAN.md` §11 cochées).
- Suite : retours de l'utilisateur, activation d'App Check (ci-dessous).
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
    journal/      pages, aides de jeu, sections secretes, RichText
    items/        catalogue d'objets, inventaires
    combat/       tracker (etat combat/current)
    tools/        tables aleatoires, paquets/mains, macros, commandes du chat (runCommand)
    scenario/     graphe (api.ts, ScenarioQuick a la table) ; page dans pages/campaign/Scenario.tsx (React Flow, lazy)
    vision/       murs/portes/lumieres (WallLayer, VisionLayer dans board/), VisionEditor
    audio/        playlists + canaux `sound/{chid}` ; SoundPlayer (<audio>, heure serveur RTDB), SoundProvider, AudioPanel, SoundControl
    three/        3D (three.js, toujours en import dynamique) : models.ts (chargement/normalisation, vignettes), ModelViewer, Table3D (moteur imperatif de la vue 3D), TableView3D
    automation/   regions, declencheurs, scripts : AutomationRunner (leader Web Locks, cote MJ), sandbox.ts (QuickJS), RegionEditor, TriggerEditor ; page pages/campaign/Automation.tsx
    transfer/     export/import d'archive, duplication, modèles communautaires (TransferDialogs : Importer, Modèles, Publier)
    sessions/     planning (sessions, disponibilites, .ics), bandeau du hub, EndSessionDialog (chronique + XP) ; page pages/campaign/Chronicles.tsx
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
- Règles Firestore : garder les accès indexés (`i < list.size()`), sinon l'émulateur lève une exception Java et la requête reste bloquée.
- Ensembles dans les règles : `a.toSet().difference(b.toSet()).size() == 0` plutôt que `hasAll/hasAny`.
- Plateau Pixi : rendu à la demande (`BoardEngine.invalidate()`) ; toute nouvelle méthode publique met `dirty` automatiquement (enveloppe du constructeur).
- React Flow v13 : `onNodesChange` reçoit un `NodeChangeset` (`changes.applyTo(nodes)`), `fitView` attend un padding en `'56px'` (un nombre n'a pas l'effet d'une fraction), et une poignée sous un `clip-path` n'est pas cliquable.
- Abonnements partagés : `useSubscription(key, fn, { remember: true })` garde la dernière valeur entre montages (chat qui a besoin des tables).
- Tests de règles lancés contre les émulateurs de dev (`FIRESTORE_EMULATOR_HOST=… pnpm exec vitest run --root firebase/tests`) : 3 tests Storage échouent (projet différent), normal ; ils passent via `pnpm test:rules` en CI.
- Minuteurs dans des classes créées par `useMemo`/`useRef` : StrictMode monte/démonte deux fois. Exposer `start()`/`stop()` idempotents appelés dans l'effet (voir `SoundPlayer`).
- Sélecteurs Playwright `getByRole('button', { name: 'X' })` = sous-chaîne : un nouveau bouton peut casser d'anciens scénarios (ex. « Réglages du son » → renommé « Mon volume »). Utiliser `{ exact: true }`.
- Chromium headless autorise toujours l'autoplay : 10-audio simule un blocage via un script d'init (stub `HTMLMediaElement.play` jusqu'à un geste) ; un onglet en arrière-plan diffère `play()` → `bringToFront()`.
- Le plateau recadre la caméra à l'ouverture : attendre ~1 s avant de cliquer une porte/jeton par coordonnées (11-automation réessaie).
- Automatisation : rien ne se déclenche sans un onglet MJ ouvert sur la table ; un seul onglet exécute (verrou). Les déplacements faits par l'automatisation sont ignorés par la détection de régions (anti-boucle).
- QuickJS (`quickjs-emscripten`) est importé dynamiquement : ne pas l'importer statiquement depuis un module de la table.
- Les tests de règles lancés contre les émulateurs de dev **remplacent les règles** de l'émulateur : ensuite, recharger `firestore.rules` (`curl -X PUT …/emulator/v1/projects/onlineboard-6991f:securityRules` avec `{"rules":{"files":[{"name":"firestore.rules","content":…}]}}`), sinon les écritures de l'appli restent bloquées sans erreur.
- Jeton déposé sur la carte : il est sélectionné à l'accusé de réception du serveur (après l'instantané local) ; en e2e, attendre cette sélection avant de cliquer un autre jeton.
- Vue 3D : `window.__table3d` (émulateurs) expose `debug()`, `screenOf(x, y, altitude)` et `screenPosition(id)` pour cliquer dans la scène. Chat : `/r 1d20+4 # Libellé` (le libellé suit `#`).
- PWA : le service worker n’est enregistré qu’en production hors émulateurs ; pour le tester : `pnpm --filter web build`, `vite preview --port 4173` puis `E2E_PREVIEW=http://localhost:4173 node tests/e2e/13-mobile.cjs`. Changer le nom des caches (`ob-shell-v1`) si la stratégie change.
- Import/export : logique pure dans `packages/engine/src/transfer.ts` (format, manifeste de fichiers, préparation des documents). Toute nouvelle collection de campagne doit être ajoutée à `ARCHIVE_COLLECTIONS` (et à la purge). Les règles de type `request.resource == null` cassent les lectures en liste : séparer `read` et `write`.
- Accessibilité : `node tests/e2e/15-a11y.cjs` doit rester à 0 violation bloquante ; texte sur fond vermillon plein = `bg-wax-600` (pas `wax-500`, contraste insuffisant) ; `text-night-500` réservé au décor (jamais pour du texte).
- Sessions : logique pure dans `packages/engine/src/sessions.ts` (.ics, rappels, brouillon de chronique, XP). L'XP va dans le champ d'id `xp` (`XP_FIELD_ID`). `finishSession` enchaîne chronique, XP puis `endSession` ; le compte à rebours (`campaign.session.scheduledAt`) est resynchronisé sur la prochaine session prévue.
- Une classe `sr-only` combinée à `w-full` (ou autre largeur) est écrasée : la légende déborde et la page défile horizontalement. `cn()` ne fusionne pas les classes Tailwind.
- Audit axe réutilisable dans tout scénario : `audit(page, libellé, résultats)` + `assertA11y(résultats)` depuis `tests/e2e/lib.cjs`.
- Vite dev : après un arrêt brutal, supprimer `apps/web/node_modules/.vite/lock/*` avant de relancer.
- Ne jamais `rm` avec un joker sur un chemin relatif (refusé par l'outil) : écraser plutôt.

## Déploiement (automatique sur push)
- `CI` : lint, typecheck, tests, tests de règles, build.
- `Deploy web (Hostinger)` : build → commit bot dans `/www`.
- `Deploy Firebase` : règles + index (déclenché si `firebase/**` change).
- Vérifier : `gh api "repos/BeerDeus/onlineboard/actions/runs?per_page=5&head_sha=$(git rev-parse HEAD)"`.

## App Check (désactivé par défaut)
1. Console Google Cloud : créer une clé **reCAPTCHA Enterprise** (site web, domaine `jdr.manaorbit.app`).
2. Console Firebase → App Check → application web : fournisseur reCAPTCHA Enterprise avec cette clé.
3. GitHub → Settings → Variables (Actions) : `VITE_APPCHECK_SITE_KEY` = la clé de site ; relancer « Deploy web ».
4. Surveiller les métriques App Check (requêtes vérifiées / non vérifiées) quelques jours, puis **Enforce** pour Firestore, Storage et Realtime Database.
En local et avec les émulateurs, App Check n’est jamais initialisé.
