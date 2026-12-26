import { CapsuleGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardNodeMaterial, OctahedronGeometry, PlaneGeometry, PointLight, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector3, AdditiveBlending, Euler } from 'three/webgpu';
import { color, float, normalView, oneMinus, positionViewDirection, pow, reflector, saturate, dot, sin } from 'three/tsl';
import { HALF_J, LANE, TILE } from '../core/config.js';
import { FWD, RIGHT, obstacleAhead, obstacleX } from '../core/track.js';
import { makeRng } from '../core/rng.js';
import { Kit } from './kit.js';
import { BEAMS, HURDLES, PILLARS, SIDES, arch, canopy, floorTile, gallows, junction, pendulum, spire, stele, temple, vault } from './prefabs.js';
import { U, dn } from './shared.js';
import { channelMaterial, fallMaterial, figureMaterial, flameMaterial, leafMaterial, seaMaterial, shardMaterial, stoneMaterial } from './materials.js';

const YAW = { 0: 0, 1: -Math.PI / 2, 3: Math.PI / 2 };
const m = new Matrix4(), m2 = new Matrix4(), p = new Vector3(), q = new Quaternion(), e = new Euler(), s1 = new Vector3(1, 1, 1), UP = new Vector3(0, 1, 0), QUARTER = new Matrix4().makeRotationY(-Math.PI / 2);

/** Many copies of one set of meshes. Slots stay packed so `count` is always exact. */
class Pool {
  constructor(scene, parts, cap) {
    this.cap = cap; this.owners = [];
    this.meshes = parts.map(({ geo, mat, cast = true, receive = true, order = 0 }) => {
      const mesh = new InstancedMesh(geo, mat, cap);
      Object.assign(mesh, { count: 0, frustumCulled: false, castShadow: cast, receiveShadow: receive, renderOrder: order });
      mesh.instanceMatrix.setUsage(35048); mesh.visible = false; scene.add(mesh); return mesh;
    });
  }
  add(matrix) {
    const i = this.owners.length;
    if (i >= this.cap) return null;
    const h = { pool: this, i }; this.owners.push(h); this.set(h, matrix); this.#count(); return h;
  }
  set(h, matrix) { for (const x of this.meshes) { matrix.toArray(x.instanceMatrix.array, h.i * 16); x.instanceMatrix.needsUpdate = true; } }
  remove(h) {
    const last = this.owners.pop();
    if (last !== h) { this.owners[h.i] = last; for (const x of this.meshes) { x.instanceMatrix.array.copyWithin(h.i * 16, last.i * 16, last.i * 16 + 16); x.instanceMatrix.needsUpdate = true; } last.i = h.i; }
    this.#count();
  }
  #count() { for (const x of this.meshes) { x.count = this.owners.length; x.visible = x.count > 0; } }
}

export class World {
  constructor({ scene, surfaces, noise, figures, q: quality }) {
    this.scene = scene; this.q = quality; this.live = []; this.torches = new Set(); this.pools = {}; this.movers = []; this.shards = new Map();
    this.mat = {
      stone: stoneMaterial(surfaces, noise, quality), floor: stoneMaterial(surfaces, noise, quality, this.#mirror()), leaves: leafMaterial(quality), flame: flameMaterial(noise), channel: channelMaterial(noise), fall: fallMaterial(noise),
      idol: figureMaterial(noise, { eyes: 0.5 }), boulder: figureMaterial(noise, { molten: 1.3 }), skull: figureMaterial(noise, { bone: true }), shard: shardMaterial(),
    };
    const far = Math.ceil(quality.view / TILE);
    this.pools.idol = new Pool(scene, [{ geo: figures.idol, mat: this.mat.idol }], far * 5);
    this.pools.boulder = new Pool(scene, [{ geo: figures.boulder, mat: this.mat.boulder }], 10);
    this.pools.skull = new Pool(scene, [{ geo: figures.skull, mat: this.mat.skull, cast: false }], far * 14);
    const flame = new PlaneGeometry(0.95, 1.7, 1, 6).translate(0, 0.72, 0), cross = flame.clone().rotateY(Math.PI / 2);
    this.pools.flame = new Pool(scene, [{ geo: flame, mat: this.mat.flame, cast: false, receive: false, order: 5 }, { geo: cross, mat: this.mat.flame, cast: false, receive: false, order: 5 }], far * 8);
    this.pools.liquid = new Pool(scene, [{ geo: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat: this.mat.channel, cast: false }], far * 6);
    this.pools.fall = new Pool(scene, [{ geo: new PlaneGeometry(1, 1, 1, 12), mat: this.mat.fall, cast: false, receive: false, order: 4 }], 16);
    this.pools.shard = new Pool(scene, [{ geo: new OctahedronGeometry(0.26, 0).scale(0.72, 1.25, 0.72), mat: this.mat.shard, receive: false }], 700);
    this.pools.big = new Pool(scene, [{ geo: new OctahedronGeometry(0.52, 1).scale(0.8, 1.15, 0.8), mat: this.mat.shard, receive: false }], 24);
    this.#buildPrefabs(far);
    this.#buildPickups();
    // The sea of cloud follows the runner; its waves are fixed to the world in the shader.
    const sea = new Mesh(new PlaneGeometry(1400, 1400, quality.detail > 1 ? 160 : 80, quality.detail > 1 ? 160 : 80).rotateX(-Math.PI / 2), seaMaterial(noise));
    sea.frustumCulled = false; sea.position.y = -27; scene.add(sea); this.sea = sea;
    this.lamps = Array.from({ length: quality.lights }, () => { const l = new PointLight('#FF8A3A', 0, 17, 1.7); l.userData = { torch: null, k: 0 }; scene.add(l); return l; });
  }

  /** The floor plane as a mirror. Skipped while nothing in view is wet or polished. */
  #mirror() {
    if (!this.q.mirror) return null;
    const r = reflector({ resolutionScale: this.q.mirror, generateMipmaps: true, bounces: false }), base = r.reflector, draw = base.updateBefore.bind(base), gate = (this.gate = { open: false });
    base.updateBefore = (frame) => (gate.open ? draw(frame) : false); // holds `gate` only, so an old world can be freed
    r.target.rotateX(-Math.PI / 2); this.scene.add(r.target); this.mirror = r; return r;
  }

  #prefab(key, cap, build, opts = {}) {
    const k = new Kit(key.split('').reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7), this.q.detail);
    build(k);
    const f = k.finish(), parts = [];
    if (k.hot) { const d = f.stone.attributes.data.array; for (let i = k.hot[0]; i < k.hot[1]; i++) d[i * 4 + 2] = 255; } // full glow marks a sign: see stoneMaterial
    if (f.stone) parts.push({ geo: f.stone, mat: opts.floor ? this.mat.floor : this.mat.stone, cast: opts.cast !== false });
    if (f.leaves) parts.push({ geo: f.leaves, mat: this.mat.leaves, cast: opts.cast !== false && this.q.leafShadow });
    this.pools[key] = Object.assign(new Pool(this.scene, parts, cap), { extras: { ...f, liquid: k.liquid ?? [], fall: k.fall } });
  }

  #buildPrefabs(far) {
    for (const b of ['causeway', 'jungle', 'sanctum']) {
      const variants = { solid: b === 'sanctum' ? 3 : 5 };
      for (let i = 0; i < variants.solid; i++) this.#prefab(`${b}.solid${i}`, far * 2, (k) => floorTile(k, b, 'solid', 7), { floor: true });
      for (const kind of ['gap', 'gapA', 'gapB']) this.#prefab(`${b}.${kind}`, 14, (k) => floorTile(k, b, kind, 0), { floor: true });
      for (const mask of [1, 2, 4, 3, 6]) this.#prefab(`${b}.ledge${mask}`, 14, (k) => floorTile(k, b, 'ledge', mask), { floor: true });
      this.#prefab(`${b}.junction`, 8, (k) => junction(k, b), { floor: true });
      SIDES[b].forEach((side, i) => this.#prefab(`${b}.side${i}`, far * 4, side[1]));
    }
    for (const end of ['left', 'right', 'both']) this.#prefab(`stele.${end}`, 6, (k) => stele(k, end));
    this.#prefab('vault.shut', far * 2, (k) => vault(k, false)); this.#prefab('vault.open', far * 2, (k) => vault(k, true));
    this.#prefab('arch.causeway', 12, (k) => arch(k, 'causeway')); this.#prefab('arch.jungle', 12, (k) => arch(k, 'jungle'));
    this.#prefab('canopy', 16, canopy);
    for (let i = 0; i < 4; i++) this.#prefab(`spire${i}`, 14, (k) => spire(k, i), { cast: false });
    this.#prefab('temple', 1, temple);
    HURDLES.forEach((h, i) => { this.#prefab(`hurdle${i}`, 30, (k) => h(k, 3 * LANE + 0.5)); this.#prefab(`hurdle${i}.1`, 40, (k) => h(k, LANE - 0.1)); });
    BEAMS.forEach((h, i) => { this.#prefab(`beam${i}`, 30, (k) => h(k, 3 * LANE + 0.75)); this.#prefab(`beam${i}.1`, 30, (k) => h(k, LANE - 0.35)); });
    PILLARS.forEach((h, i) => this.#prefab(`pillar${i}`, 60, h));
    this.#prefab('gallows', 14, gallows); this.#prefab('pendulum', 14, pendulum);
  }

  #buildPickups() {
    const shell = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    const rim = pow(oneMinus(saturate(dot(normalView, positionViewDirection))), 2);
    shell.colorNode = color('#000000'); shell.emissiveNode = color('#FFD26A').mul(rim.mul(1.6).add(0.05)).mul(sin(U.time.mul(4)).mul(0.15).add(1)); shell.opacityNode = rim;
    const core = (c) => { const x = new MeshStandardNodeMaterial(); x.colorNode = color(c); x.emissiveNode = color(c).mul(dn(0.45, 1.5)); x.roughnessNode = float(0.25); x.metalnessNode = float(0.3); return x; };
    const orb = new SphereGeometry(0.62, 24, 16);
    const magnet = () => { const g = new Group(), c = core('#FF5A4D'), tip = core('#F4F6FF'); g.add(new Mesh(new TorusGeometry(0.2, 0.075, 10, 20, Math.PI), c)); for (const x of [-0.2, 0.2]) { const a = new Mesh(new CapsuleGeometry(0.075, 0.12, 4, 10), c); a.position.set(x, -0.08, 0); const b = new Mesh(new CapsuleGeometry(0.078, 0.03, 4, 10), tip); b.position.set(x, -0.2, 0); g.add(a, b); } return g; };
    const ward = () => { const sh = new Shape(); sh.moveTo(0, 0.32); sh.quadraticCurveTo(0.16, 0.24, 0.27, 0.22); sh.quadraticCurveTo(0.3, -0.12, 0, -0.34); sh.quadraticCurveTo(-0.3, -0.12, -0.27, 0.22); sh.quadraticCurveTo(-0.16, 0.24, 0, 0.32); const g = new Group(); g.add(new Mesh(new ExtrudeGeometry(sh, { depth: 0.09, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }).translate(0, 0, -0.045), core('#46C8FF'))); return g; };
    const double = () => { const g = new Group(), c = core('#FFC21A'), o = new OctahedronGeometry(0.2, 0).scale(0.72, 1.25, 0.72); for (const x of [-0.17, 0.17]) { const a = new Mesh(o, c); a.position.x = x; g.add(a); } return g; };
    const make = { magnet, ward, double };
    this.pickups = Object.fromEntries(Object.entries(make).map(([k, f]) => [k, Array.from({ length: 3 }, () => { const g = new Group(); const icon = f(); g.add(icon, new Mesh(orb, shell)); g.visible = false; g.userData.item = null; g.traverse((o) => { o.frustumCulled = false; }); this.scene.add(g); return g; })]));
  }

  /** Matrix for a point on a segment. `turn` adds yaw in quarter turns. */
  static place(seg, s, x, y, turn, out, sx = 1) {
    const f = FWD[seg.heading], r = RIGHT[seg.heading];
    return out.compose(p.set(seg.ox + f[0] * s + r[0] * x, y, seg.oz + f[1] * s + r[1] * x), q.setFromAxisAngle(UP, YAW[seg.heading] + turn), s1.set(sx, sx, sx));
  }

  #spawn(list, key, matrix, turn = 0) {
    const pool = this.pools[key], h = pool.add(matrix);
    if (!h) return null;
    list.push(h);
    const x = pool.extras;
    if (x) {
      for (const f of x.figures) {
        m2.multiplyMatrices(matrix, f.matrix);
        if (f.watch && turn === Math.PI) m2.multiply(QUARTER); // left-hand statues turn to face the runner too
        const g = this.pools[f.name].add(m2); if (g) list.push(g);
      }
      for (const f of x.flames) { const g = this.pools.flame.add(m2.multiplyMatrices(matrix, f)); if (g) list.push(g); }
      for (const l of x.liquid) { const g = this.pools.liquid.add(m2.multiplyMatrices(matrix, new Matrix4().makeScale(l.w, 1, l.d).setPosition(l.x, l.y, l.z))); if (g) list.push(g); }
      for (const t of x.torches) { const o = { pos: new Vector3(t.x, t.y, t.z).applyMatrix4(matrix), power: t.power }; this.torches.add(o); list.push({ torch: o }); }
      if (x.fall) { const g = this.pools.fall.add(m2.multiplyMatrices(matrix, new Matrix4().makeScale(x.fall.w, x.fall.h, 1).setPosition(x.fall.x, x.fall.y, x.fall.z))); if (g) list.push(g); }
    }
    return h;
  }
  #free(list) { for (const h of list) if (h.torch) this.torches.delete(h.torch); else h.pool.remove(h); list.length = 0; }

  /** Everything that belongs to one segment, spawned tile by tile as it comes into view. */
  #begin(seg, start) {
    const r = makeRng(seg.seed), b = seg.biomeName, v = { seg, start, cells: [], r };
    const pickSide = (t) => { const k = SIDES[b]; let i; do i = r.weighted(k.map((x, j) => [j, x[0]])); while (i === t && k.length > 1); return i; };
    const from = seg.index === 0 ? -1 : 0; let a = -1, c = -1;
    for (let t = from; t < seg.n; t++) {
      const s = HALF_J + (t + 0.5) * TILE, tile = seg.tiles[t], list = [], jobs = [];
      if (tile) {
        const key = tile.kind === 'solid' ? `${b}.solid${r.int(0, b === 'sanctum' ? 2 : 4)}` : tile.kind === 'ledge' ? `${b}.ledge${tile.mask}` : `${b}.${tile.kind}`;
        const flip = tile.kind === 'solid' && r.chance(0.5) ? Math.PI : 0;
        jobs.push([key, s, 0, 0, flip]);
        a = pickSide(a); c = pickSide(c);
        if (seg.index === 0 && t < 4) { a = t % 2; c = (t + 1) % 2; } // low walls only, so the opening camera move is clear
        const open = tile.kind !== 'solid' && b === 'causeway'; // nothing stands beside a hole in the causeway
        if (!open) { jobs.push([`${b}.side${a}`, s, 0, 0, 0]); jobs.push([`${b}.side${c}`, s, 0, 0, Math.PI]); }
        if (b === 'sanctum') jobs.push([r.chance(0.36) ? 'vault.open' : 'vault.shut', s, 0, 0, 0]);
        else if (t > 2 && t < seg.n - 3 && !open && t % 5 === seg.index % 5) jobs.push([b === 'jungle' && r.chance(0.6) ? 'canopy' : `arch.${b}`, s, 0, 0, 0]);
        if (b === 'causeway' && t % 4 === 1 && s > 42 && s < seg.length - 42) { const sd = r.chance(0.5) ? 1 : -1; jobs.push([`spire${r.int(0, 3)}`, s, sd * r.range(27, 74), r.range(-34, -24), r.range(0, 6)]); }
      }
      v.cells.push({ s, list, jobs, live: false });
    }
    // Junction and its sign
    v.cells.push({ s: seg.length, list: [], live: false, jobs: [[`${b}.junction`, seg.length, 0, 0, 0], [`stele.${seg.end}`, seg.length + HALF_J + 0.5, 0, 0, 0], ...this.#closing(seg, r)] });
    if (seg.index === 0) v.cells.push({ s: 0, list: [], live: false, jobs: [['causeway.junction', 0, 0, 0, 0], ['temple', 0, 0, 0, 0]] });
    for (const o of seg.obstacles) v.cells.push({ s: o.s, list: [], jobs: [], live: false, o });
    v.cells.push(...seg.shards.map((c2) => ({ s: c2.s, list: [], jobs: [], live: false, shard: c2 })));
    v.cells.push(...seg.pickups.map((c2) => ({ s: c2.s, list: [], jobs: [], live: false, item: c2 })));
    return v;
  }
  /** Scenery that fills the outside corner of a turn. */
  #closing(seg, r) {
    const b = seg.biomeName, out = [], L = seg.length;
    const n = SIDES[b].length;
    // beyond the sign: side pieces turned to face back down the path
    const xs = seg.end === 'left' ? [0, 6, 12] : seg.end === 'right' ? [0, -6, -12] : [0];
    if (b !== 'causeway') for (const x of xs) out.push([`${b}.side${r.int(0, n - 1)}`, L + 1.2, x, 0, Math.PI / 2]);
    for (const [end, sd] of [['right', -1], ['left', 1]]) if (seg.end === end) out.push([`${b}.side${r.int(0, n - 1)}`, L, 0, 0, sd > 0 ? 0 : Math.PI]);
    if (b === 'sanctum') { out.push(['vault.shut', L + 0.6, 0, 0, 0]); }
    return out;
  }

  #obstacle(v, cell) {
    const { seg } = v, { o, list } = cell, lanes = [-1, 0, 1].filter((l) => o.lanes & (1 << (l + 1)));
    const put = (key, x, y = 0, turn = 0) => this.#spawn(list, key, World.place(seg, o.s, x, y, turn, m));
    if (o.kind === 'hurdle') { const i = o.v % HURDLES.length; if (lanes.length === 3) put(`hurdle${i}`, 0); else lanes.forEach((l) => put(`hurdle${i}.1`, l * LANE)); }
    else if (o.kind === 'beam') { const i = o.v % BEAMS.length; if (lanes.length === 3) put(`beam${i}`, 0); else lanes.forEach((l) => put(`beam${i}.1`, l * LANE)); }
    else if (o.kind === 'pillar') lanes.forEach((l, j) => put(`pillar${(o.v + j) % PILLARS.length}`, l * LANE));
    else if (o.kind === 'swing') { put('gallows', 0); const h = this.#spawn(list, 'pendulum', World.place(seg, o.s, 0, 5.55, 0, m)); if (h) this.movers.push({ h, o, seg, list }); }
    else if (o.kind === 'roller') { const h = this.#spawn(list, 'boulder', World.place(seg, o.s, lanes[0] * LANE, 1, 0, m)); if (h) this.movers.push({ h, o, seg, x: lanes[0] * LANE, list }); }
  }

  /** Bring tiles in and out as the runner moves. */
  stream(run) {
    const want = new Map(), walk = (seg, start, depth) => {
      if (start - run.s > this.q.view || depth > 3) return;
      want.set(seg, start);
      for (const d of ['left', 'right']) if (seg.next[d]) walk(seg.next[d], start + seg.length, depth + 1);
    };
    walk(run.seg, 0, 0);
    let back = 0;
    for (let i = run.trail.length - 1; i >= 0; i--) { back -= run.trail[i].length; if (back + run.trail[i].length - run.s > -40 && !want.has(run.trail[i])) want.set(run.trail[i], back); }
    for (let i = this.live.length - 1; i >= 0; i--) { const v = this.live[i]; if (!want.has(v.seg)) { for (const c of v.cells) this.#drop(c); this.live.splice(i, 1); } }
    for (const [seg, start] of want) {
      let v = this.live.find((x) => x.seg === seg);
      if (!v) { v = this.#begin(seg, start); this.live.push(v); }
      v.start = start;
      const past = this.live.length && run.trail.includes(seg);
      for (const c of v.cells) {
        const d = start + c.s - run.s, near = d < this.q.view + 8 && d > (past ? -46 : seg.index === 0 ? -60 : -22);
        if (near && !c.live && !past) { c.live = true; for (const [key, s, x, y, turn] of c.jobs) this.#spawn(c.list, key, World.place(seg, s, x, y, turn, m), turn); if (c.o && !c.o.smashed) this.#obstacle(v, c); if (c.shard && !c.shard.taken) this.#shard(v, c); if (c.item && !c.item.taken) this.#item(v, c); }
        else if (!near && c.live) this.#drop(c);
        else if (c.live && c.o?.smashed && c.list.length) this.#drop(c, true);
      }
    }
  }
  #drop(c, keep = false) {
    if (!c.live) return;
    this.movers = this.movers.filter((x) => x.list !== c.list);
    if (c.shardRef) { this.shards.delete(c.shard); c.shardRef = null; }
    if (c.itemRef) { c.itemRef.visible = false; c.itemRef.userData.item = null; c.itemRef = null; }
    this.#free(c.list); if (!keep) c.live = false;
  }
  #shard(v, c) {
    const pos = World.place(v.seg, c.shard.s, c.shard.lane * LANE, c.shard.y, 0, m), h = this.pools[c.shard.big ? 'big' : 'shard'].add(pos);
    if (!h) return;
    c.list.push(h); c.shardRef = { h, at: new Vector3().setFromMatrixPosition(pos), phase: c.shard.s * 0.35 }; this.shards.set(c.shard, { ...c.shardRef, cell: c });
  }
  #item(v, c) {
    const g = this.pickups[c.item.type].find((x) => !x.userData.item);
    if (!g) return;
    g.userData.item = c.item; g.position.setFromMatrixPosition(World.place(v.seg, c.item.s, c.item.lane * LANE, 1.15, 0, m)); g.visible = true; c.itemRef = g;
  }

  update(run, dt, time, runnerPos) {
    this.stream(run); if (this.gate) this.gate.open = U.night.value > 0.02 || this.live.some((v) => v.seg.biomeName === 'sanctum');
    this.sea.position.x = runnerPos.x; this.sea.position.z = runnerPos.z;
    // Swinging and rolling hazards follow the same formulas as the rules.
    for (const x of this.movers) {
      const ahead = x.seg === run.seg ? x.o.s - run.s : 60 + x.o.s;
      if (x.o.kind === 'swing') {
        const a = Math.asin(Math.max(-1, Math.min(1, obstacleX(x.o, ahead) / 4.45)));
        World.place(x.seg, x.o.s, 0, 5.55, 0, m); m.multiply(m2.makeRotationZ(a));
      } else {
        const roll = obstacleAhead(x.o, ahead);
        World.place(x.seg, x.o.s + roll, x.x, 1.0, 0, m); m.multiply(m2.makeRotationFromEuler(e.set(roll * 1.0, 0, 0)));
      }
      x.h.pool.set(x.h, m);
    }
    // Shards spin, and fly to the runner when pulled.
    for (const [sh, v] of this.shards) {
      if (sh.taken) { this.#drop(v.cell, true); continue; }
      const k = sh.pull ?? 0;
      p.copy(v.at); p.y += Math.sin(time * 3 + v.phase) * 0.06;
      if (k) p.lerp(p.clone().set(runnerPos.x, runnerPos.y + 1, runnerPos.z), k * k);
      // Missed ones shrink away behind the runner instead of filling the camera
      const past = (runnerPos.x - v.at.x) * U.fwd.value.x + (runnerPos.z - v.at.z) * U.fwd.value.z;
      m.compose(p, q.setFromAxisAngle(UP, time * 3.2 + v.phase), s1.setScalar((1 - k * 0.45) * Math.max(0.001, Math.min(1, 1.6 - past * 0.8))));
      v.h.pool.set(v.h, m);
    }
    for (const list of Object.values(this.pickups)) for (const g of list) if (g.visible) { if (g.userData.item?.taken) g.visible = false; g.children[0].rotation.y = time * 2.2; g.children[0].position.y = Math.sin(time * 2.6) * 0.07; }
    this.#lamplight(dt, runnerPos);
  }

  /** A few real lights follow the nearest torches. The rest is baked into the stone. */
  #lamplight(dt, at) {
    if (!this.lamps.length) return;
    const score = (t) => { const dx = t.pos.x - at.x, dz = t.pos.z - at.z, f = dx * U.fwd.value.x + dz * U.fwd.value.z; const d = Math.hypot(dx, dz); return this.wide ? d - t.power * 6 : f < -5 ? 1e6 : d + (f < 0 ? 10 : 0) - t.power * 1.5; };
    const best = [...this.torches].map((t) => [score(t), t]).filter((x) => x[0] < 70).sort((a, b) => a[0] - b[0]).slice(0, this.lamps.length).map((x) => x[1]);
    const free = best.filter((t) => !this.lamps.some((l) => l.userData.torch === t));
    const flick = U.time.value;
    for (const [i, l] of this.lamps.entries()) {
      const d = l.userData, keep = d.torch && best.includes(d.torch);
      d.k = Math.max(0, Math.min(1, d.k + (keep ? dt * 3 : -dt * 5)));
      if (d.k === 0 && !keep) { d.torch = free.shift() ?? null; if (d.torch) l.position.copy(d.torch.pos); }
      const n = U.night.value;
      l.intensity = d.torch ? d.k * Math.min(2.6, d.torch.power) * (6 + 26 * n) * (0.9 + 0.1 * Math.sin(flick * 13 + i * 2) + 0.06 * Math.sin(flick * 23 + i)) : 0;
    }
  }

  clear() { for (const v of this.live) for (const c of v.cells) this.#drop(c); this.live = []; this.movers = []; this.shards.clear(); }
  /** Put one of everything in front of the camera, so every shader and buffer is ready before play. */
  warm(at) {
    const list = []; let i = 0;
    for (const key of Object.keys(this.pools)) { const h = this.pools[key].add(m.makeTranslation(at.x + ((i % 12) - 6) * 8, at.y - 3, at.z - 20 - Math.floor(i / 12) * 9)); if (h) list.push(h); i++; }
    for (const g of Object.values(this.pickups).flat()) { g.visible = true; g.position.set(at.x, at.y, at.z - 9); }
    return () => { for (const h of list) h.pool.remove(h); for (const g of Object.values(this.pickups).flat()) g.visible = !!g.userData.item; };
  }
  counts() { return { live: this.live.length, torches: this.torches.size, shards: this.shards.size, movers: this.movers.length, instances: Object.values(this.pools).reduce((n, x) => n + x.owners.length, 0) }; }
}
