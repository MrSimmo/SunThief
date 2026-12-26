import { expect, test } from '@playwright/test';

// One test for each defect the attack pass confirmed (ticket ST-001, attack pass D1 to D23).
const KEY = 'sunthief.profile';
async function open(page, over = {}, query = 'tier=low') {
  await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem(k, v); } }, [KEY, JSON.stringify({ mode: 'fun', coached: true, ...over })]);
  await page.goto(`./?test&seed=3&${query}`); await ready(page);
}
const ready = (page) => page.waitForFunction(() => globalThis.sunthief?.state === 'menu', null, { timeout: 40_000 });
const saved = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const state = (page) => page.evaluate(() => sunthief.state);
const play = (page, more = {}) => page.evaluate((m) => { sunthief.begin(false); Object.assign(sunthief.run.seg, { obstacles: [], voids: [], shards: [], pickups: [], length: 1e6 }); Object.assign(sunthief.run, m); }, more);
const lose = async (page) => { await page.evaluate(() => { const r = sunthief.run; r.invincible = 0; r.seg.obstacles = [{ kind: 'pillar', s: r.s + 4, lanes: 7, depth: 0.8, h: 1, done: false }]; }); await expect(page.locator('#over')).toBeVisible({ timeout: 10_000 }); };

test('D1 erase removes this game only, and it stays erased', async ({ page }) => {
  await open(page, { shards: 1234, best: { fun: 777 } }); await page.evaluate(() => localStorage.setItem('some-other-app', 'keep')); await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Erase all progress' }).click(); await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Tap again to erase everything' }).click()]); await ready(page);
  expect(await page.evaluate(() => [sunthief.store.data.shards, sunthief.store.data.best.fun, localStorage.getItem('some-other-app')])).toEqual([0, 0, 'keep']);
});
test('D2 closing the page at game over, or mid-run, keeps the run, and nothing is counted twice', async ({ page }) => {
  await open(page); await play(page, { shards: 300, bonus: 4000, dist: 300 }); await lose(page); await expect(page.locator('#over-title')).toHaveText('New best'); await page.reload(); await ready(page);
  const a = await saved(page); expect([a.shards, a.runs]).toEqual([300, 1]); expect(a.best.fun).toBeGreaterThan(4000);
  await play(page, { shards: 40, dist: 100 }); await page.waitForTimeout(100); await page.reload(); await ready(page); expect([(await saved(page)).shards, (await saved(page)).runs]).toEqual([340, 2]);
  await play(page, { shards: 10, dist: 100 }); await lose(page); await page.waitForTimeout(600); await page.getByRole('button', { name: /Keep running for/ }).click(); await page.evaluate(() => { sunthief.run.shards += 5; }); await lose(page); await page.waitForTimeout(600); await page.getByRole('button', { name: 'Back to the temple' }).click();
  await expect.poll(() => state(page)).toBe('menu'); expect([(await saved(page)).shards, (await saved(page)).runs]).toEqual([340 + 10 - 150 + 5, 3]);
});
test('D3 hammering Escape at game over never leaves an empty screen', async ({ page }) => {
  await open(page); await page.keyboard.press('Enter'); await page.waitForFunction(() => sunthief.state === 'play'); await play(page); await lose(page); for (let i = 0; i < 12; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(30); }
  await expect.poll(async () => (await state(page)) === 'menu' || (await page.locator('#over').isVisible())).toBe(true); await page.waitForTimeout(700); await page.keyboard.press('Escape'); await expect(page.locator('#menu')).toBeVisible();
});
test('D4 losing the graphics saves the run and offers a way on', async ({ page }) => {
  await open(page, {}, 'tier=low&gl=1'); await play(page, { shards: 500, dist: 5000 }); await page.waitForTimeout(120); await page.evaluate(() => sunthief.stage.renderer.backend.gl.getExtension('WEBGL_lose_context').loseContext());
  await expect(page.getByRole('button', { name: 'Start again' })).toBeVisible(); await page.waitForTimeout(1500); await expect(page.locator('dialog[open]')).toHaveCount(0); await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Start again' }).click()]); await ready(page); expect((await saved(page)).shards).toBe(500);
});
test('D5 a second tab with older progress does not overwrite newer progress', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage(); await open(a, { shards: 100 }); await open(b, { shards: 100 }); await play(b, { shards: 700, dist: 900 }); await lose(b); await b.close(); await expect.poll(() => a.evaluate(() => sunthief.store.data.shards)).toBe(800);
  await a.reload(); await ready(a); expect((await saved(a)).shards).toBe(800);
});
test('D6 after a purchase the keyboard keeps its place and Enter does not start a run', async ({ page }) => {
  await open(page, { shards: 200 }); await page.getByRole('button', { name: 'Upgrades' }).click(); await page.getByRole('button', { name: /Upgrade Ward/ }).focus(); await page.keyboard.press('Enter'); expect(await page.evaluate(() => document.activeElement.dataset.key)).toBe('ward');
  await page.keyboard.press('Enter'); await page.keyboard.press('Space'); expect(await state(page)).toBe('menu'); await expect(page.locator('#sheet')).toBeVisible(); expect((await saved(page)).shards).toBe(100);
});
test('D7 holding Space after a mouse pause and resume does not pause again', async ({ page }) => {
  await open(page); await play(page); await page.locator('#pause').click(); await page.getByRole('button', { name: 'Keep running' }).click(); await page.locator('#pause').focus(); for (let i = 0; i < 5; i++) await page.keyboard.down('Space'); await page.keyboard.up('Space'); expect(await state(page)).toBe('play');
});
test('D8 and D11 swipes from a button work, and one slow swipe is one move', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }), page = await ctx.newPage(); await open(page); await play(page); const cdp = await ctx.newCDPSession(page), box = await page.locator('#burst').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  // Touches carry their own timestamps, so a busy test machine cannot stretch a swipe.
  let at = Date.now() / 1000; const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp: at });
  const swipe = async (sx, sy, dx, dy, steps, gap) => { at = Math.max(at + 0.3, Date.now() / 1000); await touch('touchStart', [{ x: sx, y: sy }]); for (let i = 1; i <= steps; i++) { at += (gap || 8) / 1000; await touch('touchMove', [{ x: sx + (dx * i) / steps, y: sy + (dy * i) / steps }]); } await touch('touchEnd', []); };
  await swipe(x, y, 0, -120, 5, 0); await expect.poll(() => page.evaluate(() => sunthief.run.stats.jumps)).toBe(1); await swipe(x, y, -90, 0, 5, 0); await expect.poll(() => page.evaluate(() => sunthief.run.lane)).toBe(-1);
  await page.evaluate(() => { sunthief.run.stats.lanes = 0; }); await swipe(60, 420, 300, 0, 26, 24); await page.waitForTimeout(200); expect(await page.evaluate(() => sunthief.run.stats.lanes)).toBe(1);
  await page.evaluate(() => { sunthief.run.charge = 1; }); await page.touchscreen.tap(x, y); await expect.poll(() => page.evaluate(() => sunthief.run.stats.bursts)).toBe(1); await ctx.close();
});
test('D9 a reload while loading is not taken for a crash, and a capped display keeps its quality', async ({ page }) => {
  test.setTimeout(90_000); await open(page, {}, ''); const tier = (await saved(page)).tuned.tier; await page.evaluate(() => { sunthief.store.data.tuned = null; sunthief.store.save(); });
  for (let i = 0; i < 2; i++) { await page.goto('./?test&seed=3'); await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).trying, KEY, { polling: 10, timeout: 10_000 }).catch(() => {}); } await page.goto('./?test&seed=3'); await ready(page); expect((await saved(page)).tuned.tier).toBe(tier);
  expect(await page.evaluate(() => { const s = sunthief.stage; sunthief.hold(true); s.scale = 1; s.slow = []; s.trial = null; let tooSlow = false; for (let i = 0; i < 1500; i++) tooSlow ||= s.adapt(33.3, 1000 / 60); return [s.scale, tooSlow]; })).toEqual([1, false]);
  const slow = await page.evaluate(() => { const s = sunthief.stage; s.scale = 1; s.slow = []; s.trial = null; s.cap = 0; let t = false; for (let i = 0; i < 1500; i++) t ||= s.adapt(60 * s.scale ** 2 + 20, 1000 / 60); return [s.scale, t]; }); expect(slow).toEqual([0.5, true]); // a device that really is too slow
});
test('D10 and D16 focus can be seen in Gritty, dialogs are named, the score is not announced', async ({ page }) => {
  await open(page, { mode: 'gritty' }); await page.keyboard.press('Tab'); await page.locator('[data-sheet=upgrades]').focus(); const ring = await page.locator('[data-sheet=upgrades]').evaluate((b) => { const s = getComputedStyle(b); return [parseFloat(s.outlineWidth) >= 3, parseFloat(s.outlineOffset) < -2]; }); expect(ring).toEqual([true, true]);
  await page.keyboard.press('Enter'); await expect(page.getByRole('dialog', { name: 'Upgrades' })).toBeVisible(); await page.keyboard.press('Escape'); expect(await page.locator('#score').evaluate((e) => e.tagName)).toBe('DIV');
});
test('D13 changing quality while paused holds the run until the player resumes', async ({ page }) => {
  await open(page, { settings: { quality: 'low' } }, ''); await play(page); await page.keyboard.press('Escape'); await page.locator('#paused').getByRole('button', { name: 'Settings' }).click(); await page.getByLabel(/Graphics/).selectOption('medium'); await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.waitForFunction(() => sunthief.stage.tier === 'medium' && document.getElementById('veil').classList.contains('gone'), null, { timeout: 30_000 }); await expect(page.locator('#paused')).toBeVisible(); expect(await state(page)).toBe('paused');
});
test('D14, D18, D19 a finished set is announced, coaching ends with the run, and the intro always roars', async ({ page }) => {
  await open(page, { shards: 500, goalHave: [50, 600, 24] }); await play(page, { dist: 50 }); await page.evaluate(() => { sunthief.run.stats.jumps = 2; }); await lose(page); await expect(page.locator('#over-goals')).toContainText('Your score is now ×2'); await expect(page.locator('#coach')).toBeHidden();
  await page.waitForTimeout(600); await page.getByRole('button', { name: 'Back to the temple' }).click(); await page.evaluate(() => { sunthief.stage.roared = true; sunthief.begin(true); }); expect(await page.evaluate(() => sunthief.stage.roared)).toBe(false);
});
test('D20 sound stays off while paused, and D22 updates skip the HTTP cache', async ({ page }) => {
  await open(page); await page.mouse.click(5, 5); await play(page); await page.keyboard.press('Escape'); await expect.poll(() => page.evaluate(() => sunthief.sound.ctx.state)).toBe('suspended'); await page.locator('#paused').getByRole('button', { name: 'Settings' }).click(); await page.waitForTimeout(150); expect(await page.evaluate(() => sunthief.sound.ctx.state)).toBe('suspended');
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).updateViaCache)).toBe('none');
});
test('D23 very small windows keep every menu control clear of the others', async ({ page }) => {
  for (const mode of ['fun', 'gritty']) for (const [w, h] of [[320, 256], [360, 300], [320, 480]]) {
    await page.setViewportSize({ width: w, height: h }); await open(page, { mode }); await page.evaluate((m) => sunthief.ui.pickMode(m, true), mode);
    expect(await page.evaluate(() => { const bad = [], b = [...document.querySelectorAll('#menu button, #menu .pole, #menu h1')].filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return { n: e.id || e.textContent.trim().slice(0, 16), x: r.left, y: r.top, r: r.right, b: r.bottom }; }); b.forEach((p, i) => { if (p.x < -1 || p.y < -1 || p.r > innerWidth + 1 || p.b > innerHeight + 1) bad.push(p.n + ' off'); b.slice(i + 1).forEach((q) => { if (p.x < q.r - 1 && q.x < p.r - 1 && p.y < q.b - 1 && q.y < p.b - 1) bad.push(`${p.n} over ${q.n}`); }); }); return bad; }), `${mode} ${w}x${h}`).toEqual([]);
  }
});
test('a file that does not match its hash fails the install, and the next visit repairs it', async ({ page, context }) => {
  let stale = true; await context.route('**/css/ui.css', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()) + (stale ? '/* old */' : '') }); });
  await open(page); await page.waitForTimeout(1500); expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active)).toBe(false);
  stale = false; await page.reload(); await ready(page); await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 20_000 });
});
