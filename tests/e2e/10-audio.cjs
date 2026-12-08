// Phase 5.2 — audio synchronise : playlists, ambiance en boucle, effets, volume local, deblocage.
const path = require('node:path');
const fs = require('node:fs');
const { BASE, shot, signIn, createCampaign, join, run } = require('./lib.cjs');

const OUT = process.env.SHOTS_DIR || path.join(require('node:os').tmpdir(), 'onlineboard-shots');

/** WAV mono 16 bits : sinus de `freq` Hz pendant `secs` secondes. */
function wav(file, secs, freq) {
  const rate = 8000;
  const n = Math.floor(rate * secs);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++)
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 8000), 44 + i * 2);
  fs.writeFileSync(file, buf);
  return file;
}

/** Attend une condition sur l'etat audio local ; en cas d'echec, affiche cet etat. */
async function until(page, fn, timeout = 15000) {
  try {
    await page.waitForFunction(fn, null, { timeout });
  } catch (e) {
    const st = await page.evaluate(() => ({
      blocked: window.__sound?.blocked,
      s: window.__sound?.snapshot(),
    }));
    throw new Error(`${e.message.split('\n')[0]} — etat audio : ${JSON.stringify(st)}`);
  }
}

const sound = (page) => page.evaluate(() => (window.__sound ? window.__sound.snapshot() : []));

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  const pl = await mk('player');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'La Taverne aux Échos');
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await join(pl, link, cid);

  const ambiance = wav(path.join(OUT, 'taverne-ambiance.wav'), 20, 220);
  const cloche = wav(path.join(OUT, 'cloche.wav'), 1.2, 880);
  const luth = wav(path.join(OUT, 'luth.wav'), 3, 330);

  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByText('La partie est lancée').waitFor();
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.getByRole('button', { name: 'Réglages du son' }).waitFor({ timeout: 20000 });

  // ---- Playlists du MJ
  await gm.getByRole('button', { name: 'Audio' }).click();
  await gm.getByLabel('Nom de la playlist').fill('Taverne');
  await gm.getByRole('button', { name: 'Créer', exact: true }).click();
  await gm.getByText('Taverne', { exact: true }).waitFor();
  await gm.getByRole('button', { name: 'Ajouter des pistes' }).click();
  const dialog = gm.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles([ambiance, cloche, luth]);
  await dialog.getByText('cloche.wav').first().waitFor({ timeout: 60000 });
  await dialog.getByText('taverne-ambiance.wav').first().click();
  await gm.getByText('« taverne-ambiance.wav » ajouté.').waitFor();
  await shot(gm, '100-gm-audio-picker');
  await dialog.getByRole('button', { name: 'Fermer' }).first().click();

  await gm.getByLabel('Nom de la playlist').fill('Effets');
  await gm.getByLabel('Type de playlist').selectOption('sfx');
  await gm.getByRole('button', { name: 'Créer', exact: true }).click();
  await gm.getByText('Effets', { exact: true }).waitFor();
  const fxBlock = gm.locator('.panel', { has: gm.getByText('Effets', { exact: true }) }).last();
  await fxBlock.getByRole('button', { name: 'Ajouter des pistes' }).click();
  await dialog.getByText('cloche.wav').first().click();
  await gm.getByText('« cloche.wav » ajouté.').waitFor();
  await dialog.getByRole('button', { name: 'Fermer' }).first().click();
  await dialog.waitFor({ state: 'detached' });

  // ---- Ambiance en boucle : toute la table l'entend, calee sur l'heure serveur
  await gm.getByRole('button', { name: 'Jouer la playlist Taverne' }).click();
  await gm.getByRole('listitem', { name: 'Canal taverne-ambiance' }).waitFor();

  // Joueur : lecture bloquee par le navigateur tant qu'il n'a pas clique (selon la politique d'autoplay)
  await until(pl, () => window.__sound && window.__sound.snapshot().length === 1, 15000);
  const unlockBtn = pl.getByRole('button', { name: 'Activer le son' });
  // Chromium headless autorise la lecture : le deblocage est teste plus bas avec un navigateur strict.
  if (await unlockBtn.isVisible().catch(() => false)) await unlockBtn.click();
  await until(pl, () => window.__sound.snapshot().some((s) => !s.paused && s.volume > 0.1), 15000);
  await until(gm, () => window.__sound.snapshot().some((s) => !s.paused), 15000);
  await pl.waitForTimeout(2500);
  const [[g1], [p1]] = await Promise.all([sound(gm), sound(pl)]);
  const drift = Math.abs(g1.time - p1.time);
  if (drift > 1) throw new Error(`Derive trop forte entre MJ et joueur : ${drift.toFixed(2)} s`);
  await shot(gm, '102-gm-now-playing');

  // ---- Volume local du joueur (sans effet sur le MJ)
  await pl.getByRole('button', { name: 'Réglages du son' }).click();
  await pl.getByRole('checkbox', { name: 'Couper le son' }).check();
  await until(pl, () => window.__sound.snapshot().every((s) => s.volume < 0.01), 5000);
  await shot(pl, '103-player-volume');
  const gmVol = (await sound(gm))[0].volume;
  if (gmVol < 0.1) throw new Error('Le MJ a perdu le son');
  await pl.getByRole('checkbox', { name: 'Couper le son' }).uncheck();
  await pl.keyboard.press('Escape');
  await pl.mouse.click(700, 500);

  // ---- Pause : position figee chez tous
  await gm.getByRole('button', { name: 'Pause taverne-ambiance' }).click();
  await until(pl, () => window.__sound.snapshot().every((s) => s.paused), 8000);
  await gm.getByRole('button', { name: 'Reprendre taverne-ambiance' }).click();
  await until(pl, () => window.__sound.snapshot().some((s) => !s.paused), 8000);

  // ---- Effet ponctuel : joue puis disparait (le MJ nettoie a la fin)
  await gm.getByRole('button', { name: 'Déclencher cloche' }).click();
  await until(pl, () => window.__sound.snapshot().some((s) => s.name === 'cloche'), 8000);
  await pl.waitForFunction(() => !window.__sound.snapshot().some((s) => s.name === 'cloche'), null, {
    timeout: 15000,
  });

  // ---- Joueur qui arrive en cours de route : il se cale sur la position du MJ
  await pl.reload();
  await pl.getByRole('button', { name: /Réglages du son|Activer le son/ }).waitFor({ timeout: 20000 });
  if (
    await pl
      .getByRole('button', { name: 'Activer le son' })
      .isVisible()
      .catch(() => false)
  )
    await pl.getByRole('button', { name: 'Activer le son' }).click();
  await until(pl, () => window.__sound.snapshot().some((s) => !s.paused && s.time > 0), 15000);
  await pl.waitForTimeout(1500);
  const [[g2], [p2]] = await Promise.all([sound(gm), sound(pl)]);
  const drift2 = Math.abs(g2.time - p2.time);
  if (drift2 > 1) throw new Error(`Retardataire mal cale : ${drift2.toFixed(2)} s`);

  // ---- Navigateur qui exige un geste avant de jouer du son : bouton « Activer le son »
  // Chromium headless autorise toujours l'autoplay : on reproduit la politique des navigateurs
  // (play() refuse tant que la page n'a recu aucun geste) dans un onglet neuf.
  const boSetup = await mk('bruno-setup');
  await signIn(boSetup, 'Bruno', `bruno${stamp}@test.dev`);
  await join(boSetup, link, cid);
  const bo = await boSetup.context().newPage();
  await bo.addInitScript(() => {
    let gesture = false;
    const mark = (e) => {
      if (e.isTrusted) gesture = true;
    };
    window.addEventListener('pointerdown', mark, true);
    window.addEventListener('keydown', mark, true);
    const real = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!gesture) return Promise.reject(new DOMException('Lecture refusée sans geste', 'NotAllowedError'));
      return real.call(this);
    };
  });
  await boSetup.close();
  await bo.bringToFront();
  await bo.goto(`${BASE}/play/${cid}`);
  const unlock = bo.getByRole('button', { name: 'Activer le son' });
  await unlock.waitFor({ timeout: 20000 });
  await shot(bo, '101-player-unlock');
  await unlock.click();
  await until(bo, () => window.__sound.snapshot().some((s) => !s.paused && s.volume > 0.05), 10000);
  await bo.getByRole('button', { name: 'Réglages du son' }).waitFor();
  await bo.close();

  // ---- Arret
  await gm.getByRole('button', { name: 'Arrêter taverne-ambiance' }).click();
  await until(pl, () => window.__sound.snapshot().length === 0, 10000);
  await shot(gm, '104-gm-audio-panel');

  return { drift: Number(drift.toFixed(3)), drift2: Number(drift2.toFixed(3)) };
});
