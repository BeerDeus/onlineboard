# Tests de bout en bout (Playwright + émulateurs Firebase)

Scénarios multi-navigateurs (MJ + joueur) exécutés contre les émulateurs.
Le mode émulateur expose quatre crochets de test, **absents du build de production** :
`window.__signInAs(nom, email)` (connexion Google simulée), `window.__board` (moteur du plateau), `window.__sound` (lecteur audio local) et `window.__table3d` (vue 3D).

```bash
# 1. Émulateurs (projet réel, données locales uniquement)
pnpm exec firebase emulators:start --only auth,firestore,storage,database --project onlineboard-6991f
# 2. Application en mode émulateur
cd apps/web && VITE_USE_EMULATORS=true pnpm exec vite --port 5173 --strictPort
# 3. Scénarios (Playwright est préinstallé dans l'environnement cloud)
node tests/e2e/01-campaign.cjs
node tests/e2e/02-table.cjs
node tests/e2e/03-characters.cjs
node tests/e2e/04-journal.cjs    # journal, secrets, vitrine
node tests/e2e/05-items.cjs      # objets, sac, bestiaire
node tests/e2e/06-combat.cjs     # tracker de combat
node tests/e2e/07-tools.cjs      # tables, paquets, macros
node tests/e2e/08-scenario.cjs   # graphe de scenario, « Lancer cette scene »
node tests/e2e/09-vision.cjs     # murs, portes, brouillard, obscurite, lumieres
node tests/e2e/10-audio.cjs      # playlists, synchro MJ/joueurs, effets, volume local, « Activer le son »
node tests/e2e/11-automation.cjs # regions, pieges, declencheurs de porte, script QuickJS
node tests/e2e/12-3d.cjs         # modeles 3D (vignettes, viewer), figurines, decor 3D, combat en 3D
node tests/e2e/13-mobile.cjs     # vue mobile (debordements, navigation basse, chat), manifeste ; E2E_PREVIEW=http://localhost:4173 verifie le service worker sur `vite preview`
node tests/e2e/14-transfer.cjs   # export JSON, duplication, modele communautaire, import d'archive (fichiers recopies)
node tests/e2e/15-a11y.cjs       # audit axe-core WCAG 2.1 A/AA (A11Y_REPORT=1 liste aussi les mineures)
node tests/e2e/16-perf.cjs       # profil du plateau (300 jetons, 400 murs, 40 lumieres) ; PERF_FRAME_P95 = seuil en ms
node tests/e2e/17-sessions.cjs   # planning, disponibilites, .ics, chronique tiree du chat, XP sur les fiches
```

Captures : `$SHOTS_DIR` (par défaut `<tmp>/onlineboard-shots`). Chaque script affiche `Console errors: none` en cas de succès.

Tout lancer : `node tests/e2e/run-all.cjs` (ou `node tests/e2e/run-all.cjs 02 14` pour certains scénarios). En CI : workflow **E2E** (manuel ou hebdomadaire, non bloquant), captures en artefact `e2e-shots`.
