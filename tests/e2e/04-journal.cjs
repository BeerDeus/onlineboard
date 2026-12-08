// Phase 4.1 — journal : page MJ, section secrete, revelation, « montrer aux joueurs », notes de joueur.
const { BASE, shot, signIn, createCampaign, join, run } = require('./lib.cjs');

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Chroniques de Brume');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);

  // MJ : nouvelle page avec section secrete
  await gm.goto(`${BASE}/app/c/${cid}/journal`);
  await gm.getByRole('button', { name: 'Nouvelle page' }).first().click();
  await gm.getByRole('button', { name: 'Modifier' }).click();
  await gm.getByLabel('Titre', { exact: true }).fill('La crypte de Valmont');
  await gm.getByLabel('Dossier').fill('Lieux');
  await gm
    .getByLabel('Contenu')
    .fill(
      '# Entrée\n\nUne odeur de **cire froide**. Jet de perception : [[1d20+2|Perception]].\n\n' +
        'Le gardien @[Martin le MJ] veille.\n\n:::secret Le passage\nUn levier derrière la statue ouvre la crypte.\n:::\n\n> Ne réveillez pas les morts.',
    );
  await gm.getByText('Enregistré').waitFor({ timeout: 10000 });
  await gm.getByRole('button', { name: 'Aperçu MJ' }).click();
  await gm.getByText('Secret MJ').waitFor();
  await shot(gm, '41-journal-gm-preview');
  await gm.getByRole('button', { name: 'Vue joueurs' }).click();
  if (await gm.getByText('Un levier derrière').count())
    throw new Error('Le secret apparait dans la vue joueurs');
  await gm.getByRole('button', { name: 'Toute la table' }).click();
  await gm.getByText('Enregistré').waitFor({ timeout: 10000 });
  await shot(gm, '42-journal-gm-editor', true);

  // Joueur : voit la page sans le secret
  await pl.goto(`${BASE}/app/c/${cid}/journal`);
  await pl.getByRole('button', { name: /La crypte de Valmont/ }).click();
  await pl.getByText('cire froide').waitFor();
  if (await pl.getByText('Un levier derrière').count()) throw new Error('Secret visible du joueur');
  await pl.getByRole('button', { name: 'Perception', exact: true }).click();
  await pl.getByText(/Perception : \d+/).waitFor();
  await shot(pl, '43-journal-player-before');

  // MJ revele la section
  await gm.getByRole('button', { name: 'Révéler' }).click();
  await gm.getByText('Enregistré').waitFor({ timeout: 10000 });
  await pl.getByText('Un levier derrière la statue').waitFor({ timeout: 10000 });
  await shot(pl, '44-journal-player-revealed');

  // Note de joueur
  await pl.getByRole('button', { name: 'Nouvelle note' }).click();
  await pl.getByRole('menuitem', { name: 'Note personnelle' }).click();
  await pl.getByRole('button', { name: 'Modifier' }).click();
  await pl.getByLabel('Titre', { exact: true }).fill('Mes soupçons');
  await pl.getByLabel('Contenu').fill('Le gardien ment. Voir @[La crypte de Valmont].');
  await pl.getByText('Enregistré').waitFor({ timeout: 10000 });
  await pl.getByRole('button', { name: 'Terminer' }).click();
  await pl.getByRole('button', { name: 'La crypte de Valmont', exact: true }).click();
  await pl.waitForURL(/journal\/[^/]+$/);
  await shot(pl, '45-journal-player-note');

  // Table : « montrer aux joueurs »
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.getByRole('button', { name: /Journal/ }).waitFor();
  await gm.getByRole('button', { name: /Journal/ }).click();
  await gm.getByRole('button', { name: /La crypte de Valmont/ }).click();
  await gm.getByRole('button', { name: 'Montrer aux joueurs' }).click();
  await pl.getByText('Le MJ vous montre').waitFor({ timeout: 10000 });
  await shot(pl, '46-showcase-player');
  await shot(gm, '47-showcase-gm');
  await pl.getByRole('button', { name: 'Fermer' }).first().click();
  // Le MJ ne voit pas la note personnelle d'Alice ? (le MJ voit tout : verification inverse)
  await gm.getByRole('button', { name: 'Retirer pour tout le monde' }).click();
  return { cid };
});
