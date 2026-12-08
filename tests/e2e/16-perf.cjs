// Phase 7.3 : profil du plateau Pixi sous charge (300 jetons, 400 murs, 40 lumieres, brouillard).
// Mesure le cout d'une image complete (rendu force) et d'une mise a jour des jetons.
// Chromium sans GPU (SwiftShader) : les chiffres sont pessimistes, seuils larges.
const { BASE, shot, signIn, createCampaign, run } = require('./lib.cjs');

const MAX_FRAME_P95 = Number(process.env.PERF_FRAME_P95 || 120);

run(async ({ mk }) => {
  const stamp = Date.now();
  const gm = await mk('gm');
  await signIn(gm, 'Martin le MJ', `gm${stamp}@test.dev`);
  const { cid } = await createCampaign(gm, 'Banc d’essai');
  await gm.goto(`${BASE}/play/${cid}`);
  await gm.getByRole('button', { name: 'Scène vierge' }).click();
  await gm.getByLabel('Brouillard').check();
  await gm.getByText('Toutes les scènes').click();
  await gm.waitForFunction(() => window.__board && window.__board.grid.size > 0, null, { timeout: 20000 });
  await gm.waitForTimeout(1000);

  const result = await gm.evaluate(() => {
    const b = window.__board;
    const gs = b.grid.size;
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const W = 40 * gs;
    const now = { seconds: 0, nanoseconds: 0, toMillis: () => 0 };
    const walls = Array.from({ length: 400 }, (_, i) => {
      const x = rnd() * W;
      const y = rnd() * W;
      const a = rnd() * Math.PI;
      const l = gs * (1 + rnd() * 3);
      return {
        id: `w${i}`,
        x1: x,
        y1: y,
        x2: x + Math.cos(a) * l,
        y2: y + Math.sin(a) * l,
        kind: i % 10 === 0 ? 'door' : 'wall',
        open: false,
        locked: false,
      };
    });
    const lights = Array.from({ length: 40 }, (_, i) => ({
      id: `l${i}`,
      x: rnd() * W,
      y: rnd() * W,
      bright: 2,
      dim: 4,
      color: '#ffcc88',
      intensity: 0.6,
      on: true,
    }));
    const tokens = (shift) =>
      Array.from({ length: 300 }, (_, i) => ({
        id: `t${i}`,
        name: `Jeton ${i}`,
        imageUrl: null,
        assetId: null,
        x: ((i % 20) + 0.5) * gs * 2 + shift,
        y: (Math.floor(i / 20) + 0.5) * gs * 2,
        size: 1,
        rotation: 0,
        layer: 'token',
        hidden: false,
        locked: false,
        ownerIds: [],
        color: '#e9b949',
        showName: i % 3 === 0,
        bar: i % 2 ? { value: 5, max: 10, public: true } : null,
        conditions: i % 5 === 0 ? ['poisoned'] : [],
        sight: i < 30 ? { enabled: true, range: 8, darkvision: 0 } : null,
        light: i % 25 === 0 ? { bright: 2, dim: 4, color: '#ffaa55' } : null,
        createdAt: now,
        updatedAt: now,
      }));
    const time = (fn) => {
      const t = performance.now();
      fn();
      return performance.now() - t;
    };
    const setup = {
      walls: time(() => b.setWalls(walls)),
      lights: time(() => b.setLights(lights)),
      tokens: time(() => b.setTokens(tokens(0))),
    };
    // Repartition du temps : rendu GPU (app.render), vision (murs/lumieres), reste (tick)
    const spent = { render: 0, vision: 0 };
    const wrap = (obj, key, bucket) => {
      const orig = obj[key].bind(obj);
      obj[key] = (...a) => {
        const t = performance.now();
        const r = orig(...a);
        spent[bucket] += performance.now() - t;
        return r;
      };
    };
    wrap(b.app, 'render', 'render');
    wrap(b, 'updateVision', 'vision');
    b.renderFrame();
    spent.render = 0;
    spent.vision = 0;
    const frames = [];
    for (let i = 0; i < 60; i++) {
      b.world.x -= 3;
      b.invalidate();
      frames.push(time(() => b.renderFrame()));
    }
    // Deplacement de tous les jetons (snapshot Firestore) puis image
    const frameSpent = { ...spent };
    spent.render = 0;
    spent.vision = 0;
    const update = [];
    for (let i = 0; i < 10; i++) update.push(time(() => b.setTokens(tokens((i + 1) * 2)) || b.renderFrame()));
    const stat = (a) => {
      const s = [...a].sort((x, y) => x - y);
      return {
        avg: Math.round((s.reduce((p, c) => p + c, 0) / s.length) * 10) / 10,
        p95: Math.round(s[Math.floor(s.length * 0.95)] * 10) / 10,
      };
    };
    return {
      setup: Object.fromEntries(Object.entries(setup).map(([k, v]) => [k, Math.round(v)])),
      frame: stat(frames),
      update: stat(update),
      tokens: b.tokens.size,
      breakdown: {
        frame: { render: Math.round(frameSpent.render / 60), vision: Math.round(frameSpent.vision / 60) },
        update: { render: Math.round(spent.render / 10), vision: Math.round(spent.vision / 10) },
      },
    };
  });
  await shot(gm, '160-perf-board');
  if (result.tokens < 300) throw new Error(`Jetons rendus : ${result.tokens}`);
  if (result.frame.p95 > MAX_FRAME_P95) throw new Error(`Image trop lente : p95 ${result.frame.p95} ms`);
  return result;
});
