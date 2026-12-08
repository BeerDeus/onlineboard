const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = process.env.SHOTS_DIR || path.join(require('os').tmpdir(), 'onlineboard-shots');
require('fs').mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:5173';
const errors = [];

async function signIn(page, name, email) {
  await page.goto(BASE + '/');
  await page.waitForFunction(() => typeof window.__signInAs === 'function');
  await page.evaluate(([n, e]) => window.__signInAs(n, e), [name, email]);
  await page.waitForURL('**/app');
}
const shot = async (page, name) => {
  await page.waitForTimeout(600);
  return page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true });
};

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

  // Landing
  await gm.goto(BASE + '/');
  await gm.getByText('Continuer avec Google').waitFor();
  await shot(gm, '01-landing');

  await signIn(gm, 'Martin le MJ', `gm${Date.now()}@test.dev`);
  await gm.getByText('La carte est encore blanche').waitFor();
  await shot(gm, '02-dashboard-empty');

  // Creation campagne
  await gm.getByRole('button', { name: 'Nouvelle campagne' }).click();
  await gm.getByPlaceholder('Les Ombres de Valcendre').fill('Les Ombres de Valcendre');
  await gm
    .getByPlaceholder('Une cité portuaire')
    .fill('Une cité portuaire rongée par une malédiction ancienne. Les héros arrivent un soir de tempête…');
  await shot(gm, '03-create-dialog');
  await gm.getByRole('button', { name: 'Créer la campagne' }).click();
  await gm.waitForURL(/\/app\/c\/[^/]+$/);
  const cid = gm.url().split('/').pop();
  await gm.getByText('Prochaine session').waitFor();
  await shot(gm, '04-hub-gm');

  // Bibliotheque : upload
  await gm.getByRole('navigation').getByRole('link', { name: 'Bibliothèque' }).click();
  await gm.waitForURL('**/library');
  await gm.getByRole('button', { name: 'Nouveau dossier' }).click();
  await gm.getByPlaceholder('Cartes du monde').fill('Cartes');
  await gm.getByRole('button', { name: 'Valider' }).click();
  await gm.getByRole('button', { name: 'Cartes' }).first().waitFor();
  // image de test generee
  const img = path.join(OUT, 'carte-valcendre.png');
  const tmp = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await tmp.setContent(`<div style="width:1200px;height:800px;background:radial-gradient(circle at 30% 40%,#3b6b4a,#1d3a2a 40%,#0f2a3d 70%);position:relative;font-family:serif">
    <div style="position:absolute;left:300px;top:250px;width:260px;height:200px;border-radius:50% 40% 45% 55%;background:#c9a36b;opacity:.8"></div>
    <div style="position:absolute;left:640px;top:420px;width:200px;height:150px;border-radius:40%;background:#8a6b3b;opacity:.8"></div>
    <h1 style="position:absolute;left:40px;top:20px;color:#f6d58a;font-size:48px">Valcendre</h1></div>`);
  await tmp.screenshot({ path: img });
  await tmp.close();
  const glb = path.join(OUT, 'dragon.glb');
  fs.writeFileSync(glb, Buffer.from('glTF fake model bytes'));
  await gm.locator('input[type=file]').setInputFiles([img, glb]);
  await gm.getByText('Envois terminés').waitFor({ timeout: 60000 });
  await gm.getByText('carte-valcendre.png').first().waitFor();
  await shot(gm, '05-library');
  await gm.getByText('carte-valcendre.png').first().click();
  await gm.getByRole('button', { name: 'Utiliser comme couverture' }).click();
  await gm.getByText('Couverture de la campagne mise à jour.').waitFor();
  await shot(gm, '06-asset-details');
  await gm.keyboard.press('Escape');

  // Invitation
  await gm.getByRole('link', { name: 'Invitations' }).click();
  await gm.getByRole('button', { name: 'Créer le lien' }).click();
  const linkEl = gm.locator('p.font-mono').first();
  await linkEl.waitFor();
  const link = (await linkEl.textContent()).trim();
  await shot(gm, '07-invites');

  // Joueur rejoint
  await signIn(pl, 'Alice', `alice${Date.now()}@test.dev`);
  await pl.goto(link);
  await pl.getByRole('button', { name: 'Accepter l’invitation' }).waitFor();
  await shot(pl, '08-join');
  await pl.getByRole('button', { name: 'Accepter l’invitation' }).click();
  await pl.waitForURL(`**/app/c/${cid}`);
  await pl.getByText('Le MJ n’a pas encore fixé de date').waitFor();
  await shot(pl, '09-hub-player');
  await pl.getByRole('link', { name: 'Salle d’attente' }).click();
  await pl.getByText('Salle d’attente').first().waitFor();

  // MJ planifie
  await gm.getByRole('link', { name: 'Aperçu' }).click();
  await gm.getByRole('button', { name: 'Planifier' }).click();
  await gm.getByPlaceholder('Session 1').fill('Session 1 — L’arrivée à Valcendre');
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Session planifiée.').waitFor();
  await shot(gm, '10-hub-scheduled');
  await pl.getByText('Session 1 — L’arrivée à Valcendre').waitFor();
  await shot(pl, '11-waiting-room');

  // MJ lance -> le joueur entre automatiquement
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await pl.waitForURL('**/play/**', { timeout: 15000 });
  await pl.getByText('Le MJ prépare la scène').waitFor({ timeout: 15000 });
  await shot(pl, '12-player-table-live');
  await shot(gm, '13-hub-live');

  // Dashboard joueur
  await pl.goto(BASE + '/app');
  await pl.getByText('Les Ombres de Valcendre').waitFor();
  await shot(pl, '14-dashboard-player');

  // Membres cote MJ
  await gm.getByRole('link', { name: /Membres/ }).click();
  await gm.getByText('Alice').waitFor();
  await shot(gm, '15-members');

  // Parametres : couverture via le selecteur de la bibliotheque
  await gm.getByRole('link', { name: 'Paramètres' }).click();
  await gm.getByRole('button', { name: 'Choisir dans la bibliothèque' }).click();
  await gm.getByRole('dialog').getByText('carte-valcendre.png').first().waitFor();
  await shot(gm, '16-cover-picker');
  await gm.getByRole('dialog').getByText('carte-valcendre.png').first().click();
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await gm.getByText('Paramètres enregistrés.').waitFor();

  // Details asset (dialog large)
  await gm.getByRole('link', { name: 'Bibliothèque' }).last().click();
  await gm
    .getByText('dragon.glb')
    .first()
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  await gm.getByRole('button', { name: 'Cartes' }).first().click();
  await gm.getByText('carte-valcendre.png').first().click();
  await gm.getByRole('dialog').waitFor();
  await shot(gm, '17-asset-details-wide');
  await gm.keyboard.press('Escape');

  // Palette de commandes
  await gm.keyboard.press('Control+k');
  await gm.getByPlaceholder('Aller à une campagne').fill('valc bibli');
  await shot(gm, '20-command-palette');
  await gm.keyboard.press('Enter');
  await gm.waitForURL('**/library');

  // Vue mobile joueur
  await pl.setViewportSize({ width: 390, height: 844 });
  await pl.goto(BASE + '/app');
  await pl.getByText('Les Ombres de Valcendre').waitFor();
  await shot(pl, '18-mobile-dashboard');
  await pl.goto(BASE + '/app/c/' + cid);
  await pl.getByText('Partie en cours').first().waitFor();
  await shot(pl, '19-mobile-hub');

  await browser.close();
  console.log('E2E OK, cid=' + cid);
  console.log('Console errors:', errors.length ? '\n' + errors.join('\n') : 'none');
})().catch(async (e) => {
  console.error('E2E FAILED:', e.message);
  console.log('Console errors:\n' + errors.join('\n'));
  process.exit(1);
});
