// Outils communs aux scenarios e2e (phase 4+).
const axe = require('axe-core');
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const OUT = process.env.SHOTS_DIR || path.join(require('os').tmpdir(), 'onlineboard-shots');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://localhost:5173';

async function setup() {
  const errors = [];
  const pages = [];
  const browser = await chromium.launch();
  const mk = async (label, viewport = { width: 1440, height: 900 }, extra = {}) => {
    const ctx = await browser.newContext({ viewport, ...extra });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    const page = await ctx.newPage();
    pages.push([label, page]);
    page.on('console', (m) => m.type() === 'error' && errors.push(`[${label}] ${m.text()}`));
    page.on('pageerror', (e) => errors.push(`[${label}] pageerror ${e.message}`));
    return page;
  };
  return { browser, mk, errors, pages };
}

const shot = async (page, name, full = false) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full });
};

async function signIn(page, name, email) {
  await page.goto(`${BASE}/`);
  await page.waitForFunction(() => typeof window.__signInAs === 'function');
  await page.evaluate(([n, e]) => window.__signInAs(n, e), [name, email]);
  await page.waitForURL('**/app');
}

/** Cree une campagne (modele d20 par defaut) et renvoie { cid, link }. */
async function createCampaign(gm, name) {
  await gm.getByRole('button', { name: 'Nouvelle campagne' }).click();
  await gm.getByPlaceholder('Les Ombres de Valcendre').fill(name);
  await gm.getByRole('button', { name: 'Créer la campagne' }).click();
  await gm.waitForURL(/\/app\/c\/[^/]+$/);
  const cid = gm.url().split('/').pop();
  await gm.goto(`${BASE}/app/c/${cid}/invites`);
  await gm.getByRole('button', { name: 'Créer le lien' }).click();
  const link = (await gm.locator('p.font-mono').first().textContent()).trim();
  return { cid, link };
}

async function join(page, link, cid) {
  await page.goto(link);
  await page.getByRole('button', { name: 'Accepter l’invitation' }).click();
  await page.waitForURL(`**/app/c/${cid}`);
}

async function initRules(gm, cid) {
  await gm.goto(`${BASE}/app/c/${cid}/rules`);
  await gm.getByRole('button', { name: 'Créer le système de règles' }).click();
  await gm.getByText('Champs & formules').waitFor();
  await gm.getByText('Tout est enregistré.').waitFor();
}

function run(main) {
  let ctx;
  setup()
    .then(async (c) => {
      ctx = c;
      const result = await main(c);
      await c.browser.close();
      if (result) console.log(JSON.stringify(result));
      console.log('Console errors:', c.errors.length ? `\n${c.errors.join('\n')}` : 'none');
      if (c.errors.length) process.exit(2);
    })
    .catch(async (e) => {
      console.error('E2E FAILED:', e.message.split('\n').slice(0, 10).join('\n'));
      for (const [label, p] of ctx?.pages ?? []) {
        await p.screenshot({ path: path.join(OUT, `FAIL-${label}.png`) }).catch(() => {});
        const toasts = await p
          .evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map((t) => t.textContent))
          .catch(() => []);
        if (toasts.length) console.log(`[${label}] toasts:`, toasts.join(' | '));
      }
      if (ctx) console.log(`Console errors:\n${ctx.errors.slice(0, 20).join('\n')}`);
      process.exit(1);
    });
}

// ---- Accessibilite (axe-core, WCAG 2.1 A/AA)
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function audit(page, label, results) {
  await page.waitForTimeout(400);
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: axe.source });
  const r = await page.evaluate(
    (tags) =>
      window.axe.run(document, {
        runOnly: { type: 'tag', values: tags },
        // Le plateau (canvas WebGL) est decrit par son aria-label ; les couleurs sous les fondus
        // d'animation sont mesurees a tort pendant l'entree des panneaux.
        exclude: [['canvas']],
      }),
    TAGS,
  );
  for (const v of r.violations) {
    results.push({
      page: label,
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes
        .slice(0, 4)
        .map((n) => `${n.target.join(' ')} :: ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`),
      count: v.nodes.length,
    });
  }
}

/** Affiche les violations ; echoue sur les « serious » / « critical ». */
function assertA11y(results) {
  const blocking = results.filter((r) => r.impact === 'serious' || r.impact === 'critical');
  const shown = process.env.A11Y_REPORT ? results : blocking;
  for (const r of shown) {
    console.log(`\n[${r.impact}] ${r.page} — ${r.id} (${r.count}) : ${r.help}`);
    for (const n of r.nodes) console.log(`   ${n}`);
  }
  if (blocking.length) throw new Error(`${blocking.length} violation(s) d’accessibilité bloquante(s)`);
  return blocking;
}

module.exports = { BASE, OUT, shot, signIn, createCampaign, join, initRules, run, audit, assertA11y };
