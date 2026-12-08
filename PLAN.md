# OnlineBoard — Plan d'action

> Plateforme web de JDR en ligne : le MJ construit son univers (règles, cartes, personnages, scénarios, assets 2D/3D), les joueurs rejoignent et jouent selon ces règles, en temps réel.
>
> Production : `https://jdr.manaorbit.app` · Firebase : `onlineboard-6991f` · Repo : `BeerDeus/onlineboard`

---

## 0. Décision techno : Node.js ou HTML/PHP ?

**Ni l'un ni l'autre côté serveur.** Le site sera une **SPA statique** (HTML/JS/CSS) :

| Rôle | Techno | Où ça tourne |
|---|---|---|
| Build (compilation TS → JS) | Node.js + Vite | GitHub Actions uniquement |
| Hébergement du front | Fichiers statiques + `.htaccess` | Hostinger (n'importe quel plan, même mutualisé) |
| Auth, BDD, temps réel, fichiers | Firebase (Auth, Firestore, Realtime DB, Storage) | Google Cloud |
| Logique serveur de confiance | Cloud Functions (Node 22) | Google Cloud |

- Hostinger n'a **pas besoin de Node.js** ni de PHP : il sert des fichiers statiques.
- **Flux réel** : Hostinger déploie la racine de la branche par défaut du repo. Le `.htaccess` racine réécrit toute requête vers `/www`. Le workflow `deploy-web` compile la SPA et commit le résultat dans `/www` (commit bot `[skip ci]`). Le code source n'est donc jamais servi.

---

## 1. Stack technique

### Front
| Besoin | Choix | Pourquoi |
|---|---|---|
| Framework | **React 19 + TypeScript 6 + Vite 8** | Écosystème le plus riche (2D, 3D, éditeurs, dnd) |
| Routing | React Router | Standard |
| State global | Zustand | Léger, compatible moteur canvas hors React |
| UI kit | Tailwind CSS v4 + primitives Radix + design system maison | Identité propre (voir §8.4) |
| Icônes | lucide-react + game-icons (SVG libres) | |
| Plateau 2D | **PixiJS v8** (moteur impératif, hors arbre React) | WebGL, perf sur grosses maps, filtres (lumière, brouillard) |
| 3D | three.js + @react-three/fiber + drei | glTF/GLB, OBJ, FBX, STL |
| Éditeur riche | TipTap | Journal, handouts, notes, mentions `@PNJ` |
| Drag & drop UI | dnd-kit | Builder de fiches, inventaires, listes |
| Graphe scénario | React Flow | Arborescence chapitres/scènes |
| Dés 3D | @3d-dice/dice-box | Visuel ; le calcul reste dans notre moteur |
| Sandbox scripts | quickjs-emscripten dans un Web Worker | Scripts MJ isolés, timeout, aucune fuite DOM/réseau |
| Validation | Zod (schémas partagés front/functions) | |
| i18n | i18next (FR d'abord, EN prêt) | |

### Back (Firebase)
| Service | Usage |
|---|---|
| **Auth** | Google Sign-In (popup) ; profils dans Firestore |
| **Firestore** (`eur3` multi-région Europe) | Données persistantes : campagnes, règles, acteurs, scènes, journal, chat |
| **Realtime Database** (`europe-west1`) | Éphémère haute fréquence : présence, curseurs, drag de tokens, pings, "X écrit…" |
| **Storage** | Images, cartes, modèles 3D, audio, PDF |
| **Cloud Functions v2** | Invitations, nettoyage fichiers, quotas, jets "de confiance", export/import |
| **App Check** (reCAPTCHA Enterprise) | Anti-abus (phase 7) |

### Outillage
- Monorepo **pnpm workspaces**
- Vitest (unit), `@firebase/rules-unit-testing` + Emulator Suite (règles de sécurité), Playwright (e2e)
- Biome (lint + format) + typecheck en CI

---

## 2. Structure du dépôt

```
onlineboard/
├─ apps/
│  └─ web/                    # SPA React
│     ├─ public/.htaccess     # rewrite SPA → index.html, cache, headers sécu
│     └─ src/
│        ├─ app/              # routes, layouts, providers
│        ├─ features/         # auth, campaigns, assets, scenes, actors, rules, journal, chat, audio, combat, scenario
│        ├─ board/            # moteur PixiJS (impératif) + bridge React
│        ├─ three/            # viewer & scènes 3D
│        ├─ lib/firebase/     # init, converters typés, hooks temps réel
│        └─ ui/               # design system
├─ packages/
│  ├─ engine/                 # moteur de règles PUR (dés, formules, effets) – testable, partagé front/functions
│  └─ shared/                 # types + schémas Zod
├─ functions/                 # Cloud Functions
├─ firebase/
│  ├─ firestore.rules
│  ├─ firestore.indexes.json
│  ├─ database.rules.json
│  └─ storage.rules
├─ firebase.json · .firebaserc
└─ .github/workflows/
   ├─ ci.yml                  # lint, typecheck, tests, tests de règles (émulateurs)
   ├─ deploy-web.yml          # build → branche `deploy` (Hostinger)
   ├─ deploy-firebase.yml     # rules, indexes, functions (FIREBASE_SERVICE_ACCOUNT)
   └─ bootstrap-firebase.yml  # one-shot manuel : APIs, BDD, domaines autorisés
```

---

## 3. Infra & déploiement

### 3.1 Bootstrap Firebase (workflow manuel `workflow_dispatch`, via `FIREBASE_SERVICE_ACCOUNT`)
1. Activer les APIs : Firestore, Firebase Rules, Identity Toolkit, Realtime DB, Storage, Cloud Functions, Cloud Build, Artifact Registry, Eventarc.
2. Créer la base Firestore `(default)` en `eur3` (⚠️ localisation **définitive**).
3. Créer l'instance Realtime DB `europe-west1`.
4. Ajouter `board.manaorbit.app` aux **domaines autorisés** Auth (Identity Toolkit Admin API `config.authorizedDomains`).
5. Déployer règles + index.

### 3.2 Étapes manuelles (console Firebase, 2 min)
- [ ] **Auth → Sign-in method → Google → Activer** (crée le client OAuth automatiquement ; non automatisable proprement).
- [ ] **Passer en plan Blaze** si Storage/Functions sur Firebase (voir §10) + **alerte budget** (ex. 5 €/mois).
- [ ] Vérifier les rôles du compte de service : `Firebase Admin`, `Cloud Functions Admin`, `Service Account User`, `Service Usage Admin`.

### 3.3 Hostinger (en place)
- Plan Business, site `jdr.manaorbit.app` lié au repo public, auto-deploy de la branche par défaut.
- `.htaccess` racine → `/www` ; `www/.htaccess` (copié depuis `apps/web/public`) : fallback SPA, cache 1 an sur les assets hashés, `no-cache` sur `index.html`, en-têtes de sécurité.

### 3.4 Clé API Firebase
- Publique par design (sécurité = règles). Restreindre dans Google Cloud Console : referrers HTTP `board.manaorbit.app/*`, `localhost:*`, `*.web.app/*`.

### 3.5 Optionnel : previews de PR
- Firebase Hosting **preview channels** (gratuit) : chaque PR → URL temporaire `onlineboard-6991f--pr-12-xxxx.web.app`. Prod reste sur Hostinger.

---

## 4. Modèle de données

### 4.1 Firestore
```
users/{uid}                                  profil : displayName, avatar, prefs (thème, langue, dés)
invites/{code}                               campaignId, role, expiresAt, maxUses, uses

campaigns/{cid}                              name, cover, ownerId, systemId, settings, status (prep|live|archived)
  members/{uid}                              role (gm|cogm|player|spectator), characterIds[], color, joinedAt
  systems/{sysId}                            ruleset complet (voir §6) — versionné
  actors/{aid}                               PJ/PNJ/créatures : type, data (selon ruleset), ownerIds[], visibility
    secret/gm                                champs MJ-only (notes, vraies stats cachées)
  items/{iid}                                objets, sorts, capacités (types définis par le ruleset)
  scenes/{sid}                               carte : background, grid, dimensions, layers, lighting, fog, audio, mode (2d|3d)
    tokens/{tid}                             x, y, z?, rotation, size, actorId, layer, hidden, bars, conditions
    walls/{wid}                              segments, type (mur|porte|fenêtre), état porte
    lights/{lid}
    drawings/{did}
    regions/{rid}                            zones déclencheurs (triggers scénario)
  journal/{jid}                              pages riches, dossiers, permissions par joueur, sections révélables
  scenario/{nodeId}                          nœuds du scénario (chapitre/scène narrative) + liens
  rollTables/{tid} · decks/{did}             tables aléatoires, paquets de cartes
  macros/{mid}                               macros/scripts (owner, scope)
  playlists/{pid}                            audio
  combats/{cbid}                             initiative, tour, round, combattants
  chat/{mid}                                 messages, jets (résultat détaillé), whispers (to[]), type
  assets/{assetId}                           métadonnées fichiers : path, type, mime, size, w/h, thumbPath, tags, folder
  sessions/{sessId}                          date planifiée, présences, résumé, XP distribuée
```

### 4.2 Realtime Database (éphémère)
```
presence/{cid}/{uid}         online, sceneId, lastSeen (onDisconnect)
live/{sceneId}/cursors/{uid} x, y (throttle 20 Hz)
live/{sceneId}/drag/{tid}    position pendant un drag → commit Firestore au drop
live/{sceneId}/pings/{id}    ping/pointeur MJ (TTL court)
live/{cid}/typing/{uid}
live/{cid}/view              "forcer la vue" du MJ (scène + caméra)
```

### 4.3 Storage
```
campaigns/{cid}/assets/{assetId}/{original|thumb|web}.{ext}
users/{uid}/avatar.webp
```

### 4.4 Permissions
- **Rôles campagne** : `gm` (tout), `cogm` (tout sauf supprimer campagne/gérer membres), `player`, `spectator` (lecture seule de ce qui est visible).
- **Niveau par entité** (acteur, journal, item…) : `none | limited (nom+image) | observer | owner`, par défaut + par joueur.
- Firestore ne filtre pas les champs → **ce qui est secret va dans un sous-doc `secret/`** lisible MJ seul.
- Requêtes joueurs alignées sur les règles : `where('visibleTo', 'array-contains-any', [uid, '*'])`.
- Rôle vérifié dans les règles via `get(/campaigns/$(cid)/members/$(request.auth.uid))` (pas de custom claims : multi-campagnes).
- Storage rules : cross-service `firestore.get()` pour vérifier l'appartenance ; limites taille/MIME.

---

## 5. Fonctionnalités MJ

### 5.1 Campagnes
- Création guidée (nom, couverture, système de règles : modèle ou vierge).
- Invitation par **lien** ou **code** (expiration, nb d'utilisations, rôle attribué).
- Gestion membres, co-MJ, transfert de propriété.
- **Mode Préparation / Mode Jeu** : en prépa, les joueurs voient une salle d'attente ; le MJ édite tout librement.
- Dupliquer / archiver / exporter (JSON + assets zip) / importer.

### 5.2 Bibliothèque d'assets
- Upload **drag & drop** multi-fichiers, barre de progression, reprise.
- Types : images (PNG/JPG/WebP/GIF/AVIF/SVG), vidéos (WebM/MP4 pour cartes animées), **3D (GLB/glTF, OBJ, FBX, STL)**, audio (MP3/OGG/WAV), PDF.
- Traitement client : conversion **WebP**, redimensionnement (max 8192 px), **miniatures**, aperçu 3D (rendu de vignette auto).
- Dossiers, tags, recherche, filtres type, favoris, détection doublons (hash).
- Quota par campagne affiché (jauge).
- Glisser un asset → sur la carte (token/décor), dans le journal, dans le chat, sur une fiche.

### 5.3 Système de règles (cf. §6)

### 5.4 Acteurs (PJ, PNJ, créatures)
- Fiche générée par le ruleset, éditeur de layout.
- Bestiaire / annuaire PNJ avec dossiers, tags, recherche.
- Génération rapide de PNJ (tables aléatoires : noms, traits).
- Token par défaut (image, taille, barres, vision, aura).
- Attribution d'un PJ à un joueur (owner).

### 5.5 Scènes / cartes
- Fond : image, vidéo, tuiles, couleur ; **mode 2D ou 3D**.
- Grille carrée / hexagonale (pointe/plat) / aucune ; taille, unité (m, ft, cases), alignement assisté.
- **Calques** : fond, décor, tokens, MJ (invisible joueurs), dessins, effets.
- Murs & portes (dessin au clic, portes ouvrables, verrouillées, secrètes).
- **Brouillard de guerre** : manuel (pinceau/rectangle) + **vision dynamique** (lignes de vue depuis tokens).
- Éclairage dynamique (sources, rayons, couleur, animation torche).
- Outils : mesure, gabarits de zone (cône, cercle, ligne, carré), dessin, texte, ping, "forcer la vue".
- Régions-déclencheurs (entrée d'un token → script/action).
- Navigation scènes en 1 clic (vignettes), pré-chargement.

### 5.6 Scénario
- **Graphe scénario** (React Flow) : chapitres → scènes narratives → embranchements.
- Chaque nœud regroupe : carte, PNJ présents, handouts, playlist, notes MJ, rencontres, conditions.
- Bouton **« Lancer cette scène »** : active carte + musique + révèle handouts en un geste.
- Quêtes / objectifs visibles joueurs, timeline, horloges de progression.
- Notes MJ épinglables à l'écran (écran du MJ).

### 5.7 Journal & handouts
- Pages riches (TipTap) : images, liens `@acteur`, `@scène`, boutons de jet inline `[[1d20+@for]]`.
- Permissions par joueur, **sections secrètes révélables** progressivement.
- « Montrer aux joueurs » (pop-up plein écran image/texte).

### 5.8 Combat
- Tracker d'initiative (formule du ruleset), tours/rounds, durées d'effets auto-décrémentées.
- Ajout auto depuis les tokens sélectionnés, ennemis cachés, PV de groupe.

### 5.9 Audio
- Playlists (ambiance en boucle, effets), volumes par piste, fondus, synchro chez tous les joueurs ; volume local côté joueur.

### 5.10 Outils divers
- Tables aléatoires (pondérées, imbriquées), **paquets de cartes** (piocher, défausser, main privée).
- Macros & hotbar.
- Jets cachés (MJ seul), jets aveugles.

---

## 6. Moteur de règles (cœur de la personnalisation)

Package `packages/engine`, pur TypeScript, 100 % testé, exécuté côté client (et côté Functions pour les jets de confiance).

### 6.1 Ruleset = document JSON versionné
- **Attributs** : nombre, texte, booléen, liste, ressource (valeur/max), dé, référence.
- **Dérivés** : formules `floor((@for - 10) / 2)`, conditions `if(@niveau >= 5, 3, 2)`.
- **Collections** : compétences, sorts, inventaire, capacités — types d'objets définis par le MJ avec leurs propres champs.
- **Ressources** : PV, mana, munitions… avec règles de reset (repos, tour, scène).
- **États/conditions** : icône, effets (modificateurs), durée.
- **Effets actifs** : `+2 @def tant que "Bouclier" équipé`.
- **Progression** : XP, niveaux, paliers débloquant capacités.
- **Combat** : formule d'initiative, actions/tour.
- **Création de personnage** : assistant à étapes (origine, classe, répartition points / achat / tirage, choix dans des listes), **contraintes validées** (budget, min/max, prérequis).

### 6.2 Langage de dés
`1d20+@for.mod` · `4d6kh3` (garder meilleurs) · `2d20kl1` · `3d6!` (explosif) · `10d10>=7` (pool de succès) · `1d100<=@competence` (sous seuil) · `d%` · `dF` (fudge) · `r<2` (relance) · `cs>=19` (critique) · groupes `{1d6,1d8}kh1`.
- Résultat détaillé (chaque dé, gardés/barrés) + **templates d'affichage** (réussite, échec, critique, degrés de réussite).

### 6.3 Trois niveaux d'automatisation
| Niveau | Pour qui | Quoi |
|---|---|---|
| **N1 – Formules** | Tous | Champs calculés, boutons de jet dans les fiches |
| **N2 – Déclencheurs visuels** | MJ sans code | « Quand [événement] si [condition] alors [actions] » : token entre une région, PV ≤ 0, début de tour, jet critique… → révéler handout, jouer son, appliquer état, changer scène, envoyer message |
| **N3 – Scripts JS** | MJ avancé | Sandbox QuickJS (Worker, timeout, quotas) avec API `ctx.actor`, `ctx.roll()`, `ctx.chat()`, `ctx.scene`, `ctx.ui.prompt()` |

### 6.4 Éditeur de fiches (no-code)
- Builder drag & drop : onglets, colonnes, champs, barres, tableaux, boutons de jet, images, texte riche, listes d'items.
- Layouts distincts PJ / PNJ / créature / objet.
- Aperçu en direct avec données de test.

### 6.5 Modèles fournis (génériques, libres de droits)
- Vierge · d20 générique · d100 (pourcentage) · Pool de d6 · Pool de d10 · Narratif léger (2d6).

---

## 7. Fonctionnalités Joueur
- Connexion Google en 1 clic, rejoindre via lien.
- **Assistant de création de personnage** piloté par le ruleset (impossible de créer un perso invalide).
- Fiche interactive : clic sur une stat = jet ; inventaire drag & drop ; états visibles.
- Plateau : voir à travers le brouillard/vision, déplacer **ses** tokens, mesurer, pinger, dessiner (si autorisé).
- Chat : messages, émotes, whispers, jets avec dés 3D, historique.
- Journal personnel + handouts reçus + notes partagées du groupe.
- Barre rapide (hotbar) avec ses macros/jets favoris.
- **Vue mobile** dédiée : fiche + dés + chat + carte (pinch-zoom).

---

## 8. UI / UX

### 8.1 Écrans
1. **Landing / login** (Google).
2. **Tableau de bord** : mes campagnes (MJ / joueur), prochaines sessions, invitations, « Créer une campagne ».
3. **Hub campagne** : aperçu, membres, sessions, accès rapide prépa / table.
4. **Ateliers MJ** (mode Prépa) : Règles · Acteurs · Scènes · Scénario · Journal · Bibliothèque · Audio · Tables & Decks.
5. **Table de jeu** (VTT).

### 8.2 Layout de la Table
```
┌──────────────────────────────────────────────────────────────┐
│ Campagne ▸ Scène ▾        ● ● ● joueurs présents    [Prépa/Live] │
├───┬──────────────────────────────────────────────┬───────────┤
│ O │                                              │ Chat/Dés  │
│ u │                                              │ Acteurs   │
│ t │              CANEVAS (2D / 3D)               │ Journal   │
│ i │                                              │ Combat    │
│ l │                                              │ Audio(MJ) │
│ s │                                              │ Scènes(MJ)│
├───┴──────────────────────────────────────────────┴───────────┤
│ Hotbar macros / jets rapides        Carte perso rapide (PV…) │
└──────────────────────────────────────────────────────────────┘
Fiches = fenêtres flottantes déplaçables/redimensionnables, multiples.
```

### 8.3 Principes
- **Glisser-déposer partout** : asset → carte, acteur → carte, item → fiche, fichier OS → bibliothèque.
- **Palette de commandes `Ctrl+K`** : chercher/ouvrir n'importe quoi, lancer une action.
- Clic droit contextuel sur tout (token, mur, asset, message).
- Raccourcis clavier + aide `?`.
- **Undo/Redo** (pattern commande) sur l'éditeur de scène et le builder.
- **Autosave** + indicateur d'état (sauvegardé / en cours / hors ligne).
- Mises à jour **optimistes** ; squelettes de chargement ; états vides avec CTA.
- Onboarding : tour guidé MJ (créer campagne → règles → carte → inviter) et joueur.
- Thème sombre par défaut (clair dispo), couleur d'accent par campagne, accessibilité clavier/contraste.
- Max 3 clics pour toute action fréquente en jeu.

### 8.4 Identité visuelle — « table de cartographe »
- **Couleurs** : encre vert-nuit (`night-*`), vélin (`vellum-*`), **cire à cacheter** pour l'action principale (`wax-*`), vert-de-gris pour les états positifs (`verdigris-*`), lapis / ocre / cramoisi en accents.
- **Typo** : Fraunces (titres, axes SOFT/WONK), Instrument Sans (texte), IBM Plex Mono (étiquettes, métadonnées, chiffres).
- **Formes** : panneaux et boutons **biseautés** (`.panel`, `.cut-sm`), filets doubles (`.rule-double`), cartouches ornés (`.panel-ornate`), hachures (`.hatch`), avatars **hexagonaux**, statuts en **tampons** inclinés.
- **Fond** : lignes de niveau topographiques (`public/topo.svg`) + grain papier.
- **Mise en page** : rail latéral numéroté façon index d'atlas, en-têtes « sur-titre mono + grand titre serif », registres à points de conduite, compte à rebours typographique.
- **Interactions** : apparition « rise », focus en pointillés vermillon, palette `Ctrl+K`, glisser-déposer partout.
---

## 9. Performance, coûts, sécurité

### Performance / coûts
- Listeners Firestore limités à la **scène active** ; désabonnement agressif.
- Drag & curseurs via **RTDB** (pas de write Firestore à chaque frame) ; commit au drop.
- Cache persistant hors ligne Firestore (`persistentLocalCache` multi-onglets).
- Images WebP + miniatures ; `Cache-Control` long sur Storage ; lazy-load 3D (Draco/meshopt).
- Pagination chat (50 derniers) ; archivage des vieux messages.
- Code-splitting par route (le module 3D ne se charge que si besoin).
- Quotas par campagne (ex. 2 Go) ; **alerte budget GCP**.

### Sécurité
- Règles Firestore/RTDB/Storage **testées en CI** sur émulateurs (matrice rôles × actions).
- Validation des données dans les règles (types, tailles, champs autorisés).
- Storage : limites taille (images 25 Mo, 3D 150 Mo, audio 50 Mo) + whitelist MIME.
- Scripts MJ : sandbox QuickJS, aucun accès DOM/réseau/Firebase direct (API médiée).
- Rendu riche assaini (pas de HTML brut injecté).
- CSP stricte via `.htaccess`, App Check en phase 7.

---

## 10. Décisions prises

| Sujet | Décision |
|---|---|
| Domaine | `jdr.manaorbit.app` (domaine autorisé dans Firebase Auth) |
| Hébergement | Hostinger Business, statique, branche par défaut du repo, build dans `/www` |
| Firebase | Plan **Blaze** ; Firestore `eur3`, Realtime DB `europe-west1`, Storage `EUROPE-WEST1` |
| Déploiement Firebase | Workflow `firebase.yml` avec le compte `firebase-adminsdk-fbsvc` (rôles Firebase Admin + Service Usage Admin) |
| « Cartes » | Cartes du monde / tuiles / plans créés par le MJ (pas des cartes à jouer) |
| Priorité | 2D solide d'abord, architecture prête pour la 3D |
| Automatisation | Exécutée dans le navigateur du MJ (un seul onglet élu par verrou Web Locks) : pas de Cloud Functions ; sans MJ connecté, rien ne se déclenche |
| Régions | Réservées au MJ (lecture et écriture) ; la téléportation reste dans la même scène |
| Scripts | QuickJS (WASM) chargé à la demande ; le script émet des commandes appliquées ensuite par l’hôte ; limites 1 s, 16 Mo, 60 actions, 20 000 caractères |
| Vision | Brouillard d’exploration mémorisé localement par client ; blocage des murs appliqué côté client (les règles ne vérifient pas les trajectoires) ; portes secrètes lisibles dans les données brutes (fuite mineure acceptée) |
| Audio | `<audio>` HTML (pas de Web Audio, donc pas de CORS) calé sur l’heure serveur RTDB ; le client du MJ fait avancer les playlists ; volume local par appareil |
| 3D | three.js, chargé seulement à l’ouverture d’un modèle ou de la vue 3D. 1 unité = 1 case ; les positions restent en pixels de scène (mêmes données que la 2D) + `elevation` en cases. Le plateau 2D reste monté sous la vue 3D : il calcule toujours brouillard, murs et visibilité, que la vue 3D réutilise |
| Brouillard en 3D | Projeté du dessus dans les shaders du sol et du décor (texture du brouillard 2D) ; jetons hors de vue masqués. La géométrie du décor reste chargée chez le joueur (fichier statique) |
| Modèles 3D | Fichier unique : GLB conseillé ; un glTF avec fichiers externes (.bin, textures) n’est pas pris en charge. OBJ sans MTL et STL reçoivent un matériau par défaut. Grille dessinée en 3D pour les grilles carrées seulement (l’aimantation hexagonale fonctionne) |
| Règles | Style donjons & dragons mais entièrement paramétrable par le MJ |
| Joueurs | Nombre max défini par le MJ à la création, modifiable ; campagnes illimitées par MJ |
| Invitations | Le lien fait **rejoindre la campagne**, pas la partie : salle d'attente jusqu'au lancement manuel par le MJ, avec date/heure planifiée et compte à rebours |
| Bibliothèque | Visible du MJ seulement ; fichiers lisibles par les membres quand ils sont utilisés en jeu |
| Design | Identité « table de cartographe » (§8.4), pas de look générique |
| Combat | Les combattants cachés sont listés côté joueurs sans nom ni jeton (« ??? ») ; les effets sont décomptés à la fin du tour de leur porteur |
| Plateau | Rendu Pixi **à la demande** (scène modifiée, vidéo, ou 4 i/s au repos) : le rendu continu saturait le fil principal et bloquait la persistance Firestore (IndexedDB) |
| Paquets de cartes | Pas d'ordre de pioche stocké : le client tire au hasard parmi les cartes restantes, dans une transaction ; les règles vérifient que les cartes ajoutées à une main sortent de la pioche (sans triche possible sur *quelles* cartes restent, mais l'ordre n'est pas secret) |
| Macros | Personnelles (propriétaire), lisibles par le MJ pour pouvoir purger la campagne |
| Scénario | Graphe réservé au MJ (une collection `scenario/{nodeId}`, liens dans le nœud source) ; « Lancer » n'utilise que des écritures déjà autorisées (scène active, lecteurs du journal, chat) |
| Suppression de campagne | Purge côté client de toutes les sous-collections (bibliothèque, table, journal, outils, scénario, objets, fiches, système, combat) avant le document |
| PWA | Service worker écrit à la main (`public/sw.js`), actif seulement en production : coquille en réseau d’abord (repli hors ligne sur `/`), fichiers `/assets/` en cache d’abord (160 max) ; aucune donnée Firebase ni fichier de la bibliothèque mis en cache |
| Mobile | Sous 768 px : barre d’outils MJ masquée, panneaux en plein écran ouverts par une barre de navigation basse (Carte, Chat, Fiches, Combat, Journal, Scènes), inspecteur de jeton en feuille basse |
| Import / export | Archive JSON (`*.onlineboard.json`) qui garde les identifiants des documents ; dates codées `{ "$ts": ms }`. Exportés : système, bibliothèque, scènes (jetons, murs, lumières, régions, dessins), fiches (+ notes MJ), objets, journal (+ sections secrètes), tables, paquets, macros de l’exportateur, scénario, automatisations, playlists. Jamais : membres, invitations, chat, combat, son en cours, mains. Les fichiers ne sont pas embarqués : un manifeste liste leurs URL, recopiées dans la nouvelle campagne à l’import (sinon l’URL d’origine reste utilisée). À l’import, l’importateur devient auteur de tout, les fiches et notes perdent leurs propriétaires, l’accès « toute la table » est conservé, les paquets sont remélangés |
| Duplication | Export + import dans le navigateur (nom « … (copie) ») |
| Modèles communautaires | Collection `templates` lisible par toute personne connectée, écrite par l’auteur ; archive et copies des fichiers dans Storage `templates/{auteur}/{id}/` (survivent à la campagne d’origine). Tout le contenu MJ est partagé (secrets compris) : averti à la publication. Pas de modération (à ajouter si ouverture publique) |
| App Check | Prêt mais désactivé : initialisé (reCAPTCHA Enterprise) seulement si la variable GitHub `VITE_APPCHECK_SITE_KEY` est définie au build ; à activer puis à imposer (« enforce ») service par service depuis la console après une période de surveillance (voir HANDOFF) |
| Perf | Firebase découpé par produit (firestore, database, auth, storage, core) ; three.js, QuickJS, React Flow et App Check restent à la demande. Plateau : un jeton n’est redessiné que si son apparence change (un déplacement ne régénère plus les textures de texte). Profil (`16-perf`, 300 jetons / 400 murs / 40 lumières, Chromium sans GPU) : coût JS négligeable, le temps est dans le rendu WebGL |
| Accessibilité | Audit axe-core WCAG 2.1 A/AA sur 20 écrans (`15-a11y`), aucune violation « serious »/« critical » tolérée. Palette ajustée pour le contraste : `vellum-400` #9c9583, `crimson-500` #ec6a7c, boutons pleins en `wax-600` |
| E2E en CI | Workflow `E2E` non bloquant (manuel + hebdomadaire), émulateurs + Vite, captures en artefact ; `tests/e2e/run-all.cjs` en local |
| Sessions | Collection `campaigns/{cid}/sessions` (titre, date, durée prévue, statut prévue/jouée/annulée, disponibilités, résumé, XP). Le MJ crée/modifie ; un joueur ne peut écrire que **sa** clé de `availability` (présent / peut-être / absent) et seulement sur une session prévue. Le compte à rebours de la salle d’attente suit la prochaine session prévue |
| Rappels | Sans Cloud Functions ni e-mail : fichier `.ics` (« Ajouter à l’agenda ») avec alarmes 1 jour et 1 h avant, plus bandeau « Prochaine session » dans le hub (« dans 2 jours », « aujourd’hui », « maintenant ») |
| Chronique | À la fin de la partie, brouillon Markdown généré depuis le chat **public** de la séance (narration, dialogues, jets marquants ; jamais les messages privés), modifiable ; publiée dans « Chroniques », lisible par tous les membres, retouchable par le MJ |
| XP | Saisie par PJ (ou « Répartir » la même valeur). Ajoutée au champ numérique d’identifiant `xp` des fiches si le système en a un (ajouté au modèle d20, non modifiable par le joueur) ; sinon seulement consignée dans la chronique. Les sessions ne sont pas exportées dans les archives (historique propre à la table) |

## 11. Roadmap

Chaque phase = livrable déployé en prod, utilisable.

### Phase 0 — Fondations ✅
- [x] Monorepo pnpm, Vite/React/TS, Tailwind, Biome, Vitest
- [x] Workflows : `ci` (lint, typecheck, tests, tests de règles sur émulateurs, build), `deploy-web`, `firebase` (bootstrap idempotent + diagnostic des permissions + déploiement des règles)
- [x] Firestore/RTDB/Storage créés, domaine autorisé, règles déployées
- [x] Hostinger branché, `.htaccess`, SSL
- ✅ *Critère* : page d'accueil en ligne sur board.manaorbit.app, CI verte

### Phase 1 — Comptes & campagnes ✅
- [x] Login Google, profil synchronisé
- [x] Carnet de campagnes (filtres), création (nb joueurs max, modèle de règles), paramètres, archivage, suppression
- [x] Membres : rôles MJ / co-MJ / joueur / spectateur, changement de rôle, exclusion, départ, nom et couleur par table
- [x] Invitations par lien (rôle, nb d'utilisations, expiration, désactivation), page « lettre d'invitation »
- [x] **Sessions** : planification (titre, date/heure), compte à rebours, salle d'attente joueurs, lancement et fin par le MJ, entrée automatique des joueurs
- [x] Bibliothèque d'assets : upload glisser-déposer, file d'envoi, WebP + miniatures, dossiers imbriqués, tags, recherche, filtres, sélection multiple, détails, sélecteur réutilisable (couverture)
- [x] Design system « cartographe » + palette `Ctrl+K`
- [x] Moteur de dés v1 (`packages/engine`) testé — sera branché en phase 2/3
- ✅ *Critère* : un MJ crée une campagne, upload des images, invite un joueur qui rejoint

### Phase 2 — Table 2D temps réel ✅
- [x] Table plein écran `/play/:cid` : barre de session, outils, plateau, panneau (chat & dés, scènes, jetons, joueurs)
- [x] Moteur PixiJS (WebGL) : déplacement, zoom molette / pincement, grille **carrée ou hexagonale** (pointe / plat), alignement, cadre de scène
- [x] Scènes : création depuis une carte de la bibliothèque (image ou vidéo), réglages en direct (taille de case, décalage, opacité, couleur, unité), duplication, suppression ; **aperçu MJ** d'une scène pendant que les joueurs en voient une autre ; « Montrer aux joueurs »
- [x] Jetons : glisser une image de la bibliothèque sur la carte, jeton ou objet de décor, **masqué** (invisible côté joueurs, filtré par les règles), verrouillé, propriétaires, taille, rotation, liseré, jauge de PV (publique ou non), états
- [x] Déplacement temps réel : prévisualisation via Realtime DB pendant le glisser, validation Firestore au dépôt, alignement sur la grille, flèches du clavier
- [x] Mesure (cases + unités, visible des autres), dessin à main levée (autorisable par scène), pings (Alt+clic), curseurs des participants, « recentrer les joueurs sur ma vue »
- [x] Chat & dés : jets publics / secrets (`/gr`, Maj+clic), chuchotements (`/w`), cartes de jet détaillées (dés gardés/écartés, explosions, critiques), barre de dés + avantage/désavantage
- [x] Présence en ligne ; fin de session → joueurs renvoyés en salle d'attente
- [x] **Sécurité temps réel sans Cloud Functions** : clé d'accès par campagne (lisible par les membres seulement), changée quand le propriétaire exclut quelqu'un ; règles RTDB testées
- ✅ *Vérifié* : scénario MJ + joueur sur deux navigateurs (émulateurs), sans erreur console

### Phase 3 — Moteur de règles & fiches ✅
- [x] `packages/engine` : formules (graphe de dépendances, cycles détectés, dés interdits), valeurs composées `@for` / `@for.mod` / `@pv.max`, seuils de dés référencés (`1d100<=@discretion`), jets de ligne `@row.col`, achat de points, validation système et personnage, remplissage des ressources
- [x] 5 modèles de départ valides : Vierge, d20 générique, d100, pool de dés, narratif
- [x] Éditeur de règles (MJ) `/app/c/:cid/rules` : champs (nombre + modificateur + jet, texte, case, choix, ressource, formule, tableau), formules validées en direct avec aperçu, renommage suivi partout, mise en page par glisser-déposer (onglets / sections / colonnes), étapes de création, répartition des caractéristiques (achat de points + barème, tirage, saisie libre), jets nommés, jauge des jetons, aperçu, contrôle de cohérence bloquant l'enregistrement
- [x] Personnages `/app/c/:cid/characters` : PJ / PNJ, visibilité (table ou propriétaires), propriétaires, portraits (import ou bibliothèque), notes secrètes MJ (sous-document réservé), suppression
- [x] Assistant de création guidé (identité, étapes du MJ, caractéristiques, récapitulatif validé) — un personnage invalide ne peut pas être créé
- [x] Fiche interactive : clic = jet dans le chat (Maj+clic = secret), ressources +/-, tableaux éditables, droits par champ
- [x] Table : onglet Fiches, fenêtres de fiche flottantes, jeton lié posé par glisser-déposer, jauge synchronisée avec la fiche, double-clic pour ouvrir la fiche
- [x] Règles Firestore/Storage testées (système, fiches, notes secrètes, portraits)
- ✅ *Vérifié* : scénario MJ + joueur (règles → création → fiche → table) sans erreur console ; scripts dans `tests/e2e/`
- ⚠️ La conformité d'une fiche aux règles est contrôlée côté application (les règles Firestore ne peuvent pas évaluer les formules)

### Phase 4 — Contenu & narration ✅
- [x] Journal riche, handouts, sections révélables, « montrer aux joueurs » — pages MJ et aides de jeu (Markdown, jets `[[1d20+2|Label]]`, liens `@[Page]`, dossiers), sections `:::secret` révélables une à une, lecteurs (table / joueurs choisis), notes de joueurs (perso ou partagées), vitrine plein écran à la table
- [x] Bestiaire/PNJ, items, inventaires — catalogue d’objets (catégories, jets associés, « donner à » un personnage), sac des personnages (quantités, équipé, poids total, jets), bestiaire = fiches PNJ avec étiquettes, recherche et duplication
- [x] Tracker de combat — initiative (formule du système ou jet par défaut), ordre, tours et rounds, effets décomptés, combattants cachés, anneau de tour sur le jeton, le joueur fixe son initiative et finit son tour
- [x] Tables aléatoires, paquets de cartes, macros/hotbar — tables pondérées ou par jet (plages, import texte, tirages imbriqués `[[table:Nom]]`), paquets avec mains privées (piocher, distribuer, jouer, défausser, remélanger), `/table`, `/gt`, `/pioche`, `/me`, barre rapide 1-0 avec macros multi-commandes
- [x] Graphe scénario + « Lancer cette scène » — atelier `Scénario` (React Flow chargé à la demande) : chapitres / scènes / événements / dénouements, suites conditionnelles, liens à la souris, statuts et progression ; « Lancer » active la carte, révèle les aides de jeu (la première en vitrine), annonce la scène ; fil du scénario dans l'onglet Scènes de la table
- ✅ *Vérifié* : scripts `tests/e2e/04` → `08` (MJ + joueur, émulateurs) sans erreur console ; règles testées (`firebase/tests/`)

### Phase 5 — Immersion & automatisation ✅
- [x] Murs/portes, vision dynamique, brouillard, éclairage
- [x] Audio synchronisé — playlists (boucle, enchaînée, aléatoire, effets), canaux calés sur l’heure serveur, fondus, volume local par appareil, « Activer le son »
- [x] Déclencheurs visuels N2 (régions, événements) — outil « Régions & pièges » (R), éditeur « Quand / Si / Alors » (8 événements, conditions qui / une fois / chance, 12 types d’actions), bouton « Piège » prêt à l’emploi, déclenchement manuel depuis la table
- [x] Scripts N3 (sandbox QuickJS) + API documentée — atelier `Automatisation` (éditeur, test à blanc, référence), API `ob` dans `docs/SCRIPTING.md`, limites 1 s / 16 Mo / 60 actions
- ✅ *Critère* : donjon avec exploration à vision limitée et pièges automatisés — *vérifié* : `tests/e2e/09` → `11` (MJ + joueur, émulateurs)

### Phase 6 — 3D ✅
- [x] Viewer de modèles dans la bibliothèque (GLB/glTF/OBJ/FBX/STL), vignettes auto — three.js chargé à la demande, aperçu orbital (animations jouées), vignette rendue à l’envoi et « Régénérer la vignette »
- [x] Tokens 3D sur carte 2D (vue inclinée) — « Figurine 3D » dans l’inspecteur du jeton (échelle, altitude), bouton « Vue 3D » : carte en sol texturé, figurines (ou silhouettes pour les jetons 2D), noms, anneau de sélection / de tour
- [x] Scènes 3D complètes (décor 3D, caméra orbitale, déplacement sur grille 3D) — « Décor 3D » dans les réglages de scène (emprise en cases, rotation, centre, carte dessous) ; la scène s’ouvre en 3D chez tous ; clic sur une case = déplacement aimanté, altitude prise sur le décor ; brouillard projeté sur le sol et le décor
- ✅ *Critère* : un combat joué sur une scène 3D — *vérifié* : `tests/e2e/12-3d.cjs` (MJ + joueur : initiative, déplacements en 3D, montée sur une estrade, jet d’attaque, brouillard)

### Phase 7 — Finitions ✅
- [x] Vue mobile joueur, PWA installable
- [x] Import/export campagne, duplication, modèles communautaires
- [x] App Check, perf (profiling Pixi, bundle), accessibilité, e2e Playwright
- [x] Planning de sessions (dates, dispo, rappels), résumé de session, XP — page « Chroniques » (sessions à venir, disponibilités, sessions jouées), bandeau « Prochaine session » dans le hub, fichier agenda `.ics` avec rappels, dialogue « Terminer la session » (brouillon tiré du chat, XP par PJ ajoutée aux fiches)
- ✅ *Critère* : une campagne se planifie, se joue et se raconte de bout en bout — *vérifié* : `tests/e2e/17-sessions.cjs` (MJ + 2 joueurs : planification, disponibilités, `.ics`, partie, chronique, XP appliquée)

---

## 12. Prochaine étape
**Toutes les phases de la feuille de route sont terminées** (§11). Pistes ensuite : retours des tests utilisateurs, activation d’App Check (voir `docs/HANDOFF.md`), modération des modèles communautaires si ouverture publique. Méthode de travail et passation : `docs/HANDOFF.md`.
