// Phase 7.2 : export JSON, duplication, import d'archive, modeles communautaires.
// Les fichiers de la bibliotheque doivent etre recopies dans chaque nouvelle campagne.
const fs = require('fs');
const path = require('path');
const { BASE, OUT, shot, signIn, createCampaign, join, initRules, run } = require('./lib.cjs');
const { crypt } = require('./models.cjs');

const enc = (cid) => `campaigns%2F${cid}%2F`;
const cidOf = (page) => new URL(page.url()).pathname.split('/')[3];

/** URL des vignettes / fichiers affiches dans la bibliotheque. */
const libraryUrls = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('main img')].map((i) => i.src).filter((s) => s.includes('/o/')),
  );

async function checkCopy(page, cid, label) {
  // Bibliotheque : 2 fichiers, servis depuis la nouvelle campagne
  await page.goto(`${BASE}/app/c/${cid}/library`);
  await page.getByText('crypte.glb').first().waitFor({ timeout: 15000 });
  await page.getByText('carte.png').first().waitFor();
  await page.waitForFunction(() => document.querySelectorAll('main img[src*="/o/"]').length >= 2, null, {
    timeout: 15000,
  });
  const urls = await libraryUrls(page);
  if (!urls.length || !urls.every((u) => u.includes(enc(cid)))) {
    throw new Error(`${label} : fichiers non recopies ${JSON.stringify(urls)}`);
  }
  // Fiches et journal
  await page.goto(`${BASE}/app/c/${cid}/characters`);
  await page.getByText('Sire Corbin').first().waitFor({ timeout: 15000 });
  await page.getByText('Ayla Brisevent').first().waitFor();
  await page.goto(`${BASE}/app/c/${cid}/journal`);
  await page
    .getByRole('button', { name: /Le phare noyé/ })
    .first()
    .waitFor({ timeout: 15000 });
  // Table : scene, jeton et fond
  await page.goto(`${BASE}/play/${cid}`);
  await page.waitForFunction(() => window.__board && window.__board.tokens.size >= 1, null, {
    timeout: 20000,
  });
  return urls.length;
}

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm', { width: 1440, height: 900 }, { acceptDownloads: true });
  if (process.env.DEBUG_E2E)
    gm.on('console', (m) => m.type() === 'warning' && console.log('[gm warn]', m.text()));
  const pl = await mk('player');
  const other = await mk('other');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Les Brumes d’Ébène');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);
  await initRules(gm, cid);

  // ---- Contenu : bibliotheque (image + modele 3D), couverture, fiches, journal, scene + jeton
  const png = path.join(OUT, 'carte.png');
  await gm.screenshot({ path: png, clip: { x: 0, y: 0, width: 320, height: 200 } });
  const glb = crypt(path.join(OUT, 'crypte.glb'));
  await gm.goto(`${BASE}/app/c/${cid}/library`);
  await gm.getByRole('button', { name: 'Importer des fichiers' }).waitFor();
  await gm.locator('input[type=file]').setInputFiles([png, glb]);
  await gm.getByText('Envois terminés').waitFor({ timeout: 60000 });
  await gm.getByText('carte.png').first().click();
  await gm.getByRole('button', { name: 'Utiliser comme couverture' }).click();
  await gm.getByText('Couverture de la campagne mise à jour.').waitFor();
  await gm.keyboard.press('Escape');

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
  await newActor('Sire Corbin');
  await newActor('Ayla Brisevent', 'Alice');

  await gm.goto(`${BASE}/app/c/${cid}/journal`);
  await gm.getByRole('button', { name: 'Nouvelle page' }).first().click();
  await gm.getByRole('button', { name: 'Modifier' }).click();
  await gm.getByLabel('Titre', { exact: true }).fill('Le phare noyé');
  await gm
    .getByLabel('Contenu')
    .fill('La lanterne brûle encore.\n\n:::secret Le gardien\nIl est mort depuis un siècle.\n:::');
  await gm.getByText('Enregistré').waitFor({ timeout: 10000 });

  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByText('Toutes les scènes').click();
  await gm.getByRole('button', { name: /Fiches/ }).click();
  const board = gm.getByTestId('board');
  const box = await board.boundingBox();
  await gm
    .getByRole('button', { name: /Sire Corbin/ })
    .dragTo(board, { targetPosition: { x: box.width / 2, y: box.height / 2 } });
  await gm.waitForFunction(() => window.__board.tokens.size >= 1, null, { timeout: 10000 });

  // ---- Export JSON
  await gm.goto(`${BASE}/app/c/${cid}/settings`);
  const downloading = gm.waitForEvent('download', { timeout: 60000 });
  await gm.getByRole('button', { name: 'Exporter (JSON)' }).click();
  const toast = gm.locator('[data-sonner-toast]').first();
  const download = await Promise.race([
    downloading,
    toast.waitFor({ timeout: 60000 }).then(async () => {
      const text = await toast.textContent();
      if (!text.includes('Archive')) throw new Error(`Export : ${text}`);
      return downloading;
    }),
  ]);
  const archivePath = path.join(OUT, download.suggestedFilename());
  await download.saveAs(archivePath);
  const archive = JSON.parse(fs.readFileSync(archivePath, 'utf8'));
  const paths = archive.docs.map((d) => d.path);
  const has = (re) => paths.some((p) => re.test(p));
  for (const re of [
    /^system\/main$/,
    /^assets\//,
    /^scenes\/[^/]+$/,
    /^scenes\/[^/]+\/tokens\//,
    /^actors\//,
    /^journal\/[^/]+\/private\/gm$/,
  ]) {
    if (!has(re)) throw new Error(`Export incomplet : ${re}`);
  }
  if (archive.files.length < 3) throw new Error(`Manifeste : ${archive.files.length} fichier(s)`);
  if (paths.some((p) => /^(members|invites|chat)\//.test(p))) throw new Error('Export : donnees de membres');
  if (!download.suggestedFilename().startsWith('les-brumes-d-ebene-')) throw new Error('Nom d’archive');
  await shot(gm, '140-settings-transfer');

  // ---- Duplication
  await gm.getByRole('button', { name: 'Dupliquer la campagne' }).click();
  await gm.waitForURL((u) => /\/app\/c\/[^/]+$/.test(u.pathname) && !u.pathname.includes(cid), {
    timeout: 60000,
  });
  const dupCid = cidOf(gm);
  await gm.getByRole('heading', { name: 'Les Brumes d’Ébène (copie)' }).first().waitFor();
  const dupFiles = await checkCopy(gm, dupCid, 'Duplication');
  await shot(gm, '141-duplicate-table');
  // L'original est intact et la couverture de la copie pointe vers la copie
  await gm.goto(`${BASE}/app`);
  await gm
    .waitForFunction(
      ([a, b]) => {
        const srcs = [...document.querySelectorAll('img')].map((i) => i.src);
        return srcs.some((s) => s.includes(a)) && srcs.some((s) => s.includes(b));
      },
      [enc(cid), enc(dupCid)],
      { timeout: 15000 },
    )
    .catch(() => {});
  const covers = await gm.evaluate(() => [...document.querySelectorAll('img')].map((i) => i.src));
  if (!covers.some((s) => s.includes(enc(dupCid)))) throw new Error('Couverture de la copie non recopiee');
  if (!covers.some((s) => s.includes(enc(cid)))) throw new Error('Couverture de l’original perdue');
  await shot(gm, '142-dashboard-copies');

  // ---- Publication comme modele
  await gm.goto(`${BASE}/app/c/${cid}/settings`);
  await gm.getByRole('button', { name: 'Publier comme modèle' }).click();
  await gm.getByLabel('Nom du modèle').fill('Le phare des Brumes');
  await gm.getByLabel('Présentation').fill('Une enquête côtière pour 3 à 5 joueurs.');
  await gm.getByRole('dialog').getByRole('button', { name: 'Publier' }).click();
  await gm.getByText('Modèle publié dans les modèles communautaires.').waitFor({ timeout: 60000 });

  // ---- Une autre personne cree une campagne depuis le modele
  await signIn(other, 'Bruno', `bruno${stamp}@test.dev`);
  await other.getByRole('button', { name: 'Modèles' }).click();
  await other.getByRole('heading', { name: 'Le phare des Brumes' }).waitFor({ timeout: 15000 });
  await other.getByText('par Martin le MJ').first().waitFor();
  await shot(other, '143-templates');
  if (await other.getByRole('button', { name: 'Retirer le modèle Le phare des Brumes' }).count()) {
    throw new Error('Un autre que l’auteur peut retirer le modele');
  }
  await other.getByRole('button', { name: 'Créer depuis le modèle Le phare des Brumes' }).click();
  await other.waitForURL(/\/app\/c\/[^/]+$/, { timeout: 60000 });
  const fromTpl = cidOf(other);
  await other.getByRole('heading', { name: 'Le phare des Brumes' }).first().waitFor();
  const tplFiles = await checkCopy(other, fromTpl, 'Modele');

  // ---- Import de l'archive JSON par la meme personne
  await other.goto(`${BASE}/app`);
  await other.getByRole('button', { name: 'Importer' }).click();
  await other.getByLabel('Archive de campagne').setInputFiles(archivePath);
  await other.getByText(/\d+ scènes? · \d+ jetons? · \d+ fiches?/).waitFor();
  await other.getByLabel('Nom de la nouvelle campagne').fill('Brumes importées');
  await shot(other, '144-import-dialog');
  await other.getByRole('dialog').getByRole('button', { name: 'Importer' }).click();
  await other.waitForURL((u) => /\/app\/c\/[^/]+$/.test(u.pathname) && !u.pathname.includes(fromTpl), {
    timeout: 60000,
  });
  const imported = cidOf(other);
  await other.getByRole('heading', { name: 'Brumes importées' }).first().waitFor();
  const impFiles = await checkCopy(other, imported, 'Import');
  await shot(other, '145-imported-table');

  // Le joueur d'origine n'a pas acces aux copies
  await pl.goto(`${BASE}/app`);
  await pl.getByText('Les Brumes d’Ébène').first().waitFor();
  if (await pl.getByText('Brumes importées').count()) throw new Error('Le joueur voit la copie importee');

  // ---- L'auteur retire son modele
  await gm.goto(`${BASE}/app`);
  await gm.getByRole('button', { name: 'Modèles' }).click();
  await gm.getByRole('button', { name: 'Retirer le modèle Le phare des Brumes' }).click();
  await gm.getByText('Modèle retiré.').waitFor({ timeout: 15000 });
  await gm.getByRole('heading', { name: 'Le phare des Brumes' }).waitFor({ state: 'detached' });

  return {
    exported: { docs: archive.docs.length, files: archive.files.length },
    duplicate: { files: dupFiles },
    template: { files: tplFiles },
    imported: { files: impFiles },
  };
});
