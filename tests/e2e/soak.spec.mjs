import { expect, test } from '@playwright/test';

// AC11: two minutes of play by the bot. Every animation frame advances three steps and is really drawn,
// so this takes about forty seconds. three.js draws only once per animation frame, so it cannot go faster.
for (const [name, query] of [['WebGPU', 'tier=medium'], ['WebGL2', 'tier=low&gl=1']]) {
  test(`${name}: two minutes of play, no errors, no growth`, async ({ page }) => {
    test.setTimeout(150_000); const problems = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => problems.push(String(e)));
    await page.setViewportSize({ width: 640, height: 360 }); await page.goto(`./?test&seed=11&${query}`); await page.waitForFunction(() => globalThis.sunthief?.state === 'menu');
    expect(await page.evaluate(() => sunthief.stage.webgpu)).toBe(name === 'WebGPU');
    const out = await page.evaluate(async () => {
      const { Bot } = await import(new URL('./src/core/bot.js', location.href).href), g = sunthief, info = g.stage.renderer.info; g.hold(true); let drawn = 0;
      g.store.data.coached = true; g.begin(false); let bot = new Bot(g.run), biomes = new Set(), runs = 1; const marks = [];
      for (let f = 1; f <= 7200; f++) {
        if (g.state === 'over') { g.bank(); g.begin(false); bot = new Bot(g.run); runs++; }
        bot.update(1 / 60); g.step(1 / 60); biomes.add(g.run.seg.biomeName); if (f % 3) continue;
        await new Promise((r) => requestAnimationFrame(r)); g.stage.render(); if (info.render.drawCalls > 20) drawn++;
        if (f % 1200 === 0) { marks.push({ geo: info.memory.geometries, tex: info.memory.textures, inst: g.stage.world.counts().instances, nodes: document.querySelectorAll('*').length, trail: g.run.trail.length }); }
      }
      return { marks, biomes: [...biomes].sort(), dist: Math.round(g.run.dist), runs, drawn, turns: g.run.stats.turns };
    });
    console.log(name, JSON.stringify(out)); expect(problems).toEqual([]); expect(out.biomes).toEqual(['causeway', 'jungle', 'sanctum']); expect(out.dist).toBeGreaterThan(1200); expect(out.drawn).toBeGreaterThan(2300);
    const [a, b] = [out.marks[1], out.marks.at(-1)]; expect(b.geo).toBeLessThanOrEqual(a.geo + 2); expect(b.tex).toBeLessThanOrEqual(a.tex + 2); expect(b.nodes).toBeLessThanOrEqual(a.nodes + 5); expect(Math.max(...out.marks.map((m) => m.inst))).toBeLessThan(2500);
  });
}
