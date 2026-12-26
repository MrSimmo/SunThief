import {
  BEAM_CLEAR, BUFFER, BURST, COYOTE, GRAVITY, HALF_J, JUMP_V, LANE, LANE_TIME, MODES, POWERS, SLIDE_TIME, speedAt,
} from './config.js';
import { FWD, RIGHT, Track, laneBit, obstacleAhead, obstacleX } from './track.js';

const STEP = 1 / 120;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** One run. Pure rules: feed it input() and advance(), read state, drain events. */
export class Run {
  constructor({ seed, mode, levels = {}, multiplier = 1, coach = false }) {
    this.mode = mode;
    this.rules = MODES[mode];
    this.levels = { magnet: 0, ward: 0, double: 0, burst: 0, ...levels };
    this.multiplier = multiplier;
    this.track = new Track({ seed, mode, coach });
    this.seg = this.track.root;
    this.trail = [];                 // recently left segments, newest last, for the renderer
    this.phase = 'running';
    this.time = 0; this.dist = 0; this.bonus = 0; this.score = 0; this.shards = 0;
    this.s = 0; this.x = 0; this.y = 0; this.vy = 0; this.lane = 0;
    this.laneFrom = 0; this.laneT = 1; this.lastLane = 0; this.sinceLane = 9;
    this.grounded = true; this.offFloor = 0; this.falling = false; this.carried = false;
    this.slide = 0; this.slideOnLand = false;
    this.speed = this.rules.v0; this.pace = 1;
    this.stumble = 0; this.chase = 1; this.invincible = 0;
    this.burst = 0; this.charge = 0;
    this.power = { magnet: 0, ward: 0, double: 0 };
    this.pendingTurn = null;
    this.buffer = { up: 0, down: 0 };
    this.revived = false; this.cause = null;
    this.events = [];
    this.stats = { jumps: 0, slides: 0, turns: 0, bursts: 0, pickups: 0, smashes: 0, near: 0, stumbles: 0, lanes: 0, bigShards: 0, cleanDist: 0, dryDist: 0 };
    this.acc = 0;
    this.coachIndex = coach ? 0 : -1;
  }

  get need() { return BURST.need - BURST.needPer * this.levels.burst; }
  get heading() { return this.seg.heading; }
  get toEnd() { return this.seg.length - this.s; }
  get turnWindow() { return Math.max(12, this.speed * 0.8 + 2); } // stays inside the clear stretch that track.js leaves before a junction
  canTurn(dir, stretch = 1) { return (this.seg.end === dir || this.seg.end === 'both') && this.toEnd < this.turnWindow * stretch; }
  emit(type, data) { this.events.push(data ? { type, ...data } : { type }); }
  drain() { const e = this.events; this.events = []; return e; }

  /** World position of the runner on the ground plane. */
  world(out = {}) {
    const f = FWD[this.seg.heading], r = RIGHT[this.seg.heading];
    out.x = this.seg.ox + f[0] * this.s + r[0] * this.x;
    out.z = this.seg.oz + f[1] * this.s + r[1] * this.x;
    out.y = this.y;
    return out;
  }

  input(action) {
    if (this.phase !== 'running' || this.falling) return;
    if (action === 'left' || action === 'right') {
      if (this.canTurn(action)) { this.pendingTurn = action; return; }
      const to = this.lane + (action === 'left' ? -1 : 1);
      // In the outside lane an early swipe can only mean the turn ahead, so keep it.
      if (to < -1 || to > 1) { if (this.canTurn(action, 1.8)) this.pendingTurn = action; else this.emit('edge'); return; }
      this.#toLane(to);
      this.stats.lanes++;
      this.emit('lane', { dir: action });
    } else if (action === 'up') this.buffer.up = BUFFER;
    else if (action === 'down') this.buffer.down = BUFFER;
    else if (action === 'burst') this.fireBurst();
  }

  fireBurst() {
    if (this.charge < 1 || this.burst > 0) return false;
    this.charge = 0;
    this.burst = BURST.time + BURST.timePer * this.levels.burst;
    this.stats.bursts++;
    this.emit('burst');
    return true;
  }

  #toLane(to) {
    this.lastLane = this.lane; this.sinceLane = 0;
    this.lane = to; this.laneFrom = this.x; this.laneT = 0;
  }

  advance(dt) {
    // A sleeping tab can report minutes. Never simulate more than a tenth of a second at once.
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) { this.acc -= STEP; this.#step(STEP); }
  }

  #step(dt) {
    if (this.phase !== 'running') return;
    this.time += dt;
    const bursting = this.burst > 0;

    // Speed eases back after a stumble and surges in a Sunburst.
    this.pace += (1 - this.pace) * Math.min(1, dt * 1.6);
    const target = speedAt(this.mode, this.dist) * this.pace * (bursting ? BURST.boost : 1);
    this.speed += (target - this.speed) * Math.min(1, dt * (bursting ? 7 : 4));

    // Timers.
    for (const k in this.power) this.power[k] = Math.max(0, this.power[k] - dt);
    if (this.burst > 0) {
      this.burst = Math.max(0, this.burst - dt);
      if (this.burst === 0) { this.invincible = Math.max(this.invincible, 1); this.emit('burstEnd'); }
    }
    this.invincible = Math.max(0, this.invincible - dt);
    this.stumble = Math.max(0, this.stumble - dt);
    const chaseGoal = this.stumble > 0 ? 0.55 + 0.45 * (this.stumble / this.rules.chaseTime) : 0;
    this.chase += (chaseGoal - this.chase) * Math.min(1, dt * (chaseGoal > this.chase ? 6 : 0.55));
    this.buffer.up = Math.max(0, this.buffer.up - dt);
    this.buffer.down = Math.max(0, this.buffer.down - dt);
    this.sinceLane += dt;

    const before = this.s;
    if (!this.falling) {
      const step = this.speed * dt;
      this.s += step; this.dist += step;
      this.stats.cleanDist += step; this.stats.dryDist += step;
      this.bonus += step * (this.multiplier * (this.power.double > 0 ? 2 : 1) - 1);
    } else this.s += this.speed * 0.45 * dt;

    if (this.laneT < 1) {
      this.laneT = Math.min(1, this.laneT + dt / LANE_TIME);
      const u = this.laneT * this.laneT * (3 - 2 * this.laneT);
      this.x = this.laneFrom + (this.lane * LANE - this.laneFrom) * u;
    }

    if (!this.falling) this.#turns(bursting);
    this.#vertical(dt, bursting);
    if (this.phase === 'running' && !this.falling) this.#obstacles(before);
    if (this.phase === 'running') this.#collect(dt);
    if (this.coachIndex >= 0) this.#coach();
    this.score = Math.floor(this.dist + this.bonus);
  }

  #turns(bursting) {
    const d = this.toEnd;
    if (bursting && !this.pendingTurn && d < 3) this.pendingTurn = this.seg.end === 'both' ? (this.lane < 0 ? 'left' : 'right') : this.seg.end;
    if (this.pendingTurn) {
      const dir = this.pendingTurn, side = dir === 'left' ? -1 : 1;
      if (d <= side * this.lane * LANE) this.#turn(dir, side, d);
      return;
    }
    if (d < -(HALF_J - 0.7)) {
      if (this.invincible > 0) { const dir = this.seg.end === 'both' ? 'right' : this.seg.end; this.#turn(dir, dir === 'left' ? -1 : 1, 0); }
      else if (this.seg.biomeName === 'causeway') { this.falling = true; this.grounded = false; this.vy = 1; this.emit('fall'); }
      else this.#die('wall');
    }
  }

  #turn(dir, side, d) {
    const next = this.seg.next[dir];
    const along = side * this.x, across = side * d;
    this.trail.push(this.seg);
    if (this.trail.length > 2) this.trail.shift();
    this.seg = next;
    this.s = along;
    this.x = clamp(across, -HALF_J + 0.6, HALF_J - 0.6);
    this.#toLane(clamp(Math.round(this.x / LANE), -1, 1));
    this.sinceLane = 9;
    this.pendingTurn = null;
    this.track.ensure(next, 2);
    this.stats.turns++;
    this.emit('turn', { dir });
  }

  #floorAt(s, x) {
    if (s < HALF_J || s > this.seg.length - HALF_J) return true;
    const bit = laneBit(clamp(Math.round(x / LANE), -1, 1));
    for (const v of this.seg.voids) if (s > v.s0 && s < v.s1 && v.lanes & bit) return false;
    return true;
  }

  #vertical(dt, bursting) {
    // Whatever floats the runner over a gap carries them to the far side, even if it runs out half way.
    const real = this.#floorAt(this.s, this.x), aloft = bursting || this.invincible > 0;
    this.carried = !real && this.y <= 0 && (aloft || this.carried);
    const floor = real || aloft || this.carried;
    if (this.falling) {
      this.vy -= GRAVITY * dt; this.y += this.vy * dt;
      if (this.y < -7) this.#die('fall');
      return;
    }
    if (this.grounded) {
      this.offFloor = floor ? 0 : this.offFloor + dt;
      if (this.buffer.up > 0) {
        this.buffer.up = 0; this.grounded = false; this.vy = JUMP_V; this.slide = 0; this.slideOnLand = false;
        this.stats.jumps++; this.emit('jump');
      } else if (this.offFloor > COYOTE) { this.grounded = false; this.falling = true; this.vy = 0; this.emit('fall'); return; }
      else if (this.buffer.down > 0 && this.slide < 0.2) {
        this.buffer.down = 0; this.slide = SLIDE_TIME; this.stats.slides++; this.emit('slide');
      }
      if (this.slide > 0) { this.slide = Math.max(0, this.slide - dt); if (this.slide === 0) this.emit('slideEnd'); }
    }
    if (!this.grounded) {
      if (this.buffer.down > 0) { this.buffer.down = 0; this.vy = Math.min(this.vy, -20); this.slideOnLand = true; }
      this.vy -= GRAVITY * dt; this.y += this.vy * dt;
      if (this.y <= 0) {
        if (floor) {
          const hard = this.vy < -15;
          this.y = 0; this.vy = 0; this.grounded = true; this.offFloor = 0;
          this.emit('land', { hard });
          if (this.slideOnLand) { this.slideOnLand = false; this.slide = SLIDE_TIME; this.stats.slides++; this.emit('slide'); }
        } else if (this.y < -0.45) { this.falling = true; this.emit('fall'); }
      }
    }
  }

  #obstacles(before) {
    for (const o of this.seg.obstacles) {
      if (o.done) continue;
      const ahead = o.s - this.s;
      if (ahead > 24) break;
      const os = o.s + obstacleAhead(o, ahead);
      const half = o.depth + 0.28;
      if (os - this.s > half) continue;
      if (this.s - os > half) {
        o.done = true;
        if (o.kind === 'pillar' && o.lanes & laneBit(this.lastLane) && this.sinceLane < 0.3) { this.stats.near++; this.bonus += 25 * this.multiplier; this.emit('near'); }
        continue;
      }
      if (!this.#touches(o, ahead)) continue;
      this.#hit(o, os - before > half);
      if (this.phase !== 'running') return;
    }
  }

  #touches(o, ahead) {
    let wide = false;
    if (o.kind === 'swing') wide = Math.abs(this.x - obstacleX(o, ahead)) < 0.95;
    else for (let l = -1; l <= 1; l++) if (o.lanes & laneBit(l) && Math.abs(this.x - l * LANE) < LANE * 0.46 + 0.16) wide = true;
    if (!wide) return false;
    if (o.kind === 'hurdle') return this.y < o.h - 0.3;
    if (o.kind === 'beam') return !(this.slide > 0 && this.y < BEAM_CLEAR - 0.7);
    return true;
  }

  #hit(o, frontal) {
    if (this.burst > 0 || this.invincible > 0) { this.#smash(o); this.bonus += 40 * this.multiplier; return; }
    if (this.power.ward > 0) { this.power.ward = 0; this.invincible = 0.9; this.#smash(o); this.emit('wardBreak'); return; }
    const bit = laneBit(this.lane), from = clamp(Math.round(this.laneFrom / LANE), -1, 1);
    // A pendulum hangs over its own side only, whatever lanes the track marks as unsafe.
    const fromBlocked = o.kind === 'swing' ? from === o.side : o.lanes & laneBit(from);
    if (!frontal && this.laneT < 1 && !fromBlocked) {
      // Stepped sideways into it: bounce back to the lane we came from.
      this.#toLane(from);
      if (o.kind === 'swing') o.done = true; else o.lanes &= ~bit; // this obstacle cannot catch the runner twice
      this.#trip('clip');
    } else if (o.kind === 'hurdle' && (this.rules.tripAlways || this.y > o.h - 0.6)) { o.done = true; this.#trip('trip'); }
    else this.#die('hit', o);
  }

  #smash(o) { o.done = o.smashed = true; this.stats.smashes++; this.emit('smash', { obstacle: o, seg: this.seg }); }

  #trip(how) {
    if (this.stumble > 0) { this.#die('caught'); return; }
    this.stumble = this.rules.chaseTime; this.pace = 0.72; this.stats.stumbles++; this.stats.cleanDist = 0;
    this.emit('stumble', { how });
  }

  #die(cause, obstacle = null) {
    this.phase = 'dead'; this.cause = cause;
    this.emit('die', { cause, kind: obstacle?.kind });
  }

  #collect(dt) {
    const reach = this.power.magnet > 0 || this.burst > 0 ? 9 : 0;
    for (const c of this.seg.shards) {
      if (c.taken) continue;
      const ds = c.s - this.s;
      if (ds > 12) break;
      if (reach && ds < reach && ds > -3) c.pull = Math.min(1, (c.pull ?? 0) + dt * 4.5);
      const near = Math.abs(ds) < 0.95 && Math.abs(this.x - c.lane * LANE) < 1.05 && Math.abs(c.y - (this.y + 0.9)) < 1.15;
      if (!near && !(c.pull >= 1)) continue;
      c.taken = true;
      const n = c.big ? 10 : 1;
      this.shards += n; this.stats.dryDist = 0;
      if (c.big) this.stats.bigShards++;
      this.bonus += 5 * n * this.multiplier * (this.power.double > 0 ? 2 : 1);
      if (this.burst === 0) {
        const was = this.charge;
        this.charge = Math.min(1, this.charge + n / this.need);
        if (was < 1 && this.charge >= 1) this.emit('charged');
      }
      this.emit('shard', { big: c.big, shard: c });
    }
    for (const p of this.seg.pickups) {
      if (p.taken || Math.abs(p.s - this.s) > 1.1 || Math.abs(this.x - p.lane * LANE) > 1.1 || this.y > 2) continue;
      p.taken = true; this.stats.pickups++;
      const cfg = POWERS[p.type];
      this.power[p.type] = cfg.base + cfg.per * this.levels[p.type];
      this.emit('pickup', { power: p.type, time: this.power[p.type] });
    }
  }

  #coach() {
    const step = this.seg.coach?.[this.coachIndex];
    if (!step) { this.coachIndex = -1; this.emit('coachDone'); return; }
    if (this.s > step.s + (step.act === 'left' ? 99 : 1)) this.coachIndex++;
  }

  /** The coaching step that should be on screen now, with `hold` when time should slow for the player. */
  coaching() {
    const step = this.coachIndex >= 0 ? this.seg.coach?.[this.coachIndex] : null;
    if (!step || this.phase !== 'running') return null;
    const d = step.s - this.s;
    if (d > this.speed * 1.7) return null;
    const done = step.act === 'side' ? this.lane !== 0
      : step.act === 'up' ? !this.grounded || this.buffer.up > 0
      : step.act === 'down' ? this.slide > 0 || this.buffer.down > 0
      : this.pendingTurn !== null;
    const point = { side: 5, up: 3.2, down: 2.6, left: 4 }[step.act];
    return { act: step.act, done, hold: !done && d < point };
  }

  /** Stand the runner back up after a loss, clear of danger for a moment. */
  revive() {
    if (this.phase !== 'dead' || this.revived) return false;
    this.revived = true; this.phase = 'running'; this.cause = null;
    this.falling = false; this.grounded = true; this.y = 0; this.vy = 0; this.offFloor = 0; this.slide = 0;
    this.stumble = 0; this.chase = 0.2; this.pace = 0.6; this.invincible = 3; this.pendingTurn = null;
    this.s = Math.min(this.s, this.seg.length);
    this.#toLane(clamp(Math.round(this.x / LANE), -1, 1));
    this.emit('revive');
    return true;
  }
}
