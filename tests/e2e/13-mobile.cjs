// Phase 7.1 : vue mobile du joueur (iPhone) + PWA (manifeste, icones, service worker).
// Service worker : verifie seulement si E2E_PREVIEW pointe vers un build de production
// (ex. `pnpm --filter web exec vite preview --port 4173` puis E2E_PREVIEW=http://localhost:4173).
const { devices } = require('playwright');
const { BASE, shot, signIn, createCampaign, join, run } = require('./lib.cjs');

const noOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

run(async ({ mk, browser }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player', undefined, { ...devices['iPhone 13'] });

  // ---- PWA : manifeste et icones servis
  await pl.goto(`${BASE}/`);
  const manifest = await pl.evaluate(async () => {
    const res = await fetch('/manifest.webmanifest');
    return res.ok ? res.json() : null;
  });
  if (!manifest || manifest.display !== 'standalone' || manifest.icons.length < 3)
    throw new Error('Manifeste PWA invalide');
  for (const icon of manifest.icons) {
    const ok = await pl.evaluate(async (src) => (await fetch(src)).ok, icon.src);
    if (!ok) throw new Error(`Icône manquante : ${icon.src}`);
  }

  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Les Marches de Brume');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  if (!(await noOverflow(pl))) throw new Error('Débordement horizontal (tableau de bord)');
  await join(pl, link, cid);
  await pl.getByText('Les Marches de Brume').first().waitFor();
  if (!(await noOverflow(pl))) throw new Error('Débordement horizontal (hub de campagne)');
  await shot(pl, '130-mobile-hub');

  // ---- Table
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByText('Toutes les scènes').click();
  await gm.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();

  await pl.goto(`${BASE}/play/${cid}`);
  const nav = pl.getByRole('navigation', { name: 'Navigation de la table' });
  await nav.waitFor({ timeout: 20000 });
  await pl.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  if (!(await noOverflow(pl))) throw new Error('Débordement horizontal (table)');
  await shot(pl, '131-mobile-table');

  // Chat plein ecran depuis la barre basse, message envoye
  await nav.getByRole('button', { name: 'Chat' }).tap();
  const input = pl.getByPlaceholder(/Message/);
  await input.waitFor();
  await input.fill('Je couvre l’arrière !');
  await pl.getByRole('button', { name: 'Envoyer' }).tap();
  await gm.getByRole('button', { name: 'Chat', exact: true }).click();
  await gm.getByText('Je couvre l’arrière !').waitFor();
  await shot(pl, '132-mobile-chat');

  // Fiches, combat, retour a la carte
  await nav.getByRole('button', { name: 'Fiches' }).tap();
  await pl.waitForTimeout(300);
  await nav.getByRole('button', { name: 'Combat' }).tap();
  await pl.getByText(/Aucun combat en cours/).waitFor();
  await shot(pl, '133-mobile-combat');
  await nav.getByRole('button', { name: 'Carte' }).tap();
  await pl.getByPlaceholder(/Message/).waitFor({ state: 'detached' });
  const box = await pl.getByTestId('board').boundingBox();
  if (!box || box.width < 300) throw new Error('Carte trop étroite sur téléphone');

  // ---- Service worker (build de production uniquement)
  const preview = process.env.E2E_PREVIEW;
  let sw = 'non vérifié (E2E_PREVIEW absent)';
  if (preview) {
    const ctx = await browser.newContext({ ...devices['Pixel 7'] });
    const p = await ctx.newPage();
    await p.goto(preview);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    await ctx.setOffline(true);
    await p.reload();
    const shell = await p.evaluate(() => !!document.getElementById('root'));
    await ctx.setOffline(false);
    await ctx.close();
    if (!shell) throw new Error('Coquille hors ligne absente');
    sw = 'actif, coquille hors ligne OK';
  }
  return { sw };
});
