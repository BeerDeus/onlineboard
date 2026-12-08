// Phase 7.3 : audit d'accessibilite axe-core (WCAG 2.1 A/AA) sur les ecrans principaux.
// Echoue sur toute violation « serious » ou « critical ». A11Y_REPORT=1 liste aussi les mineures.
const { BASE, shot, signIn, createCampaign, join, initRules, run, audit, assertA11y } = require('./lib.cjs');

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  const results = [];

  await gm.goto(`${BASE}/`);
  await gm.getByRole('heading').first().waitFor();
  await audit(gm, 'accueil', results);

  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  await audit(gm, 'tableau de bord (vide)', results);
  const { cid, link } = await createCampaign(gm, 'Les Marches d’Argent');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);
  await initRules(gm, cid);
  await audit(gm, 'regles', results);

  await gm.goto(`${BASE}/app`);
  await gm.getByText('Les Marches d’Argent').first().waitFor();
  await audit(gm, 'tableau de bord', results);
  await gm.getByRole('button', { name: 'Nouvelle campagne' }).click();
  await gm.getByRole('dialog').waitFor();
  await audit(gm, 'dialogue nouvelle campagne', results);
  await gm.keyboard.press('Escape');

  const hub = [
    ['', 'apercu'],
    ['/characters', 'personnages'],
    ['/journal', 'journal'],
    ['/chronicles', 'chroniques'],
    ['/scenario', 'scenario'],
    ['/automation', 'automatisation'],
    ['/items', 'objets'],
    ['/tables', 'tables et paquets'],
    ['/library', 'bibliotheque'],
    ['/members', 'membres'],
    ['/invites', 'invitations'],
    ['/settings', 'parametres'],
  ];
  for (const [path, label] of hub) {
    await gm.goto(`${BASE}/app/c/${cid}${path}`);
    await gm.locator('main h1, main h2').first().waitFor({ timeout: 15000 });
    await audit(gm, `hub ${label}`, results);
  }

  // Fiche de personnage
  await gm.goto(`${BASE}/app/c/${cid}/characters`);
  await gm.getByRole('button', { name: 'Nouveau PNJ' }).click();
  await gm.waitForURL((u) => /characters\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/characters'));
  await gm.getByLabel('Nom', { exact: true }).waitFor();
  await audit(gm, 'fiche', results);

  // Table (MJ) et salle d'attente / table (joueur)
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByText('Toutes les scènes').click();
  await audit(gm, 'table MJ', results);
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.getByRole('heading', { name: 'La prochaine session' }).waitFor({ timeout: 15000 });
  await audit(pl, 'salle d’attente joueur', results);
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await pl.getByRole('button', { name: /Chat/ }).first().waitFor({ timeout: 15000 });
  await audit(pl, 'table joueur', results);
  await shot(pl, '150-a11y-player');

  const blocking = assertA11y(results);
  return { pages: hub.length + 9, violations: results.length, minor: results.length - blocking.length };
});
