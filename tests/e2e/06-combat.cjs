// Phase 4.3 — tracker de combat : initiative (jet du systeme), ordre, tours, effets, combattant cache.
const { BASE, shot, signIn, createCampaign, join, initRules, run } = require('./lib.cjs');

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Le Gué des Ossements');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);
  await initRules(gm, cid);

  // Jet d'initiative personnalise (+100 pour le reconnaitre)
  await gm.getByRole('button', { name: 'Jets & jauge' }).click();
  await gm.getByLabel('Jet d’initiative').fill('1d20 + @initiative + 100');
  await gm.getByLabel('Jet d’initiative').blur();
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Tout est enregistré.').waitFor();

  // Deux fiches : Ayla (PJ d'Alice) et un gobelin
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
  await newActor('Gobelin chapardeur');

  // Table : scene + jetons lies
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByText('Toutes les scènes').click();
  await gm.getByRole('button', { name: /Fiches/ }).click();
  const board = gm.getByTestId('board');
  await gm
    .getByRole('button', { name: /Ayla Brisevent/ })
    .dragTo(board, { targetPosition: { x: 400, y: 300 } });
  await gm
    .getByRole('button', { name: /Gobelin chapardeur/ })
    .dragTo(board, { targetPosition: { x: 600, y: 300 } });
  await gm.waitForFunction(() => window.__board && window.__board.tokens.size >= 2, null, { timeout: 10000 });
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();

  // Preparation du combat
  await gm.getByRole('button', { name: 'Combat' }).click();
  await gm.getByRole('button', { name: 'Ajouter les jetons de la scène' }).click();
  await gm.getByText('En préparation').waitFor();
  await gm.getByLabel('Nom du combattant').fill('Ogre des brumes');
  await gm.getByLabel('Nom du combattant').press('Enter');
  await gm.getByText('Ogre des brumes').waitFor();
  await gm.getByRole('button', { name: 'Actions pour Gobelin chapardeur' }).click();
  await gm.getByRole('menuitem', { name: 'Cacher aux joueurs' }).click();
  await gm.locator('ol li', { hasText: 'Gobelin chapardeur' }).locator('svg.lucide-eye-off').waitFor();
  await gm.getByLabel('Initiative de Ogre des brumes', { exact: true }).fill('5');
  await gm.getByLabel('Initiative de Ogre des brumes', { exact: true }).press('Enter');

  // Joueur : rejoint la table, lance sa propre initiative
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.waitForFunction(() => window.__board && window.__board.tokens.size >= 1, null, { timeout: 20000 });
  await pl.getByRole('button', { name: 'Combat' }).click();
  await pl.getByText('En préparation').waitFor();
  await pl.getByText('Ogre des brumes').waitFor();
  if (await pl.getByText('Gobelin chapardeur').count()) throw new Error('Combattant cache visible du joueur');
  await pl.getByRole('button', { name: 'Initiative', exact: true }).click();
  await gm.waitForFunction(
    () => {
      const v = document.querySelector('input[aria-label="Initiative de Ayla Brisevent"]')?.value;
      return v && Number(v) > 90;
    },
    null,
    { timeout: 10000 },
  );

  // MJ : initiatives restantes, lancement
  await gm.getByRole('button', { name: 'Lancer les initiatives manquantes' }).click();
  await gm.waitForFunction(
    () => !!document.querySelector('input[aria-label="Initiative de Gobelin chapardeur"]')?.value,
  );
  // Gobelin a 50 pour passer apres Ayla mais avant l'ogre
  await gm.getByLabel('Initiative de Gobelin chapardeur', { exact: true }).fill('50');
  await gm.getByLabel('Initiative de Gobelin chapardeur', { exact: true }).press('Enter');
  await gm.waitForFunction(
    () => document.querySelector('input[aria-label="Initiative de Gobelin chapardeur"]')?.value === '50',
    null,
    { timeout: 5000 },
  );
  await gm.getByRole('button', { name: 'Lancer le combat' }).click();
  await gm.getByText('Round 1').first().waitFor();
  await gm.waitForFunction(() => window.__board.turnId != null);
  await shot(gm, '61-gm-combat');

  // Ayla commence ; le joueur voit son tour
  await pl.getByText('C’est ton tour, Ayla Brisevent !').waitFor();
  await shot(pl, '62-player-turn');

  // MJ : effet de 1 round sur Ayla, qui expire a la fin de son tour
  await gm.getByRole('button', { name: 'Actions pour Ayla Brisevent' }).click();
  await gm.getByRole('menuitem', { name: 'Ajouter un effet…' }).click();
  await gm.getByLabel('Nom de l’effet').fill('Béni');
  await gm.getByLabel('Durée en rounds').fill('1');
  await gm.getByRole('button', { name: 'Appliquer' }).click();
  await pl.getByText('Béni').first().waitFor();
  await pl.getByRole('button', { name: 'Fin de mon tour' }).click();
  await pl.getByText('C’est ton tour').waitFor({ state: 'detached' });
  await gm
    .getByText('Béni')
    .first()
    .waitFor({ state: 'detached', timeout: 10000 })
    .catch(() => {});
  const stillBlessed = await gm.locator('ol li', { hasText: 'Ayla Brisevent' }).getByText('Béni').count();
  if (stillBlessed) throw new Error('Effet non expire');

  // Le tour passe au gobelin (cache) puis a l'ogre
  const activeRow = (name) =>
    gm.waitForFunction(
      (n) =>
        [...document.querySelectorAll('ol li')].some(
          (li) => li.className.includes('border-l-ochre-400') && li.textContent.includes(n),
        ),
      name,
    );
  await activeRow('Gobelin chapardeur');
  await gm.getByRole('button', { name: 'Tour suivant' }).click();
  await activeRow('Ogre des brumes');
  await gm.getByRole('button', { name: 'Tour suivant' }).click();
  await gm.getByText('Round 2').first().waitFor();
  await pl.getByText('C’est ton tour, Ayla Brisevent !').waitFor();
  await shot(pl, '63-player-round2');
  await shot(gm, '64-gm-round2');

  // Fin du combat
  await gm.getByRole('button', { name: 'Terminer le combat' }).click();
  const confirm = gm.getByRole('button', { name: 'Terminer', exact: true });
  if (await confirm.count())
    await confirm
      .last()
      .click()
      .catch(() => {});
  await pl.getByText('Aucun combat en cours. Les armes restent au fourreau.').waitFor();
  return { cid };
});
