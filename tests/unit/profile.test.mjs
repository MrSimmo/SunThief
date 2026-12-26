import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, Store, UPGRADE_COST, clean } from '../../app/src/core/profile.js';
import { GOAL_SETS, bankGoals, bankRun, goalsFor, multiplierFor, newlyMet } from '../../app/src/core/goals.js';
import { Run } from '../../app/src/core/run.js';

const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('AC4 progress survives a reload', () => {
  const st = memory(), a = new Store(st);
  a.data.shards = 700; a.data.mode = 'gritty'; a.data.best.gritty = 1234;
  assert.ok(a.buyLevel('magnet')); assert.ok(a.pickOutfit('ember'));
  const b = new Store(st);
  assert.equal(b.data.shards, 700 - UPGRADE_COST[0] - 500);
  assert.equal(b.data.levels.magnet, 1); assert.equal(b.data.outfit, 'ember');
  assert.equal(b.data.mode, 'gritty'); assert.equal(b.data.best.gritty, 1234);
});

test('shop refuses what cannot be paid for or does not exist', () => {
  const s = new Store(memory());
  assert.equal(s.buyLevel('magnet'), false); assert.equal(s.buyLevel('__proto__'), false); assert.equal(s.pickOutfit('royal'), false); assert.equal(s.pickOutfit('nope'), false);
  s.data.shards = 1e9; for (let i = 0; i < 9; i++) s.buyLevel('ward');
  assert.equal(s.data.levels.ward, 5);
});

test('damaged, hostile, future or blocked saves fall back safely', () => {
  for (const raw of ['', '{', 'null', '[]', '"x"', '{"v":99,"shards":"lots","best":null,"levels":{"magnet":1e99},"owned":"all","outfit":"royal","goalSet":-4,"goalHave":[null],"settings":{"music":"loud","quality":"max"}}', '{"shards":-5,"goalSet":9999}', '{"tuned":{"tier":"low","key":{"toString":1,"valueOf":1}}}']) {
    const d = new Store(memory({ [KEY]: raw })).data;
    assert.ok(d.shards >= 0 && Number.isFinite(d.shards)); assert.equal(d.outfit, 'dawn');
    assert.ok(d.goalSet >= 0 && d.goalSet <= GOAL_SETS.length); assert.ok(d.levels.magnet <= 5);
    assert.equal(d.settings.quality, 'auto'); assert.ok(Array.isArray(goalsFor(d)));
  }
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const s = new Store(blocked); assert.equal(s.save(), false); assert.equal(s.data.mode, 'fun');
});

test('AC4 goals: tracked live, banked once, and a finished set raises the multiplier', () => {
  const p = clean(null), run = new Run({ seed: 1, mode: 'fun' });
  assert.equal(multiplierFor(p), 1);
  run.shards = 50; run.dist = 599; run.stats.jumps = 10;
  const met = new Set();
  assert.deepEqual(newlyMet(p, run, met), [0]); assert.deepEqual(newlyMet(p, run, met), []);
  assert.equal(bankGoals(p, run, met).set, false); assert.deepEqual(p.goalHave, [50, 599, 10]);
  const next = new Run({ seed: 1, mode: 'fun' }); next.dist = 700; next.stats.jumps = 15;
  assert.deepEqual(bankGoals(p, next), { done: ['Run 600 m in one run', 'Jump 25 times'], set: true }); assert.equal(multiplierFor(p), 2); assert.deepEqual(p.goalHave, [0, 0, 0]);
});

test('a run can be banked at any moment, any number of times, and counts once', () => {
  const p = clean({ shards: 10 }), run = new Run({ seed: 1, mode: 'fun' });
  assert.equal(bankRun(p, run), null, 'nothing to bank before the first step');
  Object.assign(run, { shards: 30, dist: 400.6, score: 900 }); run.stats.jumps = 12;
  for (let i = 0; i < 4; i++) bankRun(p, run);
  assert.deepEqual([p.shards, p.metres, p.runs, p.best.fun, p.goalHave[2]], [40, 400, 1, 900, 12]);
  Object.assign(run, { shards: 45, dist: 700.2, score: 1500 }); run.stats.jumps = 20; bankRun(p, run); bankRun(p, run);
  assert.deepEqual([p.shards, p.metres, p.runs, p.best.fun, p.goalHave[2]], [55, 700, 1, 1500, 20]);
});

test('erasing removes only this game and nothing writes it back', () => {
  const m = new Map([[KEY, '{"shards":5}'], ['another-site', 'keep']]), st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const s = new Store(st); s.erase(); assert.equal(s.save(), false); assert.deepEqual([...m.keys()], ['another-site']);
});

test('every goal reads a real statistic', () => {
  const run = new Run({ seed: 1, mode: 'fun' });
  for (const g of GOAL_SETS.flat()) assert.ok(Number.isFinite(g.stat in run.stats ? run.stats[g.stat] : run[g.stat]), g.text);
});
