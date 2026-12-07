# Tests de bout en bout (Playwright + émulateurs Firebase)

Scénarios multi-navigateurs (MJ + joueur) exécutés contre les émulateurs.
Le mode émulateur expose deux crochets de test, **absents du build de production** :
`window.__signInAs(nom, email)` (connexion Google simulée) et `window.__board` (moteur du plateau).

```bash
# 1. Émulateurs (projet réel, données locales uniquement)
pnpm exec firebase emulators:start --only auth,firestore,storage,database --project onlineboard-6991f
# 2. Application en mode émulateur
cd apps/web && VITE_USE_EMULATORS=true pnpm exec vite --port 5173 --strictPort
# 3. Scénarios (Playwright est préinstallé dans l'environnement cloud)
node tests/e2e/01-campaign.cjs
node tests/e2e/02-table.cjs
node tests/e2e/03-characters.cjs
```

Captures : `$SHOTS_DIR` (par défaut `<tmp>/onlineboard-shots`). Chaque script affiche `Console errors: none` en cas de succès.
