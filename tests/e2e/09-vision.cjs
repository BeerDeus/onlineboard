// Phase 5.1 — murs, portes, brouillard (vision des jetons), deplacement bloque, obscurite et lumieres.
const { BASE, shot, signIn, createCampaign, join, initRules, run } = require('./lib.cjs');

/** Coordonnees ecran d'un point de scene. */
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
const tokenVisible = (page, name) =>
  page.evaluate((n) => {
    const s = [...window.__board.tokens.values()].find((t) => t.data.name.includes(n));
    return s ? s.visible : null;
  }, name);
const waitVisible = (page, name, v) =>
  page.waitForFunction(
    ([n, v]) => {
      const s = [...window.__board.tokens.values()].find((t) => t.data.name.includes(n));
      return s && s.visible === v;
    },
    [name, v],
    { timeout: 10000 },
  );

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'La Crypte des Cendres');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);
  await initRules(gm, cid);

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
  await newActor('Goule affamée');

  // ---- Scene avec brouillard
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByLabel('Brouillard').check();
  await gm.getByText('Mémoriser les zones explorées').waitFor();
  await gm.getByText('Toutes les scènes').click();
  await gm.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });

  // Jetons : Ayla dans la piece, la goule dehors a l'est
  await gm.getByRole('button', { name: /Fiches/ }).click();
  const board = gm.getByTestId('board');
  const toBoard = async (x, y) => {
    const p = await at(gm, x, y);
    const r = await board.boundingBox();
    return { x: p.x - r.x, y: p.y - r.y };
  };
  await gm
    .getByRole('button', { name: /Ayla Brisevent/ })
    .dragTo(board, { targetPosition: await toBoard(1050, 1050) });
  await gm
    .getByRole('button', { name: /Goule affamée/ })
    .dragTo(board, { targetPosition: await toBoard(1750, 1050) });
  await gm.waitForFunction(() => window.__board.tokens.size >= 2, null, { timeout: 10000 });
  await gm.keyboard.press('Escape');

  // ---- Murs : piece carree, porte a l'est
  await gm.getByRole('button', { name: 'Murs & portes' }).click();
  const click = async (x, y) => {
    const p = await at(gm, x, y);
    await gm.mouse.click(p.x, p.y);
    await gm.waitForTimeout(120);
  };
  for (const [x, y] of [
    [700, 700],
    [1400, 700],
    [1400, 1015],
    [1400, 1015],
  ])
    await click(x, y);
  await gm.getByRole('button', { name: 'Porte', exact: true }).click();
  await click(1400, 1015);
  await click(1400, 1085);
  await gm.getByRole('button', { name: 'Mur', exact: true }).click();
  for (const [x, y] of [
    [1400, 1085],
    [1400, 1400],
    [700, 1400],
    [700, 700],
    [700, 700],
  ])
    await click(x, y);
  await gm.getByText('6 segment(s)').waitFor({ timeout: 10000 });
  await shot(gm, '90-gm-walls');
  await gm.getByRole('button', { name: 'Fermer l’outil' }).click();

  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();

  // ---- Joueur : ne voit que la piece
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.waitForFunction(() => window.__board && window.__board.tokens.size >= 1, null, { timeout: 20000 });
  await waitVisible(pl, 'Ayla', true);
  await waitVisible(pl, 'Goule', false);
  await shot(pl, '91-player-fog');

  // Deplacement a travers un mur : refuse
  const from = await at(pl, 1015, 1015);
  const to = await at(pl, 1015, 1505);
  await pl.mouse.move(from.x, from.y);
  await pl.mouse.down();
  await pl.mouse.move(to.x, to.y, { steps: 8 });
  await pl.mouse.up();
  await pl.getByText('Un mur barre le passage.').waitFor({ timeout: 5000 });
  // La vue n'a pas traverse le mur pendant le glisser : le sud reste dans le brouillard
  const south = await pl.evaluate(() => {
    const v = window.__board.vision;
    const px = window.__board.app.renderer.extract.pixels({ target: v.fogRT });
    const i = (Math.floor(1700 * v.k) * px.width + Math.floor(1015 * v.k)) * 4;
    return px.pixels[i + 3];
  });
  if (south < 250) throw new Error(`Zone sud revelee pendant le glisser (alpha ${south})`);

  // Ouvrir la porte : la goule apparait dans l'axe
  const door = await at(pl, 1400, 1050);
  await pl.mouse.click(door.x, door.y);
  await waitVisible(pl, 'Goule', true);
  await shot(pl, '92-player-door-open');
  if ((await tokenVisible(pl, 'Ayla')) !== true) throw new Error('Ayla devrait etre visible');

  // ---- Obscurite : la goule disparait, puis une lumiere du MJ la revele
  await gm.getByRole('button', { name: 'Scènes' }).click();
  await gm
    .getByRole('button', { name: /Réglages/ })
    .first()
    .click();
  await gm.getByLabel('Obscurité').fill('0.85');
  await gm.getByText('Toutes les scènes').click();
  await waitVisible(pl, 'Goule', false);
  await gm.getByRole('button', { name: 'Lumières' }).click();
  await click(1750, 980);
  await gm.getByLabel('Lumière vive').waitFor();
  await waitVisible(pl, 'Goule', true);
  await gm.getByRole('button', { name: 'Fermer l’outil' }).click();
  await shot(gm, '93-gm-darkness');
  await shot(pl, '94-player-darkness-lit');
  return { cid };
});
