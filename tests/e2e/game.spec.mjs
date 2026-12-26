import { expect, test } from '@playwright/test';

const KEY = 'sunthief.profile';
const save = (over = {}) => JSON.stringify({ v: 1, mode: 'fun', coached: true, ...over });
/** Open the game, collect problems, and wait for the title screen. Low tier unless a test needs more. */
async function open(page, { query = 'tier=low', profile = save(), problems = [] } = {}) {
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  // Only seed the save on the first load, so reload tests see what the game wrote.
  if (profile !== null) await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem(k, v); } }, [KEY, profile]);
  await page.goto(`./?test&seed=3&${query}`);
  await page.waitForFunction(() => globalThis.sunthief?.state === 'menu');
  return problems;
}
const state = (page) => page.evaluate(() => sunthief.state);
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
/** Straight, empty path, so timing does not depend on the track. */
const clearPath = (page) => page.evaluate(() => { Object.assign(sunthief.run.seg, { obstacles: [], voids: [], shards: [], pickups: [], length: 1e6 }); });

test.describe('AC1 mode switch', () => {
  test('tap, drag and arrow keys all change mode, and it is remembered', async ({ page }) => {
    const problems = await open(page);
    const mode = () => page.locator('html').getAttribute('data-mode');
    await page.getByText('Gritty', { exact: true }).click(); expect(await mode()).toBe('gritty');
    await expect.poll(() => page.evaluate(() => sunthief.stage.night)).toBeGreaterThan(0.98);
    expect(await page.evaluate(() => [sunthief.run.mode, sunthief.sound.mode, sunthief.run.rules.v1])).toEqual(['gritty', 'gritty', 26]);
    await page.keyboard.press('ArrowUp'); expect(await mode()).toBe('fun');
    const arc = await page.locator('#arc').boundingBox();
    await page.mouse.move(arc.x + 40, arc.y + 12); await page.mouse.down(); await page.mouse.move(arc.x + 60, arc.y + arc.height * 0.5, { steps: 4 });
    const mid = await page.evaluate(() => sunthief.stage.nightGoal); expect(mid).toBeGreaterThan(0.3); expect(mid).toBeLessThan(0.7);
    await page.mouse.move(arc.x + 30, arc.y + arc.height - 4, { steps: 4 }); await page.waitForTimeout(500); await page.mouse.up(); // people pause before letting go
    expect(await mode()).toBe('gritty');
    await page.reload(); await page.waitForFunction(() => globalThis.sunthief?.state === 'menu');
    expect(await mode()).toBe('gritty'); await expect(page.getByRole('radio', { name: /Gritty/ })).toBeChecked();
    expect(problems).toEqual([]);
  });
});

test.describe('AC2 controls in the browser', () => {
  test('keys', async ({ page }) => {
    await open(page); await page.evaluate(() => sunthief.begin(false)); await clearPath(page);
    const lane = () => page.evaluate(() => sunthief.run.lane);
    await page.keyboard.press('ArrowLeft'); await expect.poll(lane).toBe(-1); await page.keyboard.press('KeyD'); await expect.poll(lane).toBe(0);
    await page.keyboard.press('Space'); await expect.poll(() => page.evaluate(() => sunthief.run.stats.jumps)).toBe(1);
    await page.waitForFunction(() => sunthief.run.grounded); await page.keyboard.press('ArrowDown'); await expect.poll(() => page.evaluate(() => sunthief.run.stats.slides)).toBe(1);
  });
  test('swipes, double tap, and one long swipe is one move', async ({ browser }) => {
    const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }), page = await ctx.newPage();
    await open(page); await page.evaluate(() => sunthief.begin(false)); await clearPath(page);
    const cdp = await ctx.newCDPSession(page), clock = { at: 0 }, touch = (type, x, y) => { clock.at = type === 'touchStart' ? Math.max(clock.at + 0.05, Date.now() / 1000) : clock.at + 0.01; return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }], timestamp: clock.at }); };
    const swipe = async (dx, dy) => { await touch('touchStart', 200, 420); for (let i = 1; i <= 5; i++) await touch('touchMove', 200 + (dx * i) / 5, 420 + (dy * i) / 5); await touch('touchEnd'); };
    await swipe(170, 8); await expect.poll(() => page.evaluate(() => sunthief.run.lane)).toBe(1); await swipe(-60, 0); await expect.poll(() => page.evaluate(() => sunthief.run.lane)).toBe(0);
    await swipe(0, -90); await expect.poll(() => page.evaluate(() => sunthief.run.stats.jumps)).toBe(1); await page.waitForFunction(() => sunthief.run.grounded); await swipe(0, 90); await expect.poll(() => page.evaluate(() => sunthief.run.stats.slides)).toBe(1);
    await page.evaluate(() => { sunthief.run.charge = 1; }); for (let i = 0; i < 2; i++) { await touch('touchStart', 200, 420); await touch('touchEnd'); } await expect.poll(() => page.evaluate(() => sunthief.run.stats.bursts)).toBe(1);
    await ctx.close();
  });
});

test.describe('AC4 and AC5 flow', () => {
  test('buying, wearing and results survive a reload; retry is one tap', async ({ page }) => {
    await open(page, { profile: save({ shards: 700 }) });
    await page.getByRole('button', { name: 'Upgrades' }).click(); await page.getByRole('button', { name: 'Upgrade Magnet for 100 shards' }).click(); await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Runners' }).click(); await page.getByRole('button', { name: 'Buy Cinder for 500 shards' }).click(); await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Run', exact: true }).click(); await page.waitForFunction(() => sunthief.state === 'play'); await clearPath(page);
    await page.evaluate(() => { sunthief.run.shards = 30; sunthief.run.dist = 640; sunthief.run.seg.obstacles.push({ kind: 'pillar', s: sunthief.run.s + 6, lanes: 7, depth: 0.8, h: 1, done: false }); });
    await expect(page.locator('#over')).toBeVisible({ timeout: 10_000 }); await expect(page.locator('#over-line')).toContainText('You ran into a pillar.'); await expect(page.locator('#over-title')).toHaveText('New best'); await expect(page.locator('#over-goals')).toContainText('Run 600 m in one run');
    await page.waitForTimeout(600); const t = Date.now(); await page.getByRole('button', { name: 'Run again' }).click(); await page.waitForFunction(() => sunthief.state === 'play' && sunthief.run.dist > 0); expect(Date.now() - t).toBeLessThan(1500);
    await page.reload(); await page.waitForFunction(() => globalThis.sunthief?.state === 'menu'); const d = await stored(page);
    expect(d).toMatchObject({ outfit: 'ember', runs: 2 }); expect(d.shards).toBeGreaterThanOrEqual(130); // the retry was under way when the page reloaded, so it counts too
    expect(d.levels.magnet).toBe(1); expect(d.best.fun).toBeGreaterThanOrEqual(640); expect(d.best.gritty).toBe(0);
  });
  test('first run coaches each move, holding time until it is made', async ({ page }) => {
    await open(page, { profile: save({ coached: false }) }); await page.evaluate(() => sunthief.begin(false));
    for (const [text, key] of [['to dodge', 'ArrowRight'], ['to jump', 'ArrowUp'], ['to slide', 'ArrowDown'], ['to turn', 'ArrowLeft']]) {
      await expect(page.locator('#coach p')).toContainText(text, { timeout: 15_000 }); await page.waitForFunction(() => sunthief.run.coaching()?.hold, null, { timeout: 15_000 });
      if (key === 'ArrowUp') { await page.keyboard.press('ArrowDown'); expect(await page.evaluate(() => sunthief.run.stats.slides)).toBe(0); } // a wrong move is ignored while time is held
      await page.keyboard.press(key);
    }
    await expect.poll(async () => (await stored(page)).coached, { timeout: 10_000 }).toBe(true); expect(await page.evaluate(() => sunthief.run.stats.stumbles)).toBe(0);
  });
  test('pause stops the run, by key, button, blur and settings, and resume goes on', async ({ page }) => {
    await open(page); await page.evaluate(() => sunthief.begin(false)); await clearPath(page); const dist = () => page.evaluate(() => sunthief.run.dist);
    await page.keyboard.press('Escape'); await expect(page.locator('#paused')).toBeVisible(); const a = await dist(); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(300); expect(await dist()).toBe(a); expect(await page.evaluate(() => sunthief.run.lane)).toBe(0);
    await page.locator('#paused').getByRole('button', { name: 'Settings' }).click(); await expect(page.locator('#sheet')).toBeVisible(); await page.getByText('Reduce motion').click(); expect(await page.evaluate(() => sunthief.stage.calm)).toBe(true); await page.getByRole('button', { name: 'Close' }).click(); await expect(page.locator('#paused')).toBeVisible();
    await page.getByRole('button', { name: 'Keep running' }).click(); await expect.poll(dist).toBeGreaterThan(a); await page.evaluate(() => dispatchEvent(new Event('blur'))); await expect(page.locator('#paused')).toBeVisible();
    await page.getByRole('button', { name: 'End this run' }).click(); expect(await state(page)).toBe('menu');
  });
  test('carry on for shards works once and is paid for', async ({ page }) => {
    await open(page, { profile: save({ shards: 200 }) }); await page.evaluate(() => sunthief.begin(false)); await clearPath(page); const wall = () => page.evaluate(() => { sunthief.run.invincible = 0; sunthief.run.seg.obstacles = [{ kind: 'pillar', s: sunthief.run.s + 4, lanes: 7, depth: 0.8, h: 1, done: false }]; });
    await wall(); const again = page.getByRole('button', { name: /Keep running for/ }); await expect(again).toBeVisible({ timeout: 10_000 }); await page.waitForTimeout(600); await again.click(); expect(await state(page)).toBe('play'); expect((await stored(page)).shards).toBe(50);
    await wall(); await expect(page.locator('#over')).toBeVisible({ timeout: 10_000 }); await expect(again).toBeHidden(); expect((await stored(page)).runs).toBe(1);
  });
});

test.describe('AC6 and AC7 offline and installable', () => {
  test('plays with the network off, from a sub-path, and never calls another origin', async ({ page, context }) => {
    const hosts = new Set(); context.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) hosts.add(u.host); });
    await open(page); await page.waitForFunction(async () => (await navigator.serviceWorker.ready) && !!navigator.serviceWorker.controller, null, { timeout: 30_000 });
    await context.setOffline(true); await page.reload(); await page.waitForFunction(() => globalThis.sunthief?.state === 'menu');
    await page.evaluate(() => sunthief.begin(false)); await expect.poll(() => page.evaluate(() => sunthief.run.dist)).toBeGreaterThan(5);
    expect(await page.evaluate(() => document.fonts.check('20px "Rammetto One"'))).toBe(true); expect([...hosts]).toEqual(['localhost:4180']);
  });
  test('still starts offline ten years later', async ({ page, context }) => {
    await open(page); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30_000 }); await context.setOffline(true);
    await page.clock.setFixedTime(new Date(Date.now() + 10 * 365 * 864e5)); await page.reload(); await page.waitForFunction(() => globalThis.sunthief?.state === 'menu');
  });
  test('manifest and icons are complete and relative', async ({ page, request }) => {
    await page.goto('./'); const href = await page.locator('link[rel=manifest]').evaluate((l) => l.href), m = await (await request.get(href)).json();
    for (const u of [m.start_url, m.scope, ...m.icons.map((i) => i.src)]) expect(u).toMatch(/^\.\//);
    expect(m.icons.map((i) => i.purpose)).toContain('maskable'); for (const i of m.icons) { const px = await (await request.get(new URL(i.src, href).href)).body(); expect(`${px.readUInt32BE(16)}x${px.readUInt32BE(20)}`).toBe(i.sizes); }
    expect((await request.get(await page.locator('link[rel=apple-touch-icon]').evaluate((l) => l.href))).status()).toBe(200);
  });
});

test.describe('AC8 renderers and tiers', () => {
  test('WebGPU by default, WebGL2 when it is missing or refused, tier can be set', async ({ browser }) => {
    test.setTimeout(90_000);
    const run = async (query, init) => { const ctx = await browser.newContext(), page = await ctx.newPage(), problems = []; if (init) await page.addInitScript(init); await open(page, { query, problems }); const r = await page.evaluate(() => [sunthief.stage.webgpu, sunthief.stage.tier]); await page.evaluate(() => sunthief.begin(false)); await page.waitForTimeout(500); await ctx.close(); return [...r, problems]; };
    const [a, b, c] = await Promise.all([run('tier=medium'), run('tier=low', () => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined })), run('tier=low', () => { if (navigator.gpu) navigator.gpu.requestAdapter = async () => null; })]);
    expect(a).toEqual([true, 'medium', []]); expect(b).toEqual([false, 'low', []]); expect(c.slice(0, 2)).toEqual([false, 'low']);
  });
  test('quality can be changed from settings without a reload', async ({ page }) => {
    const problems = await open(page, { query: '', profile: save({ settings: { quality: 'low' } }) }); await page.getByRole('button', { name: 'Settings' }).click(); await page.getByLabel(/Graphics/).selectOption('medium');
    await page.waitForFunction(() => sunthief.stage.tier === 'medium' && document.getElementById('veil').classList.contains('gone'), null, { timeout: 30_000 }); expect(problems).toEqual([]);
  });
});

test.describe('AC8 automatic quality', () => {
  const auto = (page, init, arg) => page.addInitScript(init, arg);
  test('settles on a tier by timing, remembers it, and starts lower after a crash', async ({ page }) => {
    test.setTimeout(90_000); const problems = await open(page, { query: '' }); const d = await stored(page);
    expect(['high', 'ultra']).toContain(d.tuned.tier); expect(d.trying).toBeNull(); expect(problems).toEqual([]);
    // A crash leaves the marker behind, because the page never gets to say goodbye. Plant one in a fresh page.
    const next = await page.context().newPage(); await page.close();
    await next.addInitScript((k) => localStorage.setItem(k, JSON.stringify({ mode: 'fun', coached: true, trying: 'ultra' })), KEY);
    await next.goto('./?test&seed=3'); await next.waitForFunction(() => globalThis.sunthief?.state === 'menu', null, { timeout: 40_000 }); expect(['low', 'medium', 'high']).toContain((await stored(next)).tuned.tier);
  });
  test('a device that stalls ends on the lowest tier instead of hanging', async ({ page }) => {
    test.setTimeout(90_000); await auto(page, () => { if (globalThis.GPUQueue) GPUQueue.prototype.onSubmittedWorkDone = () => new Promise((r) => setTimeout(r, 1500)); });
    await open(page, { query: '' }); expect((await stored(page)).tuned.tier).toBe('low');
  });
});

test.describe('AC10 layout', () => {
  // The third to fifth are phones with the browser's toolbars showing.
  for (const [w, h] of [[320, 568], [390, 844], [390, 664], [360, 612], [430, 739], [844, 390], [820, 1180], [1366, 1024], [1920, 1080]]) for (const mode of ['fun', 'gritty']) {
    test(`${w}x${h} ${mode}: nothing clipped, nothing overlapping, targets at least 44 px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h }); await open(page, { profile: save({ mode, shards: 123456, best: { fun: 1234567, gritty: 1234567 } }) });
      const check = (sel) => page.evaluate((s) => {
        const bad = [], boxes = [...document.querySelectorAll(s)].filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return { n: e.id || e.textContent.trim().slice(0, 24), x: r.left, y: r.top, r: r.right, b: r.bottom, cut: e.id !== 'burst' && e.scrollWidth > e.clientWidth + 1 }; });
        for (const b of boxes) { if (b.x < -0.5 || b.y < -0.5 || b.r > innerWidth + 0.5 || b.b > innerHeight + 0.5) bad.push(`${b.n} is off screen`); if (b.n !== 'score' && b.n !== 'powers' && (b.r - b.x < 44 || b.b - b.y < 44)) bad.push(`${b.n} is ${Math.round(b.r - b.x)}x${Math.round(b.b - b.y)}`); if (b.cut) bad.push(`${b.n} text is clipped`); }
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => { if (a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1) bad.push(`${a.n} overlaps ${b.n}`); })); return bad;
      }, sel);
      expect(await check('#menu button, #menu .pole, #menu h1')).toEqual([]);
      for (const name of ['Upgrades', 'Runners', 'Goals', 'Settings']) { await page.getByRole('button', { name, exact: true }).click(); const box = await page.locator('#sheet').boundingBox(); expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= h, `${name} panel fits`).toBe(true); expect(await page.locator('#sheet').evaluate((d) => d.scrollWidth <= d.clientWidth), `${name} has no sideways scroll`).toBe(true); await page.keyboard.press('Escape'); }
      await page.evaluate(() => sunthief.begin(false)); await clearPath(page); await page.evaluate(() => { Object.assign(sunthief.run, { bonus: 1234567, shards: 9999 }); Object.assign(sunthief.run.power, { magnet: 9, ward: 9, double: 9 }); }); await page.waitForTimeout(150); expect(await check('#hud button, #score, #powers')).toEqual([]);
      const hint = await page.locator('#burst-hint').boundingBox(); expect(hint.x >= 0 && hint.x + hint.width <= w && hint.y >= 0, 'Sunburst hint is on screen').toBe(true);
      await page.keyboard.press('Escape'); expect(await check('#paused button')).toEqual([]);
    });
  }
});

test.describe('hostile conditions', () => {
  test('damaged save, blocked storage and blocked service worker still reach the menu', async ({ browser }) => {
    const go = async (init, profile) => { const ctx = await browser.newContext(), page = await ctx.newPage(); if (init) await page.addInitScript(init); const p = await open(page, { profile }); await page.evaluate(() => sunthief.begin(false)); await page.waitForTimeout(200); await ctx.close(); return p; };
    expect(await Promise.all([go(null, '{"mode":"<img src=x onerror=alert(1)>","shards":"NaN","goalSet":1e9'), go(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); }, null), go(() => { ServiceWorkerContainer.prototype.register = () => Promise.reject(new Error('no')); }, save())])).toEqual([[], [], []]);
  });
  test('keys mashed through the intro, a pause, a loss and a retry', async ({ page }) => {
    const problems = await open(page); await page.getByRole('button', { name: 'Run', exact: true }).click(); const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'ShiftLeft', 'KeyP', 'Enter', 'Escape'];
    for (let i = 0; i < 160; i++) await page.keyboard.press(keys[(i * 7 + (i >> 3)) % keys.length]);
    expect(['play', 'intro', 'paused', 'dead', 'over', 'menu']).toContain(await state(page)); expect(await page.evaluate(() => Number.isFinite(sunthief.run.score) && document.querySelectorAll('dialog[open]').length <= 1)).toBe(true); expect(problems).toEqual([]);
  });
  test('resize and rotate mid-run keep the picture filling the screen', async ({ page }) => {
    await open(page); await page.evaluate(() => sunthief.begin(false)); await clearPath(page);
    for (const [w, h] of [[844, 390], [390, 844], [200, 200], [1600, 500]]) { await page.setViewportSize({ width: w, height: h }); await expect.poll(() => page.evaluate(() => Math.abs(sunthief.stage.camera.aspect - innerWidth / innerHeight) < 0.02)).toBe(true); }
  });
});
