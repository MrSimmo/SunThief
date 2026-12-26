import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from '../../app/src/core/run.js';
import { Bot } from '../../app/src/core/bot.js';
import { HALF_J, LANE } from '../../app/src/core/config.js';
import { Track } from '../../app/src/core/track.js';

const DT = 1 / 60;
function play(run, { metres = 5000, bot = new Bot(run) } = {}) {
  while (run.phase === 'running' && run.dist < metres) { bot.update(DT); run.advance(DT); run.drain(); }
  return run;
}
/** A run on an empty endless straight, so each rule can be checked alone. */
function bare(mode = 'gritty', opts = {}) {
  const run = new Run({ seed: 1, mode, ...opts });
  Object.assign(run.seg, { obstacles: [], voids: [], shards: [], pickups: [], length: 1e6, end: 'left' });
  run.s = 50;
  return run;
}
const tick = (run, seconds) => { const e = []; for (let t = 0; t < seconds; t += DT) { run.advance(DT); e.push(...run.drain()); } return e; };
const obstacle = (kind, s, lanes, extra = {}) => ({ kind, s, lanes, depth: 0.5, h: 0.95, done: false, smashed: false, side: 0, v: 0, ...extra });

for (const mode of ['fun', 'gritty']) {
  test(`AC3 fairness: the bot survives 5 km on 40 seeds in ${mode}`, () => {
    const failed = [];
    for (let seed = 1; seed <= 40; seed++) {
      const run = play(new Run({ seed: seed * 7919, mode }));
      if (run.phase !== 'running') failed.push({ seed, dist: Math.round(run.dist), cause: run.cause, biome: run.seg.biomeName, stumbles: run.stats.stumbles });
    }
    assert.deepEqual(failed, []);
  });
}

test('AC3 without help: no Sunburst, no pickups, still 5 km', () => {
  for (const mode of ['fun', 'gritty']) for (let seed = 1; seed <= 20; seed++) {
    const run = new Run({ seed: seed * 104729, mode });
    const bot = new Bot(run);
    while (run.phase === 'running' && run.dist < 5000) {
      run.charge = 0; run.power.ward = 0;
      bot.update(DT); run.advance(DT); run.drain();
    }
    assert.equal(run.phase, 'running', `${mode} seed ${seed} died of ${run.cause} at ${Math.round(run.dist)} m`);
  }
});

test('AC2 every hazard type appears, and both-way junctions exist', () => {
  const kinds = new Set(), ends = new Set(), floors = new Set();
  for (let seed = 1; seed <= 6; seed++) {
    let seg = new Track({ seed, mode: 'gritty' }), t = seg; seg = t.root;
    for (let i = 0; i < 40; i++) {
      t.ensure(seg, 1); ends.add(seg.end);
      seg.obstacles.forEach((o) => kinds.add(o.kind)); seg.tiles.forEach((k) => floors.add(k.kind));
      seg = seg.next.left ?? seg.next.right;
    }
  }
  assert.deepEqual([...kinds].sort(), ['beam', 'hurdle', 'pillar', 'roller', 'swing']);
  assert.deepEqual([...ends].sort(), ['both', 'left', 'right']);
  assert.deepEqual([...floors].sort(), ['gap', 'gapA', 'gapB', 'ledge', 'solid']);
});

test('AC2 lane, jump and slide', () => {
  const run = bare();
  run.input('left'); tick(run, 0.3);
  assert.equal(run.lane, -1); assert.ok(Math.abs(run.x + LANE) < 0.01);
  run.input('left'); assert.equal(run.drain()[0].type, 'edge');
  run.input('up'); tick(run, 0.3); assert.ok(run.y > 1.5);
  tick(run, 0.6); assert.equal(run.y, 0); assert.ok(run.grounded);
  run.input('down'); tick(run, 0.1); assert.ok(run.slide > 0);
  tick(run, 0.8); assert.equal(run.slide, 0);
  run.input('up'); tick(run, 0.2); run.input('down'); tick(run, 0.2);
  assert.ok(run.grounded && run.slide > 0, 'down in the air drops into a slide');
});

test('AC2 turns: right way goes round, no input falls or hits the wall', () => {
  for (const lane of [-1, 0, 1]) {
    const run = new Run({ seed: 5, mode: 'fun' });
    Object.assign(run.seg, { obstacles: [], voids: [], end: 'left' });
    run.track.ensure(run.seg, 1);
    run.lane = lane; run.x = lane * LANE; run.s = run.seg.length - 6;
    const from = run.seg;
    run.input('left'); tick(run, 1.2);
    assert.notEqual(run.seg, from); assert.equal(run.heading, 3); assert.equal(run.lane, lane, 'keeps its lane');
    assert.equal(run.phase, 'running');
  }
  const run = new Run({ seed: 5, mode: 'fun' });
  Object.assign(run.seg, { obstacles: [], voids: [] });
  run.s = run.seg.length - 6; tick(run, 4);
  assert.equal(run.phase, 'dead'); assert.equal(run.cause, 'fall');
});

test('AC2 world position is continuous through a turn', () => {
  const run = new Run({ seed: 11, mode: 'gritty' }), bot = new Bot(run);
  let p = run.world();
  while (run.stats.turns < 6 && run.phase === 'running') {
    bot.update(DT); run.advance(DT); run.drain();
    const q = run.world();
    assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 1.6, `jumped ${Math.hypot(q.x - p.x, q.z - p.z)} m`);
    p = q;
  }
  assert.equal(run.stats.turns, 6);
});

test('AC2 stumble brings the guardian; a second one ends the run; waiting clears it', () => {
  const run = bare('fun');
  run.seg.obstacles = [obstacle('hurdle', 70, 7), obstacle('hurdle', 95, 7)];
  run.chase = 0;
  const ev = tick(run, 2.2).map((e) => e.type);
  assert.ok(ev.includes('stumble')); assert.ok(run.chase > 0.5);
  tick(run, 2.5);
  assert.equal(run.cause, 'caught');

  const later = bare('fun');
  later.seg.obstacles = [obstacle('hurdle', 70, 7), obstacle('hurdle', 190, 7)];
  tick(later, 14);
  assert.equal(later.phase, 'running'); assert.equal(later.stats.stumbles, 2);
});

test('AC2 gaps: jump clears them, running in does not', () => {
  const make = () => { const r = bare(); r.seg.voids = [{ s0: 70, s1: 74.4, lanes: 7 }]; return r; };
  const jump = make(); while (jump.s < 69.3) jump.advance(DT); jump.input('up'); tick(jump, 1);
  assert.equal(jump.phase, 'running');
  const fall = make(); tick(fall, 3); assert.equal(fall.cause, 'fall');
});

test('clipping an obstacle sideways is a stumble back to the old lane', () => {
  const run = bare();
  run.seg.obstacles = [obstacle('pillar', 70, 4, { depth: 0.8 })];
  while (run.s < 69) run.advance(DT);
  run.input('right'); tick(run, 0.4);
  assert.equal(run.phase, 'running'); assert.equal(run.lane, 0); assert.equal(run.stats.stumbles, 1);
});

test('AC4 power-ups: ward absorbs one hit, magnet pulls, double doubles', () => {
  const w = bare(); w.seg.obstacles = [obstacle('pillar', 70, 7)]; w.power.ward = 10;
  const ev = tick(w, 2).map((e) => e.type);
  assert.ok(ev.includes('wardBreak')); assert.equal(w.phase, 'running'); assert.equal(w.power.ward, 0);

  const shards = () => [{ s: 80, lane: 1, y: 0.9, taken: false, big: false }];
  const far = bare(); far.lane = -1; far.x = -LANE; far.seg.shards = shards(); tick(far, 3); assert.equal(far.shards, 0);
  const mag = bare(); mag.lane = -1; mag.x = -LANE; mag.power.magnet = 9; mag.seg.shards = shards(); tick(mag, 3); assert.equal(mag.shards, 1);

  const one = bare(), two = bare(); two.power.double = 99;
  tick(one, 5); tick(two, 5);
  assert.ok(Math.abs(two.score / one.score - 2) < 0.02);
});

test('AC4 Sunburst: needs a full charge, then smashes, floats and steers itself', () => {
  const run = bare();
  assert.equal(run.fireBurst(), false);
  run.charge = 1; run.seg.obstacles = [obstacle('pillar', 80, 7)]; run.seg.voids = [{ s0: 90, s1: 110, lanes: 7 }];
  run.input('burst'); const ev = tick(run, 3).map((e) => e.type);
  assert.ok(ev.includes('burst') && ev.includes('smash')); assert.equal(run.phase, 'running'); assert.ok(run.s > 110);
  const t = new Run({ seed: 3, mode: 'fun' });
  Object.assign(t.seg, { obstacles: [], voids: [] }); t.s = t.seg.length - 20; t.charge = 1; t.input('burst'); tick(t, 1.5);
  assert.equal(t.stats.turns, 1);
});

test('revive works once and starts safe', () => {
  const run = bare(); run.seg.obstacles = [obstacle('pillar', 60, 7), obstacle('pillar', 75, 7)];
  tick(run, 2); assert.equal(run.phase, 'dead');
  assert.equal(run.revive(), true); tick(run, 2); assert.equal(run.phase, 'running');
  run.phase = 'dead'; assert.equal(run.revive(), false);
});

test('a very long frame cannot skip the runner through the world', () => {
  const run = bare(); const s = run.s; run.advance(600);
  assert.ok(run.s - s < 3);
});

test('input spam and input after the end do nothing harmful', () => {
  const run = new Run({ seed: 9, mode: 'gritty' });
  const acts = ['left', 'right', 'up', 'down', 'burst', 'nonsense'];
  for (let i = 0; i < 4000; i++) { run.input(acts[(i * 7) % 6]); run.input(acts[(i * 5) % 6]); run.advance(DT); }
  for (const k of ['s', 'x', 'y', 'score', 'speed']) assert.ok(Number.isFinite(run[k]), k);
  assert.ok(Math.abs(run.x) <= HALF_J);
});

test('coaching holds until the move is made, then the segment can be finished', () => {
  const run = new Run({ seed: 2, mode: 'fun', coach: true });
  const moves = { side: 'right', up: 'up', down: 'down', left: 'left' };
  const seen = [];
  for (let i = 0; i < 6000 && run.coachIndex >= 0 && run.phase === 'running'; i++) {
    const c = run.coaching();
    if (c?.hold) { if (seen.at(-1) !== c.act) seen.push(c.act); run.input(moves[c.act]); }
    run.advance(DT); run.drain();
  }
  assert.deepEqual(seen, ['side', 'up', 'down', 'left']); assert.equal(run.phase, 'running');
});

test('a Sunburst that runs out over a gap still reaches the far side', () => {
  let ranOut = 0;
  for (let at = 0; at < 60; at++) {
    const run = bare(), s0 = 52 + at * 0.5; run.seg.voids = [{ s0, s1: s0 + 10.4, lanes: 7 }]; run.burst = 0.4;
    while (run.s < s0 + 0.1 && run.phase === 'running') run.advance(DT);
    if (run.burst <= 0 && run.invincible <= 0) continue; // it had already ended before the edge: a fair fall
    for (let t = 0; t < 3; t += DT) { run.advance(DT); if (run.carried && run.invincible <= 0) ranOut++; }
    assert.equal(run.phase, 'running', `gap at ${s0} m`);
  }
  assert.ok(ranOut > 20, 'the safety did run out over the gap in some cases');
});

test('stepping sideways into the pendulum is a stumble, like any other side hit', () => {
  let trips = 0;
  for (let i = 0; i < 24; i++) { // from the moment the blade is beside the runner; any earlier is a head-on hit
    const run = bare('fun'); run.seg.obstacles = [obstacle('swing', 80, 3, { side: -1, depth: 0.6 })];
    while (run.s < 79.2 + i * 0.07) run.advance(DT);
    run.input('left'); tick(run, 1); assert.equal(run.phase, 'running', `step ${i}: ${run.cause}`); trips += run.stats.stumbles;
  }
  assert.ok(trips > 5);
});

test('an early swipe from the outside lane is kept for the turn', () => {
  const run = new Run({ seed: 5, mode: 'fun' }); Object.assign(run.seg, { obstacles: [], voids: [], end: 'left' }); run.track.ensure(run.seg, 1);
  run.lane = -1; run.x = -LANE; run.s = run.seg.length - run.turnWindow * 1.5; run.input('left'); tick(run, 2.5); assert.equal(run.stats.turns, 1);
});
