// Measures sustained frame cost with the bot playing 90 seconds of track. WebGPU: gaps between completed
// frames with the GPU kept busy. WebGL 2: update, draw and a read-back that waits for the GPU. Needs a server on :4180/sunthief/ (see playwright.config.mjs).
import { chromium } from '@playwright/test';

const args = ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'];
const CASES = [
  ['ultra 2560x1440 WebGPU gritty', 1280, 720, 2, 'tier=ultra', 'gritty'], ['ultra 2560x1440 WebGPU fun', 1280, 720, 2, 'tier=ultra', 'fun'],
  ['low 390x844@2 WebGL2 gritty', 390, 844, 2, 'tier=low&gl=1&dpr=2', 'gritty'],
];
const browser = await chromium.launch({ args, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
// Cases run one after another on purpose: they would slow each other down and spoil the numbers.
for (const [name, width, height, deviceScaleFactor, query, mode] of CASES) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.addInitScript((m) => localStorage.setItem('sunthief.profile', JSON.stringify({ mode: m, coached: true })), mode);
  await page.goto(`${process.env.URL ?? 'http://localhost:4180/sunthief/'}?test&seed=11&${query}`);
  await page.waitForFunction(() => globalThis.sunthief?.state === 'menu', null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    const { Bot } = await import(new URL('./src/core/bot.js', location.href).href), g = sunthief; g.hold(true);
    if (location.search.includes('dpr=2')) { g.stage.q = { ...g.stage.q, dpr: 2 }; g.stage.resize(); } // the criterion is stated at 2x
    const all = [], where = {}, cpu = []; let play = 0;
    g.begin(false); const bot = new Bot(g.run), at = (a, k) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))];
    const advance = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) { bot.update(1 / 60); g.step(1 / 60); } cpu.push((performance.now() - t) / n); play += n; };
    while (play < 5400) {
      const b = g.run.seg.biomeName;
      await g.stage.measure(50, () => advance(1)); const gaps = g.stage.gaps;
      all.push(...gaps); (where[b] ??= []).push(...gaps); advance(170);
    }
    const c = g.stage.canvas; return { size: `${c.width}x${c.height}`, frames: all.length, median: at(all, 0.5), p95: at(all, 0.95), worst: at(all, 1), cpu: at(cpu, 0.5), biome: Object.fromEntries(Object.entries(where).map(([k, v]) => [k, +at(v, 0.5).toFixed(1)])), state: g.state };
  });
  console.log(name.padEnd(32), r.size.padEnd(10), `median ${r.median.toFixed(1)} ms  p95 ${r.p95.toFixed(1)}  worst ${r.worst.toFixed(1)}  (${r.frames} frames)  update ${r.cpu.toFixed(2)}`, JSON.stringify(r.biome), r.state);
  await page.close();
}
await browser.close();
