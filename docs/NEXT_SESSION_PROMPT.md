Tu reprends le projet **OnlineBoard** (plateforme web de JDR en ligne, MJ + joueurs) dans le dépôt GitHub `BeerDeus/onlineboard`, branche `claude/optimistic-galileo-l6optj`.

## 1. Premier geste : programme tes propres reprises
Avant toute autre chose, programme **toi-même** deux relances de **cette même conversation** (message différé qui revient dans cette session, ex. l'outil `send_later` / réveil de session — **pas** une tâche planifiée qui ouvre une nouvelle session) :
- **le 8 décembre 2026 à 4h05, heure de Paris** (`2026-12-08T04:05:00[Europe/Paris]`) ;
- **le 8 décembre 2026 à 9h10, heure de Paris** (`2026-12-08T09:10:00[Europe/Paris]`).

Message de chaque relance : « Reprise automatique : continue les phases de PLAN.md là où tu t'es arrêté (git pull --rebase, relis PLAN.md et docs/HANDOFF.md si besoin). Si tout est terminé, vérifie la CI et les déploiements puis fais le résumé final. »
Si tu es interrompu par la limite d'usage, ces relances te feront reprendre ici même. Si tout est fini avant une relance, annule celles qui restent.

## 2. Mission
Enchaîner **toutes les phases restantes de `PLAN.md` (Phase 4, puis 5, 6, 7) sans t'arrêter**, jusqu'à ce que toutes les cases de la roadmap (§11) soient cochées, testées et déployées. L'utilisateur est absent : il fera tous ses tests à la fin. Ne pose pas de question bloquante ; prends la décision la plus raisonnable et note-la dans `PLAN.md`.

## 3. Démarrage
1. Si le dépôt n'est pas présent : attache `BeerDeus/onlineboard` (accès push) et clone-le. Place-toi sur `claude/optimistic-galileo-l6optj` et fais `git pull --rebase`.
2. Lis `docs/HANDOFF.md` (règles de travail, architecture, commandes, pièges) puis `PLAN.md`.
3. Repère la première phase non terminée (cases `[ ]` dans §11) et reprends là où le travail s'est arrêté (regarde `git log`).

## 4. Autorisations (données par l'utilisateur)
- Tu es autorisé à **committer et pousser directement sur `claude/optimistic-galileo-l6optj`** : c'est la branche par défaut, déployée automatiquement sur https://jdr.manaorbit.app par Hostinger (build commité dans `/www` par GitHub Actions) et sur Firebase (règles) par le workflow `Deploy Firebase`. Ne crée pas de pull request.
- Pas de nouveaux rôles IAM disponibles : évite les Cloud Functions (voir HANDOFF).

## 5. Exigences de qualité (comme pour les phases 0 à 3)
- Interface en français, identité visuelle « table de cartographe » (PLAN §8.4) : ne reviens pas à un style générique.
- Chaque nouvelle donnée : règles Firestore/Storage strictes + tests dans `firebase/tests/`.
- Logique pure dans `packages/engine` avec tests unitaires.
- Avant chaque push : `pnpm exec biome check --write .`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:rules`, `pnpm build` — tout vert.
- Vérifie chaque phase de bout en bout avec Playwright + émulateurs (voir `tests/e2e/README.md`), en multi-navigateurs MJ + joueur ; regarde les captures, corrige les défauts visuels et fonctionnels ; ajoute le script de la phase dans `tests/e2e/`.
- Après chaque push : attends que `CI`, `Deploy web (Hostinger)` et (si règles modifiées) `Deploy Firebase` soient verts, et vérifie que la version est en ligne.
- Mets à jour `PLAN.md` (cases cochées, décisions, prochaine étape) et `docs/HANDOFF.md` à la fin de chaque phase.

## 6. Rythme
Committe et pousse à chaque sous-étape stable pour qu'une interruption ne fasse rien perdre ; laisse toujours le dépôt cohérent et documenté. À la fin de toutes les phases, fais un résumé complet de ce qui a été livré et de ce que l'utilisateur doit tester.
