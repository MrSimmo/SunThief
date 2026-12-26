import { GRAVITY, JUMP_V } from './config.js';
import { laneBit, obstacleAhead } from './track.js';

// Plays with the same inputs a person has. Used to prove tracks are fair and to soak-test the game.
const JUMP_AT = 0.26;   // seconds before a low obstacle to press jump
const SLIDE_AT = 0.2;

export class Bot {
  constructor(run) { this.run = run; this.cool = 0; }

  #threats(horizon) {
    const { seg, s } = this.run, list = [];
    for (const o of seg.obstacles) {
      if (o.done) continue;
      const at = o.s + (o.kind === 'roller' ? 0 : obstacleAhead(o, o.s - s));
      if (at - s > horizon) break;
      if (at + o.depth + 0.4 < s) continue;
      list.push({ a: at - o.depth, b: at + o.depth, lanes: o.lanes, kind: o.kind });
    }
    for (const v of seg.voids) if (v.s0 - s < horizon && v.s1 > s) list.push({ a: v.s0, b: v.s1, lanes: v.lanes, kind: v.lanes === 7 ? 'gap' : 'void' });
    return list.sort((p, q) => p.a - q.a);
  }

  /** Cheapest lane plan over the next rows: full blocks are impossible, jumps and slides cost a little. */
  #plan(threats) {
    const { run } = this;
    let states = [-1, 0, 1].map((l) => ({ lane: l, first: l, cost: Math.abs(l - run.lane) * 1.1 }));
    const wall = (t, l) => t.lanes & laneBit(l) && (t.kind === 'pillar' || t.kind === 'swing' || t.kind === 'roller' || t.kind === 'void');
    if (threats.length) {
      // Do not cross through something that will still be beside us by the time we reach that lane.
      for (const st of states) {
        const dir = Math.sign(st.lane - run.lane);
        for (let k = dir ? 1 : 0; k <= Math.abs(st.lane - run.lane); k++) {
          const l = run.lane + dir * k, reach = run.s + run.speed * (k * 0.3 + 0.2);
          for (const t of threats) if (t.a < reach && wall(t, l)) st.cost += 1000;
        }
      }
    }
    threats.slice(0, 5).forEach((t, i) => {
      const cost = (l) => (!(t.lanes & laneBit(l)) ? 0 : wall(t, l) ? 1000 : t.kind === 'gap' ? 0 : 1.4);
      states = [-1, 0, 1].map((l) => {
        let best = null;
        for (const p of states) {
          const c = p.cost + (i === 0 ? (p.lane === l ? 0 : 1e6) : Math.abs(p.lane - l) * 1.1) + cost(l);
          if (!best || c < best.cost) best = { lane: l, first: p.first, cost: c };
        }
        return best;
      });
    });
    return states.reduce((a, b) => (b.cost < a.cost ? b : a)).first;
  }

  update(dt) {
    const { run } = this;
    if (run.phase !== 'running' || run.falling) return;
    this.cool -= dt;
    if (run.toEnd < run.turnWindow * 0.8 && !run.pendingTurn) {
      run.input(run.seg.end === 'both' ? (run.seg.seed & 1 ? 'left' : 'right') : run.seg.end);
      return;
    }
    const threats = this.#threats(Math.max(26, run.speed * 2.4));
    if (this.cool <= 0 && run.laneT >= 1 && !(run.toEnd < run.turnWindow)) {
      const want = this.#plan(threats);
      if (want !== run.lane) { run.input(want < run.lane ? 'left' : 'right'); this.cool = 0.12; }
    }
    if (run.charge >= 1 && run.toEnd > 40) run.input('burst');
    if (run.burst > 0 || !run.grounded) return;
    const bit = laneBit(run.lane);
    for (const t of threats) {
      if (!(t.lanes & bit)) continue;
      const d = t.a - run.s;
      if (t.kind === 'hurdle' && d > -0.2 && d < run.speed * JUMP_AT) { run.input('up'); return; }
      if (t.kind === 'gap') {
        // Leave as late as is safe, so the landing clears the far edge.
        const flight = (2 * JUMP_V) / GRAVITY * run.speed;
        const lead = Math.min(run.speed * 0.1, Math.max(0.15, (flight - (t.b - t.a)) * 0.35));
        if (d < lead) { run.input('up'); return; }
      }
      if (t.kind === 'beam' && d < run.speed * SLIDE_AT && run.slide < 0.15 && t.b + 0.4 > run.s) { run.input('down'); return; }
      break;
    }
  }
}
