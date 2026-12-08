// Phase 4.4 — tables aleatoires (ponderees, par jet, imbriquees), paquets de cartes (main privee), macros & barre rapide.
const { BASE, shot, signIn, createCampaign, join, run } = require('./lib.cjs');

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Les Brumes de Saint-Aubin');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);

  // ---- Atelier : table ponderee « Butin » (publique)
  await gm.goto(`${BASE}/app/c/${cid}/tables`);
  await gm.getByRole('button', { name: 'Créer une table' }).click();
  await gm.getByLabel('Nom de la table').fill('Butin');
  await gm.getByRole('button', { name: 'Ligne', exact: true }).click();
  await gm.getByLabel('Résultat 1').fill('[[1d6]] pièces d’argent');
  await gm.getByLabel('Poids de la ligne 1').fill('3');
  await gm.getByRole('button', { name: 'Ligne', exact: true }).click();
  await gm.getByLabel('Résultat 2').fill('Une perle noire');
  await gm.getByText('Visible et tirable par les joueurs').click();
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Table enregistrée.').waitFor();

  // ---- Table par jet « Rencontres » importee, avec tirage imbrique
  await gm.getByRole('button', { name: 'Nouvelle table' }).click();
  await gm.getByText('Nouveau…').waitFor();
  await gm.getByLabel('Nom de la table').fill('Rencontres des brumes');
  await gm.getByLabel('Tirage').fill('1d6');
  await gm.getByRole('button', { name: 'Importer du texte' }).click();
  await gm
    .getByLabel('Texte à importer')
    .fill('1-2 Rien que le clapotis\n3-5 Des contrebandiers avec [[table:Butin]]\n6 Le Passeur');
  await gm.getByRole('button', { name: 'Ajouter 3 lignes' }).click();
  await gm.getByText('3–5').waitFor();
  await gm.getByText('Visible et tirable par les joueurs').click();
  await gm.getByRole('button', { name: 'Tirage d’essai' }).click();
  await gm.locator('p', { hasText: /^Aperçu/ }).waitFor();
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Table enregistrée.').waitFor();
  await shot(gm, '71-gm-table-editor', true);

  // ---- Paquet « Tarot des brumes » (public)
  await gm.getByRole('button', { name: /Paquets de cartes/ }).click();
  await gm.getByRole('button', { name: 'Créer un paquet' }).click();
  await gm.getByText('Nouveau…').waitFor();
  await gm.getByLabel('Nom du paquet').fill('Tarot des brumes');
  for (let i = 0; i < 3; i++) await gm.getByRole('button', { name: 'Ajouter une carte' }).click();
  await gm.getByLabel('Nom de la carte 1').fill('La Lanterne');
  await gm.getByLabel('Texte de la carte 1').fill('Révèle un secret de la scène.');
  await gm.getByLabel('Nom de la carte 2').fill('Le Noyé');
  await gm.getByLabel('Nom de la carte 3').fill('La Marée');
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Paquet enregistré.').waitFor();
  await gm.getByText('Pioche', { exact: true }).waitFor();
  await shot(gm, '72-gm-deck-editor', true);

  // ---- Table de jeu
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByText('Toutes les scènes').click();
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();

  await pl.goto(`${BASE}/play/${cid}`);
  await pl.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  await pl.getByRole('button', { name: 'Tirages' }).click();
  await pl.getByRole('button', { name: 'Tirer dans Rencontres des brumes' }).click();
  await pl.getByRole('button', { name: 'Chat' }).click();
  await pl
    .locator('li', { hasText: 'Rencontres des brumes' })
    .getByText(/^\[\d\]/)
    .waitFor();

  // Pioche, main privee, carte jouee
  await pl.getByRole('button', { name: 'Tirages' }).click();
  await pl.getByRole('button', { name: 'Piocher' }).click();
  await pl.getByText('Ma main (1)').waitFor();
  await pl.getByRole('button', { name: 'Piocher' }).click();
  await pl.getByText('Ma main (2)').waitFor();
  await pl.getByText('1 en pioche · 0 défaussée').waitFor();
  await shot(pl, '73-player-hand');

  // Le MJ voit la main d'Alice et distribue la derniere carte... a Alice
  await gm.getByRole('button', { name: 'Tirages' }).click();
  await gm.getByText('Mains des joueurs').waitFor();
  await gm.getByRole('button', { name: 'Distribuer Tarot des brumes' }).click();
  await gm.getByRole('menuitem', { name: 'Donner une carte à Alice' }).click();
  await pl.getByText('Ma main (3)').waitFor();
  await pl.getByText('0 en pioche').waitFor();

  // Alice joue sa premiere carte
  const firstCard = pl.locator('li button[aria-expanded]').first();
  const cardName = (await firstCard.innerText()).trim();
  await firstCard.click();
  await pl.getByRole('button', { name: 'Jouer' }).click();
  await pl.getByText('Ma main (2)').waitFor();
  await gm
    .getByText('2 en pioche')
    .waitFor({ state: 'detached' })
    .catch(() => {});
  await gm.getByText('0 en pioche · 1 défaussée').waitFor();
  await gm.getByRole('button', { name: 'Chat' }).click();
  await gm.locator('li', { hasText: 'Carte jouée · Tarot des brumes' }).getByText(cardName).waitFor();

  // ---- Commandes de chat
  await pl.getByRole('button', { name: 'Chat' }).click();
  await pl.getByLabel('Message', { exact: true }).fill('/table butin');
  await pl.getByLabel('Message', { exact: true }).press('Enter');
  await pl.locator('li', { hasText: 'Butin' }).first().waitFor();
  await pl.getByLabel('Message', { exact: true }).fill('/me lève sa lanterne vers le brouillard');
  await pl.getByLabel('Message', { exact: true }).press('Enter');
  await gm.getByText('lève sa lanterne vers le brouillard').waitFor();

  // ---- Macro sur la barre rapide (touche 1)
  await pl.getByRole('button', { name: 'Emplacement 1 vide' }).click();
  await pl.getByLabel('Nom', { exact: true }).fill('Coup de rame');
  await pl.getByLabel('Commandes').fill('/r 1d20+2 # Coup de rame\n/table Butin');
  await pl.getByRole('button', { name: 'Enregistrer' }).click();
  await pl.getByRole('button', { name: 'Macro Coup de rame' }).waitFor();
  await pl.locator('[data-testid=board]').click({ position: { x: 300, y: 300 } });
  await pl.keyboard.press('1');
  await gm
    .getByText(/Coup de rame/)
    .first()
    .waitFor();
  await gm.waitForFunction(() => document.body.innerText.toLowerCase().split('butin').length >= 3);
  await shot(pl, '74-player-hotbar');
  await shot(gm, '75-gm-chat-draws');
  return { cid, cardName };
});
