const { chromium } = require('playwright');
const path = require('path');
const OUT = process.env.SHOTS_DIR || path.join(require('os').tmpdir(), 'onlineboard-shots');
require('fs').mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:5173';
const errors = [];
const stamp = Date.now();
const shot = async (page, name) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, name + '.png') });
};

async function signIn(page, name, email) {
  await page.goto(BASE + '/');
  await page.waitForFunction(() => typeof window.__signInAs === 'function');
  await page.evaluate(([n, e]) => window.__signInAs(n, e), [name, email]);
  await page.waitForURL('**/app');
}

async function makeImage(browser, file, w, h, html) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.setContent(`<body style="margin:0">${html}</body>`);
  await p.screenshot({ path: file });
  await p.close();
}

/** Position ecran (page) du jeton `name` via le moteur expose en mode test. */
async function tokenScreenPos(page, name) {
  return page.evaluate((n) => {
    const e = window.__board;
    const t = [...e.tokens.values()].find((s) => s.data.name === n);
    if (!t) return null;
    const g = t.getGlobalPosition();
    const r = e.app.canvas.getBoundingClientRect();
    return { x: r.left + g.x, y: r.top + g.y, wx: t.data.x, wy: t.data.y };
  }, name);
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

  // Images de test
  const map = path.join(OUT, 'taverne.png');
  await makeImage(
    browser,
    map,
    1400,
    980,
    `<div style="width:1400px;height:980px;background:
    linear-gradient(90deg,#3b2a1c 0 2%,transparent 2% 98%,#3b2a1c 98%),linear-gradient(#3b2a1c 0 3%,transparent 3% 97%,#3b2a1c 97%),
    repeating-linear-gradient(90deg,#7a5a3a 0 68px,#6d4f32 68px 70px);position:relative">
    <div style="position:absolute;left:420px;top:280px;width:280px;height:140px;background:#4a321e;border:6px solid #2a1c10"></div>
    <div style="position:absolute;left:980px;top:560px;width:140px;height:140px;border-radius:50%;background:#5b3d24;border:6px solid #2a1c10"></div>
    <div style="position:absolute;left:140px;top:700px;width:210px;height:70px;background:#c9a36b"></div></div>`,
  );
  const hero = path.join(OUT, 'heroine.png');
  await makeImage(
    browser,
    hero,
    256,
    256,
    `<div style="width:256px;height:256px;background:radial-gradient(circle at 50% 35%,#f6d58a 0 18%,#5cc0a8 19% 45%,#1d3a2a 46%)"></div>`,
  );
  const orc = path.join(OUT, 'orc.png');
  await makeImage(
    browser,
    orc,
    256,
    256,
    `<div style="width:256px;height:256px;background:radial-gradient(circle at 50% 40%,#9fd36b 0 22%,#6b2a1a 23% 50%,#2a120a 51%)"></div>`,
  );

  // MJ : campagne + bibliotheque
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  await gm.getByRole('button', { name: 'Nouvelle campagne' }).click();
  await gm.getByPlaceholder('Les Ombres de Valcendre').fill('La Taverne du Pendu');
  await gm.getByRole('button', { name: 'Créer la campagne' }).click();
  await gm.waitForURL(/\/app\/c\/[^/]+$/);
  const cid = gm.url().split('/').pop();
  await gm.goto(`${BASE}/app/c/${cid}/library`);
  await gm.locator('input[type=file]').setInputFiles([map, hero, orc]);
  await gm.getByText('Envois terminés').waitFor({ timeout: 60000 });
  await gm
    .getByRole('button', { name: 'Fermer' })
    .first()
    .click()
    .catch(() => {});

  // Invitation + joueur
  await gm.goto(`${BASE}/app/c/${cid}/invites`);
  await gm.getByRole('button', { name: 'Créer le lien' }).click();
  const link = (await gm.locator('p.font-mono').first().textContent()).trim();
  await signIn(pl, 'Alice', `alice${stamp}@test.dev`);
  await pl.goto(link);
  await pl.getByRole('button', { name: 'Accepter l’invitation' }).click();
  await pl.waitForURL(`**/app/c/${cid}`);

  // MJ ouvre la table et cree une scene depuis la carte
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByText('Déroule ta première carte').waitFor();
  await shot(gm, '01-gm-empty-table');
  await gm.getByRole('button', { name: 'Depuis une carte' }).click();
  await gm.getByRole('dialog').getByText('taverne.png').first().click();
  await gm.getByText('Toutes les scènes').waitFor();
  await gm.waitForFunction(() => window.__board && window.__board.grid.size > 0);
  await shot(gm, '02-gm-scene-settings');
  // Reglage de grille via le curseur
  await gm.getByLabel('Opacité de la grille').fill('0.34');
  await gm.getByText('Toutes les scènes').click();

  // Jetons : heroine (pour Alice) + orc cache
  await gm.getByRole('button', { name: 'Jetons' }).click();
  await gm.getByTitle(/heroine\.png/).click();
  await gm.waitForFunction(() => [...window.__board.tokens.values()].some((t) => t.data.name === 'heroine'));
  await gm.getByRole('checkbox', { name: /Alice/ }).click();
  await gm.waitForFunction(
    () =>
      [...window.__board.tokens.values()].find((t) => t.data.name === 'heroine')?.data.ownerIds.length === 1,
    null,
    { timeout: 8000 },
  );
  await gm.getByLabel('Ajouter masqué aux joueurs').check();
  await gm.getByTitle(/orc\.png/).click();
  await gm.waitForFunction(() => [...window.__board.tokens.values()].some((t) => t.data.name === 'orc'));
  await shot(gm, '03-gm-tokens');

  // Lancer la partie
  await gm.getByRole('button', { name: 'Lancer la partie' }).click();
  await gm.getByRole('button', { name: 'Terminer' }).waitFor();

  // Joueur entre a la table
  await pl.goto(`${BASE}/play/${cid}`);
  await pl.waitForFunction(
    () => window.__board && [...window.__board.tokens.values()].some((t) => t.data.name === 'heroine'),
    null,
    { timeout: 20000 },
  );
  const playerSeesOrc = await pl.evaluate(() =>
    [...window.__board.tokens.values()].some((t) => t.data.name === 'orc'),
  );
  await shot(pl, '04-player-table');

  // Le joueur deplace son jeton de 3 cases vers la droite
  const before = await tokenScreenPos(pl, 'heroine');
  const scale = await pl.evaluate(() => window.__board.getCamera().scale);
  await pl.mouse.move(before.x, before.y);
  await pl.mouse.down();
  for (let i = 1; i <= 10; i++)
    await pl.mouse.move(before.x + (210 * scale * i) / 10, before.y + (70 * scale * i) / 10);
  await pl.waitForTimeout(250);
  await shot(gm, '05-gm-sees-drag');
  await pl.mouse.up();
  await gm.waitForFunction(
    ([x0]) => {
      const t = [...window.__board.tokens.values()].find((s) => s.data.name === 'heroine');
      return t && Math.abs(t.data.x - x0) > 100;
    },
    [before.wx],
    { timeout: 10000 },
  );
  const after = await gm.evaluate(() => {
    const t = [...window.__board.tokens.values()].find((s) => s.data.name === 'heroine');
    return { x: t.data.x, y: t.data.y };
  });

  // Jets de des et chat
  await pl.getByRole('button', { name: 'd20', exact: true }).click();
  await pl.getByRole('textbox', { name: 'Message' }).fill('/r 4d6kh3 # Force');
  await pl.keyboard.press('Enter');
  await gm.getByRole('button', { name: /Chat/ }).click();
  await gm.getByText('Force').waitFor({ timeout: 10000 });
  await gm.getByRole('textbox', { name: 'Message' }).fill('Bienvenue à la Taverne du Pendu !');
  await gm.keyboard.press('Enter');
  await gm.getByRole('textbox', { name: 'Message' }).fill('/gr 1d20+5 # Perception de l’orc');
  await gm.keyboard.press('Enter');
  await pl.getByText('Bienvenue à la Taverne du Pendu !').waitFor();
  const playerSeesSecret = await pl.getByText('Perception de l’orc').count();
  await shot(gm, '06-gm-chat');
  await shot(pl, '07-player-chat');

  // Ping du joueur + curseur
  const c = await pl.evaluate(() => {
    const r = window.__board.app.canvas.getBoundingClientRect();
    return { x: r.left + r.width * 0.45, y: r.top + r.height * 0.4 };
  });
  await pl.keyboard.down('Alt');
  await pl.mouse.click(c.x, c.y);
  await pl.keyboard.up('Alt');
  await pl.mouse.move(c.x + 120, c.y + 60);
  await gm.waitForTimeout(400);
  await shot(gm, '08-gm-ping-cursor');

  // Mesure (MJ) : un clic sur le plateau rend la main aux raccourcis
  const g = await gm.evaluate(() => {
    const r = window.__board.app.canvas.getBoundingClientRect();
    return { x: r.left + r.width * 0.3, y: r.top + r.height * 0.3 };
  });
  await gm.mouse.click(g.x - 200, g.y + 300);
  await gm.keyboard.press('m');
  await gm.mouse.move(g.x, g.y);
  await gm.mouse.down();
  await gm.mouse.move(g.x + 250, g.y + 140, { steps: 8 });
  await shot(gm, '09-gm-measure');
  await gm.mouse.up();
  await gm.keyboard.press('v');

  // Grille hexagonale
  await gm.getByRole('button', { name: /Scènes/ }).click();
  await gm.getByRole('button', { name: 'Réglages' }).first().click();
  await gm.locator('select').first().selectOption('hex-pointy');
  await gm.waitForTimeout(800);
  await shot(gm, '11-gm-hex-grid');
  await pl.waitForFunction(() => window.__board.grid.type === 'hex-pointy', null, { timeout: 8000 });
  await shot(pl, '12-player-hex-grid');

  // Inspecteur cote joueur
  const pos = await tokenScreenPos(pl, 'heroine');
  await pl.mouse.click(pos.x, pos.y);
  await pl
    .getByText('Points de vie')
    .waitFor({ timeout: 5000 })
    .catch(() => {});
  await shot(pl, '10-player-inspector');

  // Fin de session -> salle d'attente
  await gm.getByRole('button', { name: 'Terminer' }).click();
  await gm.getByRole('button', { name: 'Terminer la session' }).click();
  await pl.getByText('Salle d’attente', { exact: false }).first().waitFor({ timeout: 10000 });

  await browser.close();
  console.log(
    JSON.stringify({
      cid,
      playerSeesOrc,
      moved: { from: { x: before.wx, y: before.wy }, to: after },
      playerSeesSecret,
    }),
  );
  console.log('Console errors:', errors.length ? '\n' + errors.join('\n') : 'none');
})().catch(async (e) => {
  console.error('E2E FAILED:', e.message.split('\n').slice(0, 6).join('\n'));
  console.log('Console errors:\n' + errors.slice(0, 20).join('\n'));
  process.exit(1);
});
