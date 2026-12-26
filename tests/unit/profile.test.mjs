import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, Store, UPGRADE_COST, clean } from '../../app/src/core/profile.js';
import { GOAL_SETS, bankGoals, goalsFor, multiplierFor, newlyMet } from '../../app/src/core/goals.js';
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
  for (const raw of ['', '{', 'null', '[]', '"x"', '{"v":99,"shards":"lots","best":null,"levels":{"magnet":1e99},"owned":"all","outfit":"royal","goalSet":-4,"goalHave":[null],"settings":{"music":"loud","quality":"max"}}', '{"shards":-5,"goalSet":9999}']) {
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
  assert.equal(bankGoals(p, run, met), false); assert.deepEqual(p.goalHave, [50, 599, 10]);
  run.dist = 700; run.stats.jumps = 15; run.shards = 0;
  assert.equal(bankGoals(p, run), true); assert.equal(multiplierFor(p), 2); assert.deepEqual(p.goalHave, [0, 0, 0]);
});

test('every goal reads a real statistic', () => {
  const run = new Run({ seed: 1, mode: 'fun' });
  for (const g of GOAL_SETS.flat()) assert.ok(Number.isFinite(g.stat in run.stats ? run.stats[g.stat] : run[g.stat]), g.text);
});
