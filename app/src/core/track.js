import { GAP_RIM, HALF_J, HURDLE_H, LANE, TILE, hardnessAt, speedAt } from './config.js';
import { hashSeed, makeRng } from './rng.js';

// A track is a tree of straight segments joined by 90° turns.
// `s` runs along a segment from the centre of its first junction; `x` is right of centre.
// Lane sets are bit masks: 1 = left, 2 = middle, 4 = right.
export const L = 1, M = 2, R = 4, ALL = 7;
export const laneBit = (lane) => 1 << (lane + 1);

// Headings: 0 north (-z), 1 east (+x), 3 west (-x). Never south, so a track cannot cross itself.
export const FWD = { 0: [0, -1], 1: [1, 0], 3: [-1, 0] };
export const RIGHT = { 0: [1, 0], 1: [0, 1], 3: [0, -1] };
const TURN = { left: { 0: 3, 1: 0 }, right: { 0: 1, 3: 0 } };

export const BIOMES = ['causeway', 'jungle', 'sanctum'];

const flip = (m) => ((m & 1) << 2) | (m & 2) | ((m & 4) >> 2);

export class Track {
  constructor({ seed, mode, coach = false }) {
    this.seed = seed >>> 0;
    this.mode = mode;
    this.nextId = 1;
    this.root = this.#make({ heading: 0, ox: 0, oz: 0, dist0: 0, index: 0, side: 0, biome: 0, biomeLeft: coach ? 3 : 2, coach });
    this.ensure(this.root, 2);
  }

  /** Build the segments that can follow `seg`, `depth` turns ahead. */
  ensure(seg, depth) {
    if (depth <= 0) return;
    for (const dir of ['left', 'right']) {
      if (seg.end !== dir && seg.end !== 'both') continue;
      seg.next[dir] ??= this.#follow(seg, dir);
      this.ensure(seg.next[dir], depth - 1);
    }
  }

  #follow(seg, dir) {
    const f = FWD[seg.heading];
    let { biome, biomeLeft } = seg;
    biomeLeft -= 1;
    if (biomeLeft <= 0) {
      const r = makeRng(hashSeed(this.seed, seg.index, 77));
      biome = (biome + 1 + (r.chance(0.35) ? 1 : 0)) % BIOMES.length;
      biomeLeft = r.int(2, 4);
    }
    return this.#make({
      heading: TURN[dir][seg.heading],
      ox: seg.ox + f[0] * seg.length, oz: seg.oz + f[1] * seg.length,
      dist0: seg.dist0 + seg.length, index: seg.index + 1, side: dir === 'left' ? 1 : 2, biome, biomeLeft, coach: false,
    });
  }

  #make({ heading, ox, oz, dist0, index, side, biome, biomeLeft, coach }) {
    const r = makeRng(hashSeed(this.seed, index, side));
    const v = speedAt(this.mode, dist0);
    const hard = hardnessAt(this.mode, dist0);
    const n = coach ? 27 : Math.max(11, Math.min(34, Math.round((v * r.range(5.4, 8.2)) / TILE)));
    const seg = {
      id: this.nextId++, index, heading, ox, oz, dist0, n, length: n * TILE + 2 * HALF_J,
      end: heading === 1 ? 'left' : heading === 3 ? 'right' : coach ? 'left' : r.weighted([['left', 3], ['right', 3], ['both', 3]]),
      biome, biomeLeft, biomeName: BIOMES[biome], seed: hashSeed(this.seed, index, side + 10),
      tiles: Array.from({ length: n }, () => ({ kind: 'solid', mask: ALL })),
      voids: [], obstacles: [], shards: [], pickups: [], next: {}, coach: null,
    };
    if (coach) this.#coachRows(seg);
    else this.#rows(seg, r, v, hard);
    return seg;
  }

  #add(seg, kind, s, lanes, extra = {}) {
    const depth = { hurdle: 0.55, beam: 0.5, pillar: 0.8, swing: 0.6, roller: 1.0 }[kind];
    seg.obstacles.push({ kind, s, lanes, depth, h: HURDLE_H, done: false, smashed: false, side: 0, v: 0, ...extra });
  }

  #line(seg, s0, s1, lane, arc = 0, step = 1.7) {
    const n = Math.max(1, Math.round((s1 - s0) / step));
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      seg.shards.push({ s: s0 + (s1 - s0) * u, lane, y: 0.9 + arc * 4 * u * (1 - u), taken: false, big: false });
    }
  }

  #coachRows(seg) {
    const at = (tile) => HALF_J + tile * TILE;
    this.#line(seg, at(2), at(4), 0);
    this.#add(seg, 'pillar', at(7), M, { v: 0 });
    this.#line(seg, at(8), at(10), 1);
    this.#add(seg, 'hurdle', at(12.5), ALL, { v: 0 });
    this.#line(seg, at(12.5) - 4, at(12.5) + 4, 0, 1.3);
    this.#add(seg, 'beam', at(18), ALL, { v: 0 });
    this.#line(seg, at(19.5), at(22), 0);
    seg.coach = [
      { act: 'side', s: at(7) }, { act: 'up', s: at(12.5) }, { act: 'down', s: at(18) }, { act: 'left', s: seg.length },
    ];
  }

  #rows(seg, r, v, hard) {
    const first = seg.index === 0;
    let s = HALF_J + Math.max(8, v * (first ? 2.2 : 1.05));
    const stop = seg.length - HALF_J - Math.max(9, v * 0.85);
    let guide = r.int(-1, 1);          // lane the shard trail suggests
    let trail = r.int(0, 1);
    let last = null;

    // Pickups appear about every 260 m, never in the first stretch.
    const wantsPickup = seg.dist0 > 120 && r.chance(Math.min(0.9, seg.length / 260));
    const pickupAt = wantsPickup ? r.range(s, stop) : Infinity;
    let pickupDone = false;

    while (s < stop) {
      const pattern = this.#choose(r, v, hard, seg, s, stop, last);
      let clear = 0;                   // extra room this pattern needs after its anchor
      let arc = 0;
      const mirror = r.chance(0.5);
      const mask = (m) => (mirror ? flip(m) : m);
      const variant = r.int(0, 2);
      let open = ALL;                  // lanes that need no vertical move

      if (pattern === 'hurdle') { this.#add(seg, 'hurdle', s, ALL, { v: variant }); arc = 1.3; }
      else if (pattern === 'hurdle2') { const m = mask(L | M); this.#add(seg, 'hurdle', s, m, { v: variant }); open = ALL & ~m; }
      else if (pattern === 'beam') { this.#add(seg, 'beam', s, ALL, { v: variant }); }
      else if (pattern === 'pillar1') { const m = r.pick([L, M, R]); this.#add(seg, 'pillar', s, m, { v: variant }); open = ALL & ~m; }
      else if (pattern === 'pillar2') { const m = r.pick([L | M, M | R, L | R]); this.#add(seg, 'pillar', s, m, { v: variant }); open = ALL & ~m; }
      else if (pattern === 'mixed') {
        const p = r.pick([L | M, M | R, L | R]);
        this.#add(seg, 'pillar', s, p, { v: variant });
        const low = r.chance(0.5);
        this.#add(seg, low ? 'hurdle' : 'beam', s, ALL & ~p, { v: variant, narrow: true });
        open = 0; guide = p === (L | M) ? 1 : p === (M | R) ? -1 : 0; arc = low ? 1.3 : 0;
      } else if (pattern === 'swing') {
        const sd = mirror ? 1 : -1;
        this.#add(seg, 'swing', s, sd < 0 ? L | M : M | R, { side: sd, v: variant });
        open = sd < 0 ? R : L;
      } else if (pattern === 'roller') {
        const m = r.pick([L, M, R]);
        this.#add(seg, 'roller', s, m, { v: variant }); open = ALL & ~m;
        clear = 13;                    // the boulder rolls in from here, so the next row waits behind it
      } else if (pattern === 'gap' || pattern === 'gap2') {
        const len = pattern === 'gap2' ? 2 : 1;
        const t = Math.ceil((s - HALF_J) / TILE);
        if (t + len >= seg.n) break;
        const a = HALF_J + t * TILE;
        seg.tiles[t] = { kind: len === 2 ? 'gapA' : 'gap', mask: 0 };
        if (len === 2) seg.tiles[t + 1] = { kind: 'gapB', mask: 0 };
        seg.voids.push({ s0: a + GAP_RIM, s1: a + len * TILE - GAP_RIM, lanes: ALL });
        s = a + (len * TILE) / 2; clear = (len * TILE) / 2; arc = 1.5;
      } else if (pattern === 'ledge') {
        const len = r.int(2, 3);
        const t = Math.ceil((s - HALF_J) / TILE);
        if (t + len >= seg.n) break;
        const keep = hard > 0.35 && r.chance(0.6) ? r.pick([L, M, R]) : r.pick([L | M, M | R]);
        for (let i = 0; i < len; i++) seg.tiles[t + i] = { kind: 'ledge', mask: keep };
        const a = HALF_J + t * TILE;
        seg.voids.push({ s0: a, s1: a + len * TILE, lanes: ALL & ~keep });
        open = keep; s = a; clear = len * TILE;
      }

      if (open && !(open & laneBit(guide))) {
        const options = [-1, 0, 1].filter((l) => open & laneBit(l));
        guide = options.reduce((a, b) => (Math.abs(b - guide) < Math.abs(a - guide) ? b : a));
      }

      // The shard trail runs through the lane that is safe at this row.
      if (trail-- <= 0) {
        const half = arc ? v * 0.3 : v * 0.34;
        if (pattern === 'beam') this.#line(seg, s + 2.5, s + 2.5 + v * 0.45, guide);
        else if (pattern === 'ledge') this.#line(seg, s + 1, s + clear - 1, guide);
        else this.#line(seg, s - half, s + half, guide, arc, Math.max(1.5, v * 0.085));
        trail = r.int(0, 2);
        if (r.chance(0.12)) seg.shards[seg.shards.length - 1].big = true;
      }

      const beat = (1.2 - 0.5 * hard) * r.range(0.92, 1.35) + (pattern === 'mixed' || pattern === 'gap2' ? 0.15 : 0);
      const next = s + clear + v * beat;
      if (!pickupDone && next > pickupAt && next < stop) {
        seg.pickups.push({ s: s + clear + (v * beat) / 2, lane: guide, y: 1.1, type: r.weighted([['magnet', 3], ['ward', 3], ['double', 3]]), taken: false });
        pickupDone = true;
      }
      last = pattern;
      s = next;
    }
  }

  #choose(r, v, hard, seg, s, stop, last) {
    const b = seg.biomeName;
    const room = stop - s;
    const w = [
      ['hurdle', 3], ['hurdle2', 2.2 - hard], ['beam', 3], ['pillar1', 2.6 - hard * 1.6], ['pillar2', 1 + hard * 2.4],
    ];
    if (hard > 0.06) w.push(['gap', b === 'causeway' ? 3.4 : b === 'jungle' ? 2 : 1.2]);
    if (hard > 0.1 && room > 30) w.push(['ledge', b === 'causeway' ? 2.6 : 1.3]);
    if (hard > 0.12) w.push(['mixed', 0.6 + hard * 2.2]);
    if (hard > 0.16) w.push(['swing', b === 'causeway' ? 1 : 1.8]);
    if (hard > 0.22) w.push(['roller', 1.6]);
    // A double gap needs about 13.7 m of flight, so it waits until the runner is fast enough.
    if (v >= 19.5 && room > 30) w.push(['gap2', 1.1]);
    for (const p of w) if (p[0] === last) p[1] *= 0.3;
    return r.weighted(w);
  }
}

/** Centre of a moving or still obstacle, seen from a runner `ahead` metres before it. */
export function obstacleX(o, ahead) {
  if (o.kind !== 'swing') return 0;
  // Keyed to distance, not time, so the blade is always at the same side when the runner arrives.
  return o.side * LANE * 0.95 * Math.cos(Math.max(-6, ahead) * 0.17);
}
// The boulder rests 15 m past its meeting point and starts to roll when the runner is 20 m short of it.
export const obstacleAhead = (o, ahead) => (o.kind === 'roller' ? Math.min(20, Math.max(-14, ahead)) * 0.75 : 0);
