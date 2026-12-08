// Phase 4.2 — catalogue d'objets, « donner à », sac du personnage, bestiaire (etiquettes, duplication).
const { BASE, shot, signIn, createCampaign, join, initRules, run } = require('./lib.cjs');

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Les Mines d’Argent');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);
  await initRules(gm, cid);

  // Fiche d'Alice creee par le MJ (PJ controle par Alice)
  await gm.goto(`${BASE}/app/c/${cid}/characters`);
  await gm.getByRole('button', { name: 'Nouveau PNJ' }).click();
  await gm.waitForURL(/characters\/[^/]+$/);
  const aid = gm.url().split('/').pop();
  await gm.getByLabel('Nom', { exact: true }).fill('Ayla Brisevent');
  await gm.getByLabel('Nom', { exact: true }).blur();
  await gm.getByRole('button', { name: 'Personnage joueur' }).click();
  await gm.getByRole('checkbox', { name: 'Alice' }).click();
  await gm.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 1);
  await gm.getByRole('checkbox', { name: 'Fiche visible de toute la table' }).click();
  await gm.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 2);

  // Bestiaire : un gobelin etiquete puis duplique
  await gm.goto(`${BASE}/app/c/${cid}/characters`);
  await gm.getByRole('button', { name: 'Nouveau PNJ' }).click();
  await gm.waitForURL((u) => u.pathname.split('/').pop() !== 'characters' && !u.pathname.endsWith(aid));
  await gm.getByLabel('Nom', { exact: true }).fill('Gobelin');
  await gm.getByLabel('Nom', { exact: true }).blur();
  await gm.getByText('Gobelin').first().waitFor();
  const tagInput = gm.getByLabel('Étiquette du bestiaire');
  await tagInput.fill('gobelinoïde');
  await tagInput.press('Enter');
  await gm.getByText('gobelinoïde').waitFor();
  await gm.getByRole('button', { name: 'Dupliquer la fiche' }).click();
  await gm.getByText('Fiche dupliquée.').waitFor();
  await gm.getByRole('heading', { name: 'Gobelin (2)' }).waitFor();
  await gm.goto(`${BASE}/app/c/${cid}/characters`);
  await gm.getByText('Gobelin (2)').waitFor();
  await shot(gm, '51-bestiary');

  // Catalogue : epee + potion
  await gm.goto(`${BASE}/app/c/${cid}/items`);
  await gm.getByRole('button', { name: 'Créer un objet' }).click();
  await gm.getByLabel('Nom').fill('Épée longue');
  await gm.getByLabel('Catégorie').fill('Arme');
  await gm.getByLabel('Poids').fill('1.5');
  await gm.getByLabel('Valeur').fill('15 po');
  await gm.getByLabel('Jet associé').fill('1d8 + @for.mod');
  await gm.getByLabel('Description').fill('Lame d’acier de **Valcendre**. Polyvalente : [[1d10]].');
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByRole('button', { name: 'Épée longue' }).waitFor();
  await gm.getByRole('button', { name: 'Nouvel objet' }).click();
  await gm.getByLabel('Nom').fill('Potion de soins');
  await gm.getByLabel('Catégorie').fill('Consommable');
  await gm.getByLabel('Jet associé').fill('2d4+2');
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByRole('button', { name: 'Potion de soins' }).waitFor();
  // Jet invalide refuse
  await gm.getByRole('button', { name: 'Nouvel objet' }).click();
  await gm.getByLabel('Nom').fill('Bizarre');
  await gm.getByLabel('Jet associé').fill('1d');
  if (await gm.getByRole('button', { name: 'Enregistrer' }).isEnabled())
    throw new Error('Jet invalide accepte');
  await gm.getByRole('button', { name: 'Annuler' }).click();
  await gm.getByRole('button', { name: 'Épée longue' }).click();
  await shot(gm, '52-items-catalog');

  // Donner l'epee a Ayla, 2 potions aussi
  await gm.getByRole('button', { name: 'Donner à…' }).first().click();
  await gm.getByRole('button', { name: /Ayla Brisevent/ }).click();
  await gm.getByText('Épée longue ×1 → Ayla Brisevent').waitFor();
  const potionCard = gm.locator('article', { hasText: 'Potion de soins' });
  await potionCard.getByRole('button', { name: 'Donner à…' }).click();
  await gm.getByLabel('Quantité').fill('2');
  await gm.getByRole('button', { name: /Ayla Brisevent/ }).click();
  await gm.getByText('Potion de soins ×2 → Ayla Brisevent').waitFor();

  // Joueur : sac
  await pl.goto(`${BASE}/app/c/${cid}/characters/${aid}`);
  await pl.getByRole('button', { name: 'Sac' }).click();
  await pl.getByText('Épée longue').waitFor();
  await pl.getByRole('button', { name: 'Équiper Épée longue' }).click();
  await pl.getByRole('button', { name: 'Déséquiper Épée longue' }).waitFor();
  await pl.getByRole('button', { name: 'Jet de Épée longue' }).click();
  await pl.getByText(/Épée longue : \d+/).waitFor();
  await pl.getByRole('button', { name: 'Un de moins : Potion de soins' }).click();
  await pl.getByText('×1').nth(1).waitFor();
  await pl.getByLabel('Nouvel objet libre').fill('Corde de chanvre');
  await pl.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await pl.getByText('Corde de chanvre').waitFor();
  await pl.getByRole('button', { name: 'Épée longue Arme' }).click();
  await pl.getByText('Valcendre').waitFor();
  await shot(pl, '53-player-bag', true);
  // Le joueur n'a pas acces au catalogue
  await pl.goto(`${BASE}/app/c/${cid}/items`);
  await pl.waitForTimeout(1500);
  await shot(pl, '54-player-items-denied');

  // Le MJ voit les changements du joueur en direct
  await gm.goto(`${BASE}/app/c/${cid}/characters/${aid}`);
  await gm.getByRole('button', { name: 'Sac' }).click();
  await gm.getByText('Corde de chanvre').waitFor();
  await gm.getByRole('button', { name: 'Déséquiper Épée longue' }).waitFor();
  return { cid, aid };
});
