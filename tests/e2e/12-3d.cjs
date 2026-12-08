// Phase 6 : viewer 3D de la bibliotheque (vignettes auto), figurines 3D, scene a decor 3D,
// brouillard en 3D et critere de phase : un combat joue sur une scene 3D (MJ + joueur).
const path = require('path');
const { BASE, OUT, shot, signIn, createCampaign, join, initRules, run } = require('./lib.cjs');
const { crypt, figure, stlPyramid, objTotem } = require('./models.cjs');

const at = (page, x, y) =>
  page.evaluate(
    ([x, y]) => {
      const b = window.__board;
      const r = b.app.canvas.getBoundingClientRect();
      const s = b.world.scale.x;
      return { x: r.left + b.world.x + x * s, y: r.top + b.world.y + y * s };
    },
    [x, y],
  );
const tokenData = (page, name) =>
  page.evaluate((n) => {
    const s = [...window.__board.tokens.values()].find((t) => t.data.name.includes(n));
    return s ? { id: s.tokenId, x: s.data.x, y: s.data.y, elevation: s.data.elevation ?? 0 } : null;
  }, name);
const view3d = (page) => page.evaluate(() => window.__table3d?.debug() ?? null);

/** Clic dans la vue 3D sur un point de scene (pixels) a une altitude donnee. */
async function click3d(page, x, y, elevation = 0) {
  const p = await page.evaluate(([x, y, e]) => window.__table3d.screenOf(x, y, e), [x, y, elevation]);
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(80);
  await page.mouse.click(p.x, p.y);
}
async function clickToken3d(page, name) {
  const t = await tokenData(page, name);
  const p = await page.evaluate((id) => window.__table3d.screenPosition(id), t.id);
  await page.mouse.click(p.x, p.y);
}
const waitToken = (page, name, x, y, elevation) =>
  page.waitForFunction(
    ([n, x, y, e]) => {
      const s = [...window.__board.tokens.values()].find((t) => t.data.name.includes(n));
      return (
        s &&
        Math.abs(s.data.x - x) < 2 &&
        Math.abs(s.data.y - y) < 2 &&
        (e == null || Math.abs((s.data.elevation ?? 0) - e) < 0.01)
      );
    },
    [name, x, y, elevation],
    { timeout: 10000 },
  );

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'La Crypte de Morne-Val');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);
  await initRules(gm, cid);

  // ---- Bibliotheque : 5 modeles, vignettes generees a l'envoi
  const files = [
    crypt(path.join(OUT, 'crypte.glb')),
    figure(path.join(OUT, 'heroine.glb'), [0.86, 0.31, 0.18]),
    figure(path.join(OUT, 'gobelin.glb'), [0.27, 0.55, 0.3]),
    stlPyramid(path.join(OUT, 'pyramide.stl')),
    objTotem(path.join(OUT, 'totem.obj')),
  ];
  await gm.goto(`${BASE}/app/c/${cid}/library`);
  await gm.getByRole('button', { name: 'Importer des fichiers' }).waitFor();
  await gm.locator('input[type=file]').setInputFiles(files);
  await gm.getByText('Envois terminés').waitFor({ timeout: 90000 });
  await gm.getByText('totem.obj').first().waitFor();
  await gm.waitForFunction(() => document.querySelectorAll('img[src*="thumb.webp"]').length >= 5, null, {
    timeout: 20000,
  });
  await shot(gm, '120-library-models');

  // Viewer interactif + regeneration de la vignette
  await gm.getByText('crypte.glb').first().click();
  const details = gm.getByRole('dialog');
  await details.locator('[data-model-ready="true"]').waitFor({ timeout: 20000 });
  await details.getByText(/triangles/).waitFor();
  await shot(gm, '121-model-viewer');
  await details.getByRole('button', { name: 'Régénérer la vignette' }).click();
  await gm.getByText('Vignette régénérée.').waitFor();
  await gm.keyboard.press('Escape');

  // ---- Fiches : Ayla (PJ d'Alice) et un gobelin
  const newActor = async (name, owner) => {
    await gm.goto(`${BASE}/app/c/${cid}/characters`);
    await gm.getByRole('button', { name: 'Nouveau PNJ' }).click();
    await gm.waitForURL((u) => /characters\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/characters'));
    await gm.getByLabel('Nom', { exact: true }).fill(name);
    await gm.getByLabel('Nom', { exact: true }).blur();
    await gm.getByRole('heading', { name }).waitFor();
    if (owner) {
      await gm.getByRole('button', { name: 'Personnage joueur' }).click();
      await gm.getByRole('checkbox', { name: owner }).click();
      await gm.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 1);
    }
  };
  await newActor('Ayla Brisevent', 'Alice');
  await newActor('Gobelin des tombes');

  // ---- Scene : brouillard + decor 3D (la vue bascule en 3D)
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByLabel('Brouillard').check();
  await gm.getByRole('button', { name: 'Choisir un décor' }).click();
  await gm.getByRole('dialog').getByText('crypte.glb').first().click();
  await gm.getByLabel('Emprise du décor').fill('20');
  await gm.locator('[data-view3d="ready"]').waitFor({ timeout: 20000 });
  await gm.waitForFunction(() => window.__table3d?.debug().decor === true, null, { timeout: 20000 });
  await gm.getByText('Toutes les scènes').click();

  // Retour en 2D pour poser les jetons
  await gm.getByRole('button', { name: 'Vue 3D' }).click();
  await gm.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  await gm.getByRole('button', { name: /Fiches/ }).click();
  const board = gm.getByTestId('board');
  const r0 = await board.boundingBox();
  const drop = async (name, x, y) => {
    const p = await at(gm, x, y);
    await gm
      .getByRole('button', { name: new RegExp(name) })
      .dragTo(board, { targetPosition: { x: p.x - r0.x, y: p.y - r0.y } });
  };
  await drop('Ayla Brisevent', 1155, 1295);
  await drop('Gobelin des tombes', 1715, 875);
  await gm.waitForFunction(() => window.__board.tokens.size >= 2, null, { timeout: 10000 });
  // Le jeton depose est selectionne a l'accuse de reception du serveur : on l'attend
  await gm.waitForFunction(
    () => document.querySelector('[aria-label="Nom du jeton"]')?.value.includes('Gobelin'),
    null,
    { timeout: 10000 },
  );
  await gm.keyboard.press('Escape');

  // Figurines 3D (inspecteur du jeton) + portee de vue d'Ayla
  const pickFigure = async (name, file) => {
    const t = await tokenData(gm, name);
    const p = await at(gm, t.x, t.y);
    await gm.mouse.click(p.x, p.y);
    await gm.waitForFunction(
      (n) => document.querySelector('[aria-label="Nom du jeton"]')?.value.includes(n),
      name,
      { timeout: 5000 },
    );
    await gm.getByRole('button', { name: 'Choisir un modèle 3D' }).click();
    await gm.getByRole('dialog').getByText(file).first().click();
    await gm.getByText(/Échelle ×/).waitFor();
  };
  await pickFigure('Ayla', 'heroine.glb');
  await gm.getByLabel('Portée de vue').fill('4');
  await gm.waitForTimeout(600);
  await pickFigure('Gobelin', 'gobelin.glb');
  await gm.keyboard.press('Escape');

  // Vue 3D, lancement de la partie
  await gm.getByRole('button', { name: 'Vue 3D' }).click();
  await gm.waitForFunction(
    () => {
      const d = window.__table3d?.debug();
      return d && d.decor && d.tokens.length === 2 && d.tokens.every((t) => t.model);
    },
    null,
    { timeout: 20000 },
  );
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();
  await shot(gm, '122-gm-3d-scene');

  // ---- Joueur : la scene s'ouvre directement en 3D, brouillard projete, gobelin hors de vue
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.locator('[data-view3d="ready"]').waitFor({ timeout: 30000 });
  await pl.waitForFunction(
    () => {
      const d = window.__table3d?.debug();
      return d && d.decor && d.fog && d.tokens.length === 2;
    },
    null,
    { timeout: 20000 },
  );
  const hiddenAtStart = await pl.evaluate(
    () => window.__table3d.debug().tokens.filter((t) => !t.visible).length,
  );
  if (hiddenAtStart !== 1) throw new Error(`Gobelin visible malgré le brouillard (${hiddenAtStart})`);
  await shot(pl, '123-player-3d-fog');

  // ---- Combat
  await gm.getByRole('button', { name: 'Combat' }).click();
  await gm.getByRole('button', { name: 'Ajouter les jetons de la scène' }).click();
  await gm.getByText('En préparation').waitFor();
  for (const [n, v] of [
    ['Ayla Brisevent', '18'],
    ['Gobelin des tombes', '7'],
  ]) {
    await gm.getByLabel(`Initiative de ${n}`, { exact: true }).fill(v);
    await gm.getByLabel(`Initiative de ${n}`, { exact: true }).press('Enter');
    await gm.waitForFunction(
      ([n, v]) => document.querySelector(`input[aria-label="Initiative de ${n}"]`)?.value === v,
      [n, v],
    );
  }
  await gm.getByRole('button', { name: 'Lancer le combat' }).click();
  await gm.getByText('Round 1').first().waitFor();
  await pl.getByRole('button', { name: 'Combat' }).click();
  await pl.getByText('C’est ton tour, Ayla Brisevent !').waitFor();

  // Tour d'Ayla : selection dans la vue 3D, deplacement case par case vers le gobelin
  await clickToken3d(pl, 'Ayla');
  await click3d(pl, 1575, 945);
  await waitToken(pl, 'Ayla', 1575, 945, 0);
  await pl.waitForFunction(() => window.__table3d.debug().tokens.every((t) => t.visible), null, {
    timeout: 10000,
  });
  await shot(pl, '124-player-3d-moved');
  await pl.getByRole('button', { name: 'Fin de mon tour' }).click();
  await pl.getByText('C’est ton tour').waitFor({ state: 'detached' });

  // Tour du gobelin : le MJ le fait grimper sur l'estrade (altitude) et attaque
  await clickToken3d(gm, 'Gobelin');
  await click3d(gm, 1855, 525, 1.5);
  await waitToken(gm, 'Gobelin', 1855, 525, 1.5);
  await gm.getByRole('button', { name: 'Chat' }).click();
  const input = gm.getByPlaceholder(/Message/);
  await input.fill('/r 1d20+4 # Lance rouillée');
  await input.press('Enter');
  await pl.getByRole('button', { name: 'Chat' }).click();
  await pl.getByText('Lance rouillée').first().waitFor({ timeout: 10000 });
  await pl.getByRole('button', { name: 'Combat' }).click();
  await shot(gm, '125-gm-3d-combat');

  // Round 2 : retour a Ayla, qui monte a son tour sur l'estrade
  await gm.getByRole('button', { name: 'Combat' }).click();
  await gm.getByRole('button', { name: 'Tour suivant' }).click();
  await pl.getByText('C’est ton tour, Ayla Brisevent !').waitFor();
  await clickToken3d(pl, 'Ayla');
  await click3d(pl, 1785, 525, 1.5);
  await waitToken(pl, 'Ayla', 1785, 525, 1.5);
  await shot(pl, '126-player-3d-dais');

  // Vue de dessus + retour en 2D : la carte 2D suit les memes positions
  await pl.getByRole('button', { name: 'Vue de dessus' }).click();
  await shot(pl, '127-player-3d-top');
  await pl.getByRole('button', { name: 'Vue 3D' }).click();
  await pl.locator('[data-view3d]').waitFor({ state: 'detached' });
  await shot(pl, '128-player-2d');

  return {
    ayla: await tokenData(gm, 'Ayla'),
    gobelin: await tokenData(gm, 'Gobelin'),
  };
});
