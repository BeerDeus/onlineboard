// Phase 4.5 — graphe de scenario : noeuds, suites conditionnelles, liens a la souris, « Lancer cette scene »
// (carte activee, aide de jeu montree aux joueurs, annonce dans le chat).
const { BASE, shot, signIn, createCampaign, join, run } = require('./lib.cjs');

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Le Port englouti');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);

  // ---- Une aide de jeu (encore secrete) et une carte
  await gm.goto(`${BASE}/app/c/${cid}/journal`);
  await gm.getByRole('button', { name: 'Aide de jeu' }).click();
  await gm.getByRole('button', { name: 'Modifier' }).click();
  await gm.getByLabel('Titre', { exact: true }).fill('La lettre du passeur');
  await gm.getByLabel('Contenu').fill('« Rendez-vous à l’entrepôt n°7, à marée basse. »');
  await gm.getByText('Enregistré').waitFor({ timeout: 10000 });

  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();

  // ---- Le joueur n'a pas acces a l'atelier
  await pl.goto(`${BASE}/app/c/${cid}`);
  if (await pl.getByRole('link', { name: 'Scénario' }).count())
    throw new Error('Lien Scénario visible du joueur');

  // ---- Graphe
  await gm.goto(`${BASE}/app/c/${cid}/scenario`);
  await gm.getByText('Une page blanche').waitFor({ timeout: 20000 });
  await shot(gm, '80-scenario-empty');
  await gm.getByRole('button', { name: 'Premier chapitre' }).first().click();
  const title = gm.getByLabel('Titre', { exact: true });
  await title.waitFor();
  await title.fill('Arrivée au port');
  await gm.getByText('Enregistré', { exact: true }).waitFor({ timeout: 10000 });

  await gm.getByLabel('Condition de la nouvelle suite').fill('ils suivent la lettre');
  await gm.getByRole('button', { name: 'Suite', exact: true }).click();
  await gm.locator('.react-flow__node').nth(1).waitFor();
  await gm.waitForFunction(
    () => document.querySelector('input[maxlength="120"]')?.value === 'Nouvelle scène',
  );
  await title.fill('L’entrepôt n°7');
  const sceneSelect = gm.getByLabel('Carte à activer');
  const sceneValue = await sceneSelect.locator('option').nth(1).getAttribute('value');
  await sceneSelect.selectOption(sceneValue);
  await gm.getByRole('button', { name: /Aides de jeu à révéler/ }).click();
  await gm.getByRole('checkbox', { name: 'La lettre du passeur' }).check();
  await gm.getByLabel('Notes du MJ').fill('Les contrebandiers attendent derrière les caisses.');
  await gm.getByText('Enregistré', { exact: true }).waitFor({ timeout: 10000 });

  // Deuxieme branche depuis le chapitre
  await gm.locator('.react-flow__node', { hasText: 'Arrivée au port' }).click();
  await gm.getByLabel('Condition de la nouvelle suite').fill('ils brûlent la lettre');
  await gm.getByRole('button', { name: 'Suite', exact: true }).click();
  await gm.locator('.react-flow__node').nth(2).waitFor();
  await gm.waitForFunction(
    () => document.querySelector('input[maxlength="120"]')?.value === 'Nouvelle scène',
  );
  await title.fill('Le naufrage');
  await gm.getByLabel('Type').selectOption('ending');
  await gm.getByText('Enregistré', { exact: true }).waitFor({ timeout: 10000 });
  await gm.locator('.react-flow__edge').nth(1).waitFor();
  if ((await gm.locator('.react-flow__edge').count()) !== 2) throw new Error('2 liens attendus');
  await gm.getByText('ils brûlent la lettre').waitFor();

  // Lien a la souris : entrepot -> naufrage
  const src = gm
    .locator('.react-flow__node', { hasText: 'L’entrepôt n°7' })
    .locator('.react-flow__handle.source');
  const dst = gm
    .locator('.react-flow__node', { hasText: 'Le naufrage' })
    .locator('.react-flow__handle.target');
  const a = await src.boundingBox();
  const b = await dst.boundingBox();
  await gm.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(b.x + b.width / 2 - 20, b.y + b.height / 2, { steps: 12 });
  await gm.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await gm.mouse.up();
  await gm.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 3, null, {
    timeout: 10000,
  });

  // Glisser un noeud : la position est persistee
  const node = gm.locator('.react-flow__node', { hasText: 'Le naufrage' });
  const before = await node.getAttribute('style');
  const box = await node.boundingBox();
  await gm.mouse.move(box.x + 40, box.y + 20);
  await gm.mouse.down();
  await gm.mouse.move(box.x + 40, box.y + 140, { steps: 10 });
  await gm.mouse.up();
  await gm.waitForTimeout(800);
  await gm.reload();
  await gm.locator('.react-flow__node', { hasText: 'Le naufrage' }).waitFor();
  const after = await gm.locator('.react-flow__node', { hasText: 'Le naufrage' }).getAttribute('style');
  const ty = (s) => Number(/translate\([^,]+,\s*([-\d.]+)px/.exec(s)?.[1]);
  if (!(ty(after) - ty(before) > 60)) throw new Error(`Position non persistee (${before} -> ${after})`);
  await shot(gm, '81-scenario-graph');

  // ---- Lancer l'entrepot pendant que le joueur est a la table
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.getByRole('button', { name: /Journal/ }).waitFor({ timeout: 20000 });
  await gm.locator('.react-flow__node', { hasText: 'Arrivée au port' }).click();
  await gm.getByRole('button', { name: 'Lancer cette scène' }).click();
  await gm.getByText('« Arrivée au port » est lancée.').waitFor({ timeout: 10000 });
  await gm.locator('.react-flow__node', { hasText: 'L’entrepôt n°7' }).click();
  await gm.getByText('Les contrebandiers attendent').waitFor();
  await gm.getByRole('button', { name: 'Lancer cette scène' }).click();
  await gm.getByText('« L’entrepôt n°7 » est lancée.').waitFor({ timeout: 10000 });
  await pl.getByText('Le MJ vous montre').waitFor({ timeout: 15000 });
  await pl.getByText('Rendez-vous à l’entrepôt').waitFor();
  await pl.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  await shot(pl, '82-scenario-player-launched');
  await pl.getByRole('button', { name: 'Fermer' }).first().click();
  await pl.getByRole('button', { name: 'Chat' }).click();
  await pl.getByText('— L’entrepôt n°7 —').waitFor({ timeout: 10000 });

  // Statuts : chapitre joue, entrepot en cours
  await gm
    .locator('.react-flow__node', { hasText: 'Arrivée au port' })
    .getByText('Jouée')
    .waitFor({ timeout: 10000 });
  await gm.locator('.react-flow__node', { hasText: 'L’entrepôt n°7' }).getByText('En cours').waitFor();
  await shot(gm, '83-scenario-launched');

  // Depuis la table : fil du scenario dans l'onglet Scenes
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scènes' }).click();
  const quick = gm.getByRole('region', { name: 'Fil du scénario' });
  await quick.getByText('L’entrepôt n°7').waitFor({ timeout: 15000 });
  await shot(gm, '84-scenario-table-quick');
  await quick.getByRole('button', { name: 'Lancer Le naufrage' }).click();
  await quick.getByText('Le naufrage').first().waitFor();
  await pl.getByText('— Le naufrage —').waitFor({ timeout: 10000 });
  await gm.goto(`${BASE}/app/c/${cid}/scenario`);

  // Suppression d'un lien (clavier) puis d'un noeud
  await gm.locator('.react-flow__node', { hasText: 'Le naufrage' }).click();
  await gm.getByRole('button', { name: 'Supprimer le nœud' }).click();
  await gm.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await gm.waitForFunction(() => document.querySelectorAll('.react-flow__node').length === 2, null, {
    timeout: 10000,
  });
  if ((await gm.locator('.react-flow__edge').count()) !== 1)
    throw new Error('Liens orphelins apres suppression');
  return { cid };
});
