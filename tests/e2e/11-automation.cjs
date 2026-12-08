// Phase 5.3-5.4 + critere de phase 5 : donjon en vision limitee, pieges automatises (N2) et script (N3).
const { BASE, shot, signIn, createCampaign, join, initRules, run } = require('./lib.cjs');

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
    return s
      ? { x: s.data.x, y: s.data.y, bar: s.data.bar, conditions: s.data.conditions, visible: s.visible }
      : null;
  }, name);

/** Glisse un jeton jusqu'a (x, y) en coordonnees de scene. */
async function dragToken(page, name, x, y) {
  const t = await tokenData(page, name);
  const a = await at(page, t.x, t.y);
  const b = await at(page, x, y);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(
    ([n, x, y]) => {
      const s = [...window.__board.tokens.values()].find((t) => t.data.name.includes(n));
      return s && Math.abs(s.data.x - x) < 40 && Math.abs(s.data.y - y) < 40;
    },
    [name, x, y],
    { timeout: 8000 },
  );
}

const countText = (page, text) => page.evaluate((t) => document.body.textContent.split(t).length - 1, text);

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'La Crypte piégée');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);
  await initRules(gm, cid);

  // Personnage d'Alice
  await gm.goto(`${BASE}/app/c/${cid}/characters`);
  await gm.getByRole('button', { name: 'Nouveau PNJ' }).click();
  await gm.waitForURL((u) => /characters\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/characters'));
  await gm.getByLabel('Nom', { exact: true }).fill('Ayla Brisevent');
  await gm.getByLabel('Nom', { exact: true }).blur();
  await gm.getByRole('heading', { name: 'Ayla Brisevent' }).waitFor();
  await gm.getByRole('button', { name: 'Personnage joueur' }).click();
  await gm.getByRole('checkbox', { name: 'Alice' }).click();
  await gm.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 1);

  // ---- Scene en brouillard : une salle, une porte a l'est, un couloir
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByLabel('Brouillard').check();
  await gm.getByText('Toutes les scènes').click();
  await gm.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  await gm.getByRole('button', { name: /Fiches/ }).click();
  const board = gm.getByTestId('board');
  const p0 = await at(gm, 1050, 1050);
  const r0 = await board.boundingBox();
  await gm
    .getByRole('button', { name: /Ayla Brisevent/ })
    .dragTo(board, { targetPosition: { x: p0.x - r0.x, y: p0.y - r0.y } });
  await gm.waitForFunction(() => window.__board.tokens.size >= 1, null, { timeout: 10000 });
  await gm.keyboard.press('Escape');

  const click = async (x, y) => {
    const p = await at(gm, x, y);
    await gm.mouse.click(p.x, p.y);
    await gm.waitForTimeout(120);
  };
  await gm.getByRole('button', { name: 'Murs & portes' }).click();
  for (const [x, y] of [
    [700, 700],
    [1400, 700],
    [1400, 980],
    [1400, 980],
  ])
    await click(x, y);
  await gm.getByRole('button', { name: 'Porte', exact: true }).click();
  await click(1400, 980);
  await click(1400, 1120);
  await gm.getByRole('button', { name: 'Mur', exact: true }).click();
  for (const [x, y] of [
    [1400, 1120],
    [1400, 1400],
    [700, 1400],
    [700, 700],
    [700, 700],
  ])
    await click(x, y);
  await gm.getByText('6 segment(s)').waitFor({ timeout: 10000 });
  await gm.getByRole('button', { name: 'Fermer l’outil' }).click();

  // ---- Regions : dalle piegee puis autel
  await gm.getByRole('button', { name: 'Régions & pièges' }).click();
  const region = async (x0, y0, x1, y1, name) => {
    const a = await at(gm, x0, y0);
    const b = await at(gm, x1, y1);
    await gm.mouse.move(a.x, a.y);
    await gm.mouse.down();
    await gm.mouse.move(b.x, b.y, { steps: 6 });
    await gm.mouse.up();
    const input = gm.getByLabel('Nom de la région');
    await input.waitFor();
    await gm.waitForFunction(() =>
      document.querySelector('[aria-label="Nom de la région"]')?.value.startsWith('Région'),
    );
    await input.fill(name);
    await input.press('Enter');
    await gm.waitForFunction(
      (n) => document.querySelector('[aria-label="Nom de la région"]')?.value === n,
      name,
    );
  };
  await region(1470, 945, 1610, 1155, 'Dalle piégée');
  // Piege pre-rempli : message + 2d6, joueurs seulement, une fois
  await gm.getByRole('button', { name: 'Piège', exact: true }).click();
  const dlg = gm.getByRole('dialog');
  await dlg.getByLabel('Nom du déclencheur').waitFor();
  await shot(gm, '110-gm-trap-editor');
  await dlg.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Déclencheur créé.').waitFor();
  await gm.getByText('Piège — Dalle piégée').waitFor();
  await region(1750, 945, 1890, 1155, 'Autel');
  await shot(gm, '111-gm-regions');
  await gm.getByRole('button', { name: 'Fermer l’outil' }).click();

  // ---- Atelier : script N3 et declencheur de porte
  await gm.goto(`${BASE}/app/c/${cid}/automation`);
  await gm.getByRole('tab', { name: /Scripts/ }).click();
  await gm.getByRole('button', { name: 'Nouveau script' }).click();
  await gm.getByLabel('Code du script').waitFor();
  await gm.getByLabel('Nom du script').fill('Autel maudit');
  await gm
    .getByLabel('Code du script')
    .fill(
      [
        "// L'autel aveugle l'intrus et referme la porte derriere lui",
        'if (!ob.token) return;',
        "ob.chat('L’autel s’illumine sous ' + ob.token.name + ' !');",
        "ob.addCondition(ob.token, 'aveuglé');",
        "for (const d of ob.doors) ob.door(d.id, 'close');",
        "console.log('portes', ob.doors.length);",
      ].join('\n'),
    );
  await gm.getByText('enregistré', { exact: true }).waitFor({ timeout: 10000 });
  await gm.getByRole('button', { name: 'Tester (à blanc)' }).click();
  await gm.getByText(/✓ 3 action\(s\)/).waitFor();
  await shot(gm, '112-gm-script-editor');

  await gm.getByRole('tab', { name: /Déclencheurs/ }).click();
  await gm.getByRole('button', { name: 'Nouveau déclencheur' }).click();
  await dlg.getByLabel('Nom du déclencheur').fill('Grincement');
  await dlg.getByLabel('Événement', { exact: true }).selectOption('door-open');
  await dlg.getByLabel('Ajouter une action').selectOption('chat');
  await dlg.getByLabel('Texte du message').fill('Les gonds grincent… quelque chose a entendu.');
  await dlg.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Déclencheur créé.').waitFor();
  await shot(gm, '113-gm-automation-list');

  // Autel -> script, depuis la region a la table
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.waitForFunction(() => window.__board && window.__board.tokens.size >= 1, null, { timeout: 20000 });
  await gm.getByRole('button', { name: 'Régions & pièges' }).click();
  await click(1820, 1050);
  await gm.getByLabel('Nom de la région').waitFor();
  await gm.getByRole('button', { name: 'Déclencheur', exact: true }).click();
  await dlg.getByLabel('Ajouter une action').selectOption('script');
  await dlg.getByLabel('Script', { exact: true }).selectOption({ label: 'Autel maudit' });
  await dlg.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Déclencheur créé.').waitFor();
  await gm.getByRole('button', { name: 'Fermer l’outil' }).click();

  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();
  await gm.getByRole('button', { name: 'Tirages' }).click();
  await gm.getByText('● active ici').waitFor();

  // ---- Le joueur explore
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.waitForFunction(() => window.__board && window.__board.tokens.size >= 1, null, { timeout: 20000 });
  const start = await tokenData(pl, 'Ayla');
  const bar0 = (await tokenData(gm, 'Ayla')).bar;
  if (!bar0 || bar0.value <= 0) throw new Error(`Jauge de PV absente : ${JSON.stringify(bar0)}`);

  // Ouvre la porte : declencheur « Grincement »
  await pl.waitForTimeout(1200); // cadrage initial de la camera
  for (let i = 0; i < 4; i++) {
    const door = await at(pl, 1400, 1050);
    await pl.mouse.click(door.x, door.y);
    const open = await pl
      .waitForFunction(() => window.__board.walls.some((w) => w.kind === 'door' && w.open), null, {
        timeout: 2500,
      })
      .then(() => true)
      .catch(() => false);
    if (open) break;
  }
  await pl.getByText('Les gonds grincent… quelque chose a entendu').waitFor({ timeout: 10000 });

  // Marche sur la dalle : message, 2d6 de degats, une seule fois
  await dragToken(pl, 'Ayla', 1540, start.y);
  await pl.getByText('Un déclic sec sous les pieds de Ayla Brisevent…').waitFor({ timeout: 10000 });
  await pl.getByText('Piège → Ayla Brisevent').waitFor();
  await gm.waitForFunction(
    (v) => {
      const s = [...window.__board.tokens.values()].find((t) => t.data.name.includes('Ayla'));
      return s?.data.bar && s.data.bar.value < v;
    },
    bar0.value,
    { timeout: 10000 },
  );
  const bar1 = (await tokenData(gm, 'Ayla')).bar;
  await shot(pl, '114-player-trap');

  // L'autel : le script aveugle Ayla et referme la porte
  await dragToken(pl, 'Ayla', 1820, start.y);
  await pl.getByText('L’autel s’illumine sous Ayla Brisevent !').waitFor({ timeout: 10000 });
  await pl.waitForFunction(
    () => {
      const s = [...window.__board.tokens.values()].find((t) => t.data.name.includes('Ayla'));
      return s?.data.conditions.includes('aveuglé');
    },
    null,
    { timeout: 10000 },
  );
  await pl.waitForFunction(
    () => window.__board.walls.filter((w) => w.kind === 'door').every((w) => !w.open),
    null,
    {
      timeout: 10000,
    },
  );

  // Retour sur la dalle : le piege « une fois » ne rejoue pas
  await dragToken(pl, 'Ayla', 1540, start.y);
  await pl.waitForTimeout(2500);
  const clicks = await countText(pl, 'Un déclic sec sous les pieds');
  if (clicks !== 1) throw new Error(`Le piege s'est declenche ${clicks} fois`);
  // Les notes d'execution du MJ restent invisibles des joueurs
  if ((await countText(pl, '⚙')) !== 0) throw new Error('Note du MJ visible du joueur');
  await gm.getByRole('button', { name: 'Chat' }).click();
  await gm.getByText('⚙ « Piège — Dalle piégée » — Ayla Brisevent').waitFor({ timeout: 5000 });
  await shot(pl, '115-player-altar');
  await shot(gm, '116-gm-after');
  return { pv: [bar0.value, bar1.value] };
});
