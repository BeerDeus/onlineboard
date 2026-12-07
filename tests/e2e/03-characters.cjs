const { chromium } = require('playwright');
const path = require('path');
const OUT = process.env.SHOTS_DIR || path.join(require('os').tmpdir(), 'onlineboard-shots');
require('fs').mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:5173';
const errors = [];
const stamp = Date.now();
const shot = async (page, name, full = false) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });
};

async function signIn(page, name, email) {
  await page.goto(BASE + '/');
  await page.waitForFunction(() => typeof window.__signInAs === 'function');
  await page.evaluate(([n, e]) => window.__signInAs(n, e), [name, email]);
  await page.waitForURL('**/app');
}

(async () => {
  const browser = await chromium.launch();
  const mk = async (label) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && errors.push(`[${label}] ${m.text()}`));
    page.on('pageerror', (e) => errors.push(`[${label}] pageerror ${e.message}`));
    return page;
  };
  const gm = await mk('gm');
  const pl = await mk('player');

  // Campagne d20 + invitation
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  await gm.getByRole('button', { name: 'Nouvelle campagne' }).click();
  await gm.getByPlaceholder('Les Ombres de Valcendre').fill('Les Ombres de Valcendre');
  await gm.getByRole('button', { name: 'Créer la campagne' }).click();
  await gm.waitForURL(/\/app\/c\/[^/]+$/);
  const cid = gm.url().split('/').pop();
  await gm.goto(`${BASE}/app/c/${cid}/invites`);
  await gm.getByRole('button', { name: 'Créer le lien' }).click();
  const link = (await gm.locator('p.font-mono').first().textContent()).trim();

  // Regles : initialisation d20 + champ calcule
  await gm.goto(`${BASE}/app/c/${cid}/rules`);
  await gm.getByRole('button', { name: 'Créer le système de règles' }).click();
  await gm.getByText('Champs & formules').waitFor();
  await gm.getByRole('button', { name: 'Ajouter un champ' }).click();
  await gm.getByRole('menuitem', { name: 'Formule calculée' }).click();
  const labelInput = gm
    .locator('input')
    .filter({ hasNot: gm.locator('[aria-label]') })
    .first();
  await gm.getByRole('textbox').nth(0).fill('Perception passive');
  await gm.getByLabel('Formule', { exact: true }).fill('10 + @sag.mod');
  await gm.getByText('= 10 (avec les valeurs par défaut)').waitFor();
  await shot(gm, '01-rules-fields');
  await gm.getByLabel('Formule', { exact: true }).fill('10 + @sagesse');
  await gm
    .getByText(/Référence inconnue/)
    .first()
    .waitFor();
  await shot(gm, '02-rules-formula-error');
  await gm.getByLabel('Formule', { exact: true }).fill('10 + @sag.mod');
  await gm.getByRole('button', { name: 'Mise en page' }).click();
  await shot(gm, '03-rules-layout', true);
  await gm.getByRole('button', { name: 'Création', exact: true }).click();
  await shot(gm, '04-rules-creation', true);
  await gm.getByRole('button', { name: 'Aperçu' }).click();
  await shot(gm, '05-rules-preview', true);
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Système de règles enregistré.').waitFor();

  // Joueur : creation guidee
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await pl.goto(link);
  await pl.getByRole('button', { name: 'Accepter l’invitation' }).click();
  await pl.waitForURL(`**/app/c/${cid}`);
  await pl.goto(`${BASE}/app/c/${cid}/characters`);
  await pl.getByRole('link', { name: 'Créer mon personnage' }).click();
  await pl.getByLabel('Nom du personnage').fill('Ayla Brisevent');
  await shot(pl, '06-wizard-identity');
  await pl.getByRole('button', { name: 'Suivant' }).click();
  await pl.getByRole('button', { name: 'Roublard' }).click();
  await pl.getByLabel('Origine').fill('Port-Brume');
  await pl.getByRole('button', { name: 'Suivant' }).click();
  const raise = async (label, n) => {
    for (let i = 0; i < n; i++) await pl.getByLabel(`Monter ${label}`).click();
  };
  await raise('Force', 2);
  await raise('Dextérité', 7);
  await raise('Constitution', 6);
  await raise('Intelligence', 4);
  await raise('Sagesse', 4);
  await shot(pl, '07-wizard-pointbuy');
  const spentText = await pl.getByText(/Points dépensés/).textContent();
  await pl.getByRole('button', { name: 'Suivant' }).click();
  await pl.getByRole('button', { name: 'Ajouter une ligne' }).first().click();
  await pl.getByLabel('Compétence').first().fill('Discrétion');
  await pl.getByLabel('Bonus').first().fill('5');
  await pl.getByLabel('Bonus').first().blur();
  await pl.getByRole('button', { name: 'Suivant' }).click();
  await shot(pl, '08-wizard-review', true);
  await pl.getByRole('button', { name: 'Créer le personnage' }).click();
  await pl.waitForURL((u) => /characters\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/new'));
  const aid = pl.url().split('/').pop();
  await pl.getByText('Ayla Brisevent').first().waitFor();
  await shot(pl, '09-player-sheet', true);
  // Jet depuis la fiche + PV
  await pl.getByRole('button', { name: 'Jet de Dextérité' }).click();
  await pl.getByText(/Dextérité : \d+/).waitFor();
  const pvBefore = await pl.evaluate(() => document.body.innerText.match(/POINTS DE VIE\s*(\d+)/i)?.[1]);

  // MJ : liste + table
  await gm.goto(`${BASE}/app/c/${cid}/characters`);
  await gm.getByText('Ayla Brisevent').waitFor();
  await shot(gm, '10-gm-characters');
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByText('Toutes les scènes').click();
  await gm.getByRole('button', { name: /Fiches/ }).click();
  const board = gm.getByTestId('board');
  await gm
    .getByRole('button', { name: /Ayla Brisevent/ })
    .dragTo(board, { targetPosition: { x: 400, y: 300 } });
  await gm.waitForFunction(() => [...window.__board.tokens.values()].some((t) => t.data.actorId), null, {
    timeout: 10000,
  });
  const tokenBar = await gm.evaluate(
    () => [...window.__board.tokens.values()].find((t) => t.data.actorId).data.bar,
  );
  if (tokenBar.value !== tokenBar.max)
    throw new Error(`Jauge initiale incorrecte : ${JSON.stringify(tokenBar)}`);
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();

  // Joueur a la table : fiche flottante, jet, PV synchronises
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.waitForFunction(
    () => window.__board && [...window.__board.tokens.values()].some((t) => t.data.actorId),
    null,
    { timeout: 20000 },
  );
  await pl.getByRole('button', { name: /Fiches/ }).click();
  await pl.getByRole('button', { name: /Ayla Brisevent/ }).click();
  await pl.getByText('Fiche — Ayla Brisevent').waitFor();
  await pl.getByRole('button', { name: 'Jet de Force' }).click();
  await pl.getByRole('button', { name: 'Retirer 1 Points de vie' }).click();
  await pl.getByRole('button', { name: 'Retirer 1 Points de vie' }).click();
  await gm.waitForFunction(
    (max) => {
      const t = [...window.__board.tokens.values()].find((s) => s.data.actorId);
      return t && t.data.bar && t.data.bar.value === max - 2 && t.data.bar.max === max;
    },
    tokenBar.max,
    { timeout: 10000 },
  );
  await pl.getByRole('button', { name: /Chat/ }).click();
  await pl.getByText('Ayla Brisevent — Force').waitFor();
  await shot(pl, '11-player-table-sheet');
  await gm.getByRole('button', { name: /Chat/ }).click();
  await shot(gm, '12-gm-table-linked-token');

  const tokenBarAfter = await gm.evaluate(
    () => [...window.__board.tokens.values()].find((t) => t.data.actorId).data.bar,
  );
  await browser.close();
  console.log(JSON.stringify({ cid, aid, spentText, pvBefore, tokenBar, tokenBarAfter }));
  console.log('Console errors:', errors.length ? '\n' + errors.join('\n') : 'none');
})().catch(async (e) => {
  console.error('E2E FAILED:', e.message.split('\n').slice(0, 8).join('\n'));
  console.log('Console errors:\n' + errors.slice(0, 20).join('\n'));
  process.exit(1);
});
