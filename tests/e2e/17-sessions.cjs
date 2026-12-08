// Phase 7.4 : planning de sessions (disponibilites, rappel, .ics), fin de session avec
// chronique tiree du chat et XP reportee sur les fiches, page Chroniques.
const fs = require('fs');
const path = require('path');
const {
  BASE,
  OUT,
  shot,
  signIn,
  createCampaign,
  join,
  initRules,
  run,
  audit,
  assertA11y,
} = require('./lib.cjs');

run(async ({ mk }) => {
  const a11y = [];
  const stamp = Date.now();
  const gm = await mk('gm');
  const alice = await mk('alice', { width: 1440, height: 900 }, { acceptDownloads: true });
  const bruno = await mk('bruno');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid, link } = await createCampaign(gm, 'Les Cryptes de Valmont');
  await signIn(alice, 'Alice', `alice${stamp}@test.dev`);
  await join(alice, link, cid);
  await signIn(bruno, 'Bruno', `bruno${stamp}@test.dev`);
  await join(bruno, link, cid);
  await initRules(gm, cid);

  // ---- Fiches des PJ
  const newPc = async (name, owner) => {
    await gm.goto(`${BASE}/app/c/${cid}/characters`);
    await gm.getByRole('button', { name: 'Nouveau PNJ' }).click();
    await gm.waitForURL((u) => /characters\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/characters'));
    await gm.getByLabel('Nom', { exact: true }).fill(name);
    await gm.getByLabel('Nom', { exact: true }).blur();
    await gm.getByRole('heading', { name }).waitFor();
    await gm.getByRole('button', { name: 'Personnage joueur' }).click();
    await gm.getByRole('checkbox', { name: owner }).click();
    await gm.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 1);
    return gm.url().split('/').pop();
  };
  const ayla = await newPc('Ayla Brisevent', 'Alice');
  await newPc('Brann Durfer', 'Bruno');

  // ---- Planification (dans 2 jours, 20 h locales)
  await gm.goto(`${BASE}/app/c/${cid}/chronicles`);
  await gm.getByRole('heading', { name: 'Chroniques' }).waitFor();
  await gm.getByRole('button', { name: 'Planifier une session' }).click();
  const when = await gm.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    d.setHours(20, 0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const dialog = gm.getByRole('dialog');
  await dialog.getByLabel('Titre (optionnel)').fill('Session 1 — La crypte');
  await dialog.getByLabel('Début').fill(when);
  await dialog.getByLabel('Durée prévue').selectOption('240');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Session planifiée.').waitFor();
  await gm.getByText('dans 2 jours').first().waitFor();

  // ---- Rappel dans le hub + disponibilite (Alice), page Chroniques (Bruno)
  await alice.goto(`${BASE}/app/c/${cid}`);
  const banner = alice.getByRole('region', { name: 'Prochaine session' });
  await banner.getByText('Session 1 — La crypte').waitFor({ timeout: 15000 });
  await banner.getByRole('button', { name: 'Présent' }).click();
  await alice.waitForFunction(
    () =>
      document.querySelector('[aria-label="Prochaine session"] button[aria-pressed="true"]')?.textContent ===
      'Présent',
  );
  // Pas de debordement horizontal (legende sr-only du bandeau)
  const sw = await alice.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (sw > 1) throw new Error(`débordement horizontal de ${sw}px`);
  await shot(alice, '170-session-banner');
  await audit(alice, 'bandeau', a11y);
  const [ics] = await Promise.all([
    alice.waitForEvent('download'),
    banner.getByRole('button', { name: 'Agenda' }).click(),
  ]);
  const icsPath = path.join(OUT, ics.suggestedFilename());
  await ics.saveAs(icsPath);
  const icsText = fs.readFileSync(icsPath, 'utf8');
  for (const s of [
    'BEGIN:VEVENT',
    'BEGIN:VALARM',
    'SUMMARY:Les Cryptes de Valmont — Session 1 — La crypte',
    `/play/${cid}`,
  ]) {
    if (!icsText.replace(/\r\n /g, '').includes(s)) throw new Error(`.ics incomplet : ${s}`);
  }

  await bruno.goto(`${BASE}/app/c/${cid}/chronicles`);
  await bruno.getByRole('button', { name: 'Absent' }).click();
  await bruno.getByText('Bruno · Absent').waitFor();
  if (await bruno.getByRole('button', { name: 'Planifier une session' }).count())
    throw new Error('Joueur : planifier');

  await gm.getByText('Alice · Présent').waitFor({ timeout: 10000 });
  await gm.getByText('Bruno · Absent').waitFor();
  await shot(gm, '171-chronicles-planned');

  // Salle d'attente : compte a rebours sur la session planifiee
  await alice.goto(`${BASE}/play/${cid}`);
  await alice.getByText('Session 1 — La crypte').first().waitFor({ timeout: 15000 });

  // ---- Partie : quelques echanges dans le chat
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();
  const say = async (page, text) => {
    const input = page.getByPlaceholder(/Message/).first();
    await input.fill(text);
    await input.press('Enter');
    await page.getByText(text).first().waitFor();
  };
  await gm.getByRole('button', { name: /Chat/ }).first().click();
  await say(gm, 'Vous entrez dans la crypte, une odeur de cire froide vous saisit.');
  await alice.getByRole('button', { name: /Chat/ }).first().waitFor({ timeout: 15000 });
  await alice.getByRole('button', { name: /Chat/ }).first().click();
  await say(alice, 'Je fouille l’autel.');
  await gm.getByText('Je fouille l’autel.').first().waitFor();

  // ---- Fin : chronique + XP
  await gm.getByRole('button', { name: 'Terminer' }).click();
  const end = gm.getByRole('dialog', { name: 'Terminer la session' });
  await end.getByLabel('Titre de la session').waitFor();
  if ((await end.getByLabel('Titre de la session').inputValue()) !== 'Session 1 — La crypte') {
    throw new Error('Titre de la session planifiee non repris');
  }
  await gm.waitForFunction(
    () => document.querySelector('#session-summary')?.value.includes('odeur de cire froide'),
    null,
    { timeout: 15000 },
  );
  const draft = await end.getByLabel('Résumé').inputValue();
  if (!draft.includes('**Alice** : Je fouille l’autel.')) throw new Error(`Brouillon : ${draft}`);
  await end.getByLabel('Même XP pour tous').fill('300');
  await end.getByRole('button', { name: 'Répartir' }).click();
  await end.getByLabel('XP de Brann Durfer').fill('250');
  await end.getByLabel('Ajouter l’XP au champ « xp » des fiches').check();
  await shot(gm, '172-end-session');
  await audit(gm, 'fin de session', a11y);
  await end.getByRole('button', { name: 'Enregistrer et terminer' }).click();
  await gm.getByText('Session terminée, chronique enregistrée.').waitFor({ timeout: 15000 });

  // XP reportee sur la fiche d'Alice
  await alice.goto(`${BASE}/app/c/${cid}/characters/${ayla}`);
  const xpCell = alice.getByText('Expérience', { exact: true }).first().locator('..');
  await xpCell.waitFor({ timeout: 15000 });
  await alice.waitForFunction(
    () =>
      [...document.querySelectorAll('*')].some(
        (el) => el.children.length <= 3 && /^Expérience\s*300$/.test(el.textContent.trim()),
      ),
    null,
    { timeout: 10000 },
  );

  // ---- Chroniques : visibles des joueurs, le MJ retouche le resume
  await alice.goto(`${BASE}/app/c/${cid}/chronicles`);
  await alice.getByRole('heading', { name: 'Session 1 — La crypte' }).first().waitFor();
  await alice.getByText('odeur de cire froide').first().waitFor();
  await alice.getByText('+300 XP').waitFor();
  await alice.getByText('+250 XP').waitFor();
  await alice.getByText('Pas encore de date fixée par le MJ.').waitFor();

  await gm.goto(`${BASE}/app/c/${cid}/chronicles`);
  await gm.getByRole('button', { name: 'Modifier le résumé' }).click();
  const editor = gm.getByLabel('Résumé de la session');
  await editor.fill(`${await editor.inputValue()}\n\nLa porte du caveau est restée ouverte.`);
  await gm.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await gm.getByText('Chronique enregistrée.').waitFor();
  await alice.getByText('La porte du caveau est restée ouverte.').waitFor({ timeout: 10000 });
  await shot(alice, '173-chronicles');
  await audit(alice, 'chroniques', a11y);
  assertA11y(a11y);

  return { ics: icsText.split('\r\n').length, draft: draft.split('\n').length };
});
