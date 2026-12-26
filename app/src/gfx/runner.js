import { AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshStandardNodeMaterial, PointLight, Quaternion, SphereGeometry, TorusGeometry, Vector3, Euler, Color } from 'three/webgpu';
import { attribute, color, dot, float, mix, normalView, oneMinus, positionViewDirection, pow, saturate, uniform } from 'three/tsl';
import { rig } from './figures.js';
import { relicMaterial, runnerMaterial } from './materials.js';
import { U } from './shared.js';
import { JUMP_TIME, SLIDE_TIME } from '../core/config.js';

// Paint order: skin, hair, coat, cowl, trousers, leather, metal, dark. Each is [Fun, Gritty].
export const LOOKS = {
  dawn: [['#E8A878', '#B98463'], ['#4A2A1E', '#2A1B18'], ['#F6EBD2', '#8C8778'], ['#12A79B', '#1F5F66'], ['#C9743F', '#4B3A36'], ['#7A4526', '#3B2A24'], ['#FFCB4A', '#C08A3A'], ['#3A2A2A', '#141114']],
  ember: [['#8E5A3C', '#6F4631'], ['#17131A', '#0E0C10'], ['#39404E', '#2A2C36'], ['#F0642F', '#A8431F'], ['#2B2F3A', '#1D1F28'], ['#B0622F', '#6B3A20'], ['#FF9E5C', '#C2703A'], ['#1C1A20', '#0C0B0E']],
  jade: [['#F2C29B', '#C09A7E'], ['#F3D27A', '#A8935C'], ['#3F9E4D', '#33573B'], ['#F2E27A', '#8C8244'], ['#5E6B3A', '#373D2A'], ['#8A5A2E', '#46321F'], ['#E9D48A', '#A8924E'], ['#2E3322', '#14160F']],
  royal: [['#C98A62', '#96684C'], ['#E9E4F2', '#A7A3B8'], ['#6A3FC4', '#3A2768'], ['#FFC93C', '#B98A2A'], ['#2F2560', '#1C1738'], ['#4B2E6E', '#271A3C'], ['#FFE08A', '#D0A850'], ['#1E1836', '#0D0A18']],
};

const D = Math.PI / 180, TAU = Math.PI * 2, X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
/** Smooth loop through evenly spaced keys. */
const loop = (keys, u) => { const n = keys.length, x = (((u % 1) + 1) % 1) * n, i = Math.floor(x), t = x - i, k = (j) => keys[(i + j + n) % n], a = k(-1), b = k(0), c = k(1), d = k(2); return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); };
const lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t), sat = (t) => Math.min(1, Math.max(0, t));

// One stride, left foot landing at u = 0. Degrees; positive swings forward.
const THIGH = [40, 26, 4, -20, -32, 6, 58, 64], KNEE = [16, 40, 30, 16, 44, 112, 116, 52], FOOT = [-10, 2, 14, 30, 44, 30, 8, -8];

/** Neutral values for every pose channel. saL/saR swing, aoL/aoR arm out, el elbow, th thigh, kn knee, ft foot. */
const REST = { hipY: 0, hipZ: 0, pitch: 0, roll: 0, yaw: 0, lean: 0, twist: 0, bow: 0, side: 0, hx: 0, hy: 0, hz: 0, thL: 0, thR: 0, ozL: 0, ozR: 0, knL: 0, knR: 0, ftL: 0, ftR: 0, saL: 0, saR: 0, aoL: 12, aoR: 12, elL: 15, elR: 15, awL: 0, awR: 0 };
const pose = (o) => ({ ...REST, ...o });
const POSES = {
  run: (u, k) => {
    const s = Math.sin(u * TAU), c = Math.cos(u * TAU), v = u + 0.5;
    return pose({
      hipY: 0.045 * Math.cos((u - 0.13) * 2 * TAU) * k - 0.035, roll: 3 * s, yaw: -9 * c * k, twist: 20 * c * k, lean: -15 - 5 * k, bow: -4 + 3 * Math.cos((u - 0.05) * 2 * TAU), side: -3 * s,
      hx: 14, hy: -8 * c * k, thL: loop(THIGH, u) * k, thR: loop(THIGH, v) * k, knL: loop(KNEE, u), knR: loop(KNEE, v), ftL: loop(FOOT, u), ftR: loop(FOOT, v), ozL: 2, ozR: 2,
      saL: -6 - 52 * c * k, saR: -6 + 52 * c * k, aoL: 13, aoR: 13, elL: 88 - 22 * c, elR: 88 + 22 * c, awL: 12, awR: 12,
    });
  },
  jump: (u, side) => { // a stride leap: tuck, reach, brace
    const a = ease(sat(u * 2.6)), b = ease(sat((u - 0.62) * 2.7)), f = (x, y, z) => lerp(lerp(x, y, a), z, b);
    const p = { hipY: f(0, 0.05, -0.03), lean: f(-18, -10, -20), bow: f(-6, -14, -6), hx: f(12, 20, 16), twist: f(0, 12, 0), thL: f(30, 82, 42), knL: f(60, 98, 34), thR: f(-30, -34, 16), knR: f(20, 68, 40), ftL: f(20, 24, -8), ftR: f(40, 46, 0), saL: f(-40, -58, 10), saR: f(30, 96, 40), aoL: f(18, 42, 52), aoR: f(18, 26, 48), elL: f(70, 42, 50), elR: f(70, 40, 50) };
    if (side < 0) for (const k of ['th', 'kn', 'ft', 'sa', 'ao', 'el']) [p[k + 'L'], p[k + 'R']] = [p[k + 'R'], p[k + 'L']];
    if (side < 0) p.twist *= -1;
    return pose(p);
  },
  slide: (u) => { const w = Math.sin(u * 20) * 1.5; return pose({ hipY: -0.6, hipZ: 0.05, pitch: 44, roll: 9, yaw: -16, lean: -12, bow: -16, hx: -26, hy: 14, thL: 58 + w, knL: 12, ftL: -14, thR: 88, knR: 118, ftR: 10, ozR: 16, saL: 62, aoL: 40, elL: 42, saR: -66, aoR: 40, elR: 14 }); },
  stumble: (u) => { const s = Math.sin(u * 26); return pose({ hipY: -0.13, lean: -40 + 6 * s, bow: -18, roll: 11 * s, twist: 20 * s, hx: 32, saL: 60 + 46 * s, saR: 60 - 46 * s, aoL: 64, aoR: 64, elL: 36, elR: 36 }); },
  fall: (u) => { const s = Math.sin(u * 15), c = Math.cos(u * 13); return pose({ pitch: -26, lean: 8, hx: 20, saL: 120 + 40 * s, saR: 120 - 40 * c, aoL: 62, aoR: 62, elL: 30, elR: 30, thL: 28 + 34 * s, thR: 20 - 34 * s, knL: 52 + 18 * c, knR: 52 - 18 * c }); },
  slam: (u) => { const t = ease(sat(u * 1.7)); return pose({ hipY: lerp(0, -0.72, t), hipZ: lerp(0, 0.5, t), pitch: lerp(12, 74, t), lean: lerp(14, 4, t), hx: lerp(-10, -20, t), saL: lerp(80, 40, t), saR: lerp(70, 20, t), aoL: lerp(70, 84, t), aoR: lerp(70, 76, t), elL: 30, elR: 24, thL: lerp(46, 26, t), thR: lerp(20, 8, t), knL: lerp(40, 46, t), knR: 16, ozL: 12, ozR: 14 }); },
  idle: (u) => { const b = Math.sin(u * 1.9); return pose({ hipY: -0.018 + 0.005 * b, yaw: 13, roll: -2.5, twist: -9, lean: 2.5 + b, side: 2, hx: -2 + b * 0.6, hy: -8 + 5 * Math.sin(u * 0.45), hz: 2, thL: 9, ozL: 7, knL: 5, ftL: 0, thR: -7, ozR: 9, knR: 7, ftR: 4, saL: 4 + b, aoL: 15, elL: 20, saR: 16, aoR: 46, elR: 104, awR: -34 }); },
  look: (u) => pose({ hipY: -0.05, yaw: 60, twist: 46, lean: -8, hy: 42, hx: 4, thL: 26, knL: 30, thR: -24, knR: 26, ftR: 24, saL: 30, aoL: 40, elL: 70, saR: -30, aoR: 34, elR: 60, roll: 2 * Math.sin(u * 9) }),
};
const KEYS = Object.keys(REST), q = new Quaternion(), q2 = new Quaternion(), e = new Euler();

/** Cloth strip held at one end. Position-based: cheap, stable, and good enough to sell speed. */
class Ribbon {
  constructor(mat, n, seg, w0, w1) {
    this.n = n; this.seg = seg; this.w = [w0, w1]; this.p = Array.from({ length: n }, () => new Vector3()); this.o = Array.from({ length: n }, () => new Vector3()); this.ready = false;
    const g = new BufferGeometry(); this.pos = new BufferAttribute(new Float32Array(n * 6), 3).setUsage(DynamicDrawUsage); this.nrm = new BufferAttribute(new Float32Array(n * 6), 3).setUsage(DynamicDrawUsage);
    const along = new Float32Array(n * 2), idx = []; for (let i = 0; i < n; i++) { along[i * 2] = along[i * 2 + 1] = i / (n - 1); if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nrm); g.setAttribute('along', new BufferAttribute(along, 1)); g.setIndex(idx);
    this.mesh = new Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
  }
  step(at, wind, side, dt, t, phase, back) {
    const { p, o, n } = this, a = new Vector3(), d = new Vector3();
    if (!this.ready || p[0].distanceToSquared(at) > 9) { for (let i = 0; i < n; i++) { p[i].copy(at).addScaledVector(wind, 0.012 * i); o[i].copy(p[i]); } this.ready = true; }
    const h = Math.min(dt, 1 / 30);
    for (let i = 1; i < n; i++) {
      const f = i / n, flap = Math.sin(t * 13 - i * 0.95 + phase) * (3 + wind.length() * 0.9) * f;
      a.copy(wind).multiplyScalar(3.4).addScaledVector(side, flap + Math.sin(t * 5.1 + phase) * 2); a.y += Math.sin(t * 9.3 - i * 0.8 + phase * 2) * (2 + wind.length() * 0.34) - 7.5;
      d.subVectors(p[i], o[i]).multiplyScalar(0.9); o[i].copy(p[i]); p[i].add(d).addScaledVector(a, h * h);
    }
    p[0].copy(at);
    for (let k = 0; k < 4; k++) for (let i = 1; i < n; i++) { d.subVectors(p[i], p[i - 1]); const l = d.length() || 1; d.multiplyScalar((l - this.seg) / l); if (i === 1) p[i].sub(d); else { p[i].addScaledVector(d, -0.5); p[i - 1].addScaledVector(d, 0.5); } const out = d.subVectors(p[i], back).dot(wind) / (wind.length() || 1); if (i > 1 && out < 0.16 && p[i].y < at.y) p[i].addScaledVector(wind, (0.16 - out) / (wind.length() || 1)); }
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), w = lerp(this.w[0], this.w[1], u) * 0.5, j = i * 2; d.subVectors(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)]).normalize(); a.copy(side).addScaledVector(d, -side.dot(d)); a.y += Math.sin(t * 7 - i * 0.6 + phase) * 0.35; a.normalize();
      this.pos.setXYZ(j, p[i].x + a.x * w, p[i].y + a.y * w, p[i].z + a.z * w); this.pos.setXYZ(j + 1, p[i].x - a.x * w, p[i].y - a.y * w, p[i].z - a.z * w); d.cross(a).normalize(); if (d.y < 0) d.negate(); this.nrm.setXYZ(j, d.x, d.y, d.z); this.nrm.setXYZ(j + 1, d.x, d.y, d.z);
    }
    this.pos.needsUpdate = this.nrm.needsUpdate = true;
  }
}

export class Runner {
  constructor(scene, sculpts, quality) {
    this.mat = runnerMaterial();
    const { mesh, by } = rig(sculpts.meshes.runner, this.mat, sculpts.bones.runner);
    this.group = new Group(); this.group.add(mesh); this.b = by; this.mesh = mesh;
    // The stolen sun
    this.relicMat = relicMaterial(); this.relic = new Mesh(sculpts.meshes.relic, this.relicMat); this.relic.castShadow = true;
    this.relic.position.set(0, 0.055, 0.172); this.relic.rotation.x = -0.06; this.relic.scale.setScalar(1.16); by.chest.add(this.relic);
    // Eyes
    const eye = new MeshStandardNodeMaterial(); eye.colorNode = color('#1B1416'); eye.roughnessNode = float(0.12); const white = new MeshStandardNodeMaterial(); white.colorNode = color('#FFF9F0'); white.emissiveNode = color('#FFF9F0').mul(0.12); white.roughnessNode = float(0.3);
    const brow = new MeshStandardNodeMaterial(); this.brow = uniform(new Color()); brow.colorNode = this.brow; brow.roughnessNode = float(0.7); const lip = new MeshStandardNodeMaterial(); lip.colorNode = color('#7A3530'); lip.roughnessNode = float(0.6);
    const iris = new MeshStandardNodeMaterial(); iris.colorNode = color('#2F8F86'); iris.roughnessNode = float(0.15);
    const mouth = new Mesh(new TorusGeometry(0.034, 0.0046, 6, 14, 1.5), lip); mouth.position.set(0.006, 0.086, -0.121); mouth.rotation.set(0.12, 0, Math.PI + 0.82); by.head.add(mouth);
    for (const s of [-1, 1]) { const br = new Mesh(new CapsuleGeometry(0.0082, 0.034, 4, 8), brow); br.position.set(s * 0.05, 0.208, -0.139); br.rotation.set(0, s * -0.3, Math.PI / 2 + s * 0.2); by.head.add(br); const ir = new Mesh(new SphereGeometry(0.0215, 16, 12), iris); ir.scale.set(1, 1.15, 0.45); ir.position.set(s * 0.0475, 0.155, -0.1405); ir.rotation.y = s * -0.32; by.head.add(ir); const w = new Mesh(new SphereGeometry(0.028, 16, 12), white); w.scale.set(1.0, 1.0, 0.5); w.position.set(s * 0.05, 0.157, -0.132); w.rotation.y = s * -0.32; const i = new Mesh(new SphereGeometry(0.0145, 14, 10), eye); i.scale.set(1, 1.2, 0.5); i.position.set(s * 0.047, 0.1555, -0.1455); i.rotation.y = s * -0.32; const g = new Mesh(new SphereGeometry(0.0055, 8, 6), white); g.position.set(s * 0.047 + 0.006, 0.164, -0.1525); by.head.add(w, i, g); }
    // Scarf tails
    const cloth = new MeshStandardNodeMaterial({ side: DoubleSide }); this.clothDay = uniform(new Color()); this.clothNight = uniform(new Color());
    const u = attribute('along', 'float'), c = mix(this.clothDay, this.clothNight, U.night); cloth.colorNode = c.mul(mix(1.05, 0.72, u)); cloth.roughnessNode = float(0.85); cloth.emissiveNode = c.mul(pow(oneMinus(saturate(dot(normalView, positionViewDirection).abs())), 2).mul(0.35).add(U.night.mul(oneMinus(u)).mul(0.5)));
    this.tails = [new Ribbon(cloth, 11, 0.09, 0.1, 0.15), new Ribbon(cloth, 9, 0.085, 0.09, 0.13)]; scene.add(this.group, ...this.tails.map((t) => t.mesh));
    this.light = new PointLight('#FFB347', 0, 24, 1.5); scene.add(this.light);
    // Ward: a thin shell that shows while it is up
    const shell = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }), rim = pow(oneMinus(saturate(dot(normalView, positionViewDirection))), 2.4);
    this.wardK = uniform(0); shell.colorNode = color('#000'); shell.emissiveNode = color('#46C8FF').mul(rim.mul(1.5).add(0.03)).mul(this.wardK); shell.opacityNode = rim.mul(this.wardK);
    this.bubble = new Mesh(new SphereGeometry(1.12, 32, 20), shell); this.bubble.position.y = 0.92; this.bubble.scale.set(0.82, 1.05, 0.82); this.bubble.renderOrder = 7; this.group.add(this.bubble);
    this.now = { ...REST }; this.phase = 0; this.wasAir = 0; this.leapSide = 1; this.airT = 0; this.mode = 'idle'; this.modeT = 0; this.wIdle = 1; this.yaw = 0; this.lift = 0; this.tilt = 0; this.anchor = new Vector3(); this.wind = new Vector3(); this.side = new Vector3(); this.backPt = new Vector3(); this.gale = new Vector3();
  }
  dress(id) { const l = LOOKS[id] ?? LOOKS.dawn; this.mat.userData.outfit(l); this.clothDay.value.set(l[3][0]); this.clothNight.value.set(l[3][1]); this.brow.value.set(l[1][0]); }
  play(mode) { if (this.mode !== mode) { this.mode = mode; this.modeT = 0; } }

  /** state: what the rules say. Everything here is presentation. */
  update(dt, t, s) {
    this.modeT += dt; const speed = s.speed, cps = lerp(2.35, 3.35, sat((speed - 11) / 18));
    const prev = this.phase; if (this.mode === 'run') this.phase += dt * cps;
    let target, snap = 14;
    if (this.mode === 'idle') { target = POSES.idle(t); snap = 7; }
    else if (this.mode === 'look') { target = POSES.look(t); snap = 9; }
    else if (this.mode === 'slam') { target = POSES.slam(this.modeT); snap = 16; }
    else if (this.mode === 'fall') { target = POSES.fall(this.modeT); snap = 8; }
    else if (s.slide > 0) { target = POSES.slide(SLIDE_TIME - s.slide); snap = 20; }
    else if (!s.grounded) { if (this.wasAir === 0) { this.leapSide *= -1; this.airT = 0; } this.airT += dt; target = POSES.jump(this.airT / JUMP_TIME, this.leapSide); snap = 16; }
    else { target = POSES.run(this.phase, 1); snap = 24; const w = s.stumble ? sat(1 - (s.stumbleFor / 0.75)) : 0; if (w > 0) { const st = POSES.stumble(s.stumbleFor); for (const k of ['hipY', 'lean', 'bow', 'roll', 'twist', 'hx', 'saL', 'saR', 'aoL', 'aoR', 'elL', 'elR']) target[k] = lerp(target[k], st[k], w); } }
    this.wasAir = s.grounded ? 0 : 1;
    const k = 1 - Math.exp(-dt * snap), n = this.now; for (const c of KEYS) n[c] = lerp(n[c], target[c], k);
    // Feet: report footfalls so sound and dust land with them
    this.step = this.mode === 'run' && s.grounded && s.slide <= 0 && Math.floor(prev * 2) !== Math.floor(this.phase * 2);

    const b = this.b, rot = (bone, x, y = 0, z = 0) => bone.quaternion.setFromEuler(e.set(x * D, y * D, z * D, 'YXZ'));
    b.hips.position.y = b.hips.userData.rest.y + n.hipY; b.hips.position.z = n.hipZ;
    rot(b.hips, n.pitch, n.yaw, n.roll); rot(b.spine, n.lean * 0.5 + n.bow * 0.3, n.twist * 0.4, n.side); rot(b.chest, n.lean * 0.5 + n.bow * 0.7, n.twist * 0.6, n.side); rot(b.neck, n.hx * 0.45 - n.lean * 0.2, n.hy * 0.4 - n.twist * 0.4, 0); rot(b.head, n.hx * 0.55 - n.lean * 0.3, n.hy * 0.6 - n.twist * 0.4 - n.yaw * 0.4, n.hz - n.roll * 0.6);
    for (const [L, sg] of [['L', -1], ['R', 1]]) {
      rot(b['thigh' + L], n['th' + L], 0, sg * n['oz' + L]); rot(b['shin' + L], -n['kn' + L]); rot(b['foot' + L], -n['ft' + L]);
      const low = sg * (n['ao' + L] - 43) * D; // from the sculpted 43° down toward the body
      b['arm' + L].quaternion.setFromAxisAngle(X, n['sa' + L] * D).multiply(q.setFromAxisAngle(Z, low));
      b['fore' + L].quaternion.setFromAxisAngle(Z, -low).multiply(q2.setFromAxisAngle(X, n['el' + L] * D)).multiply(q.setFromAxisAngle(Z, low + sg * -n['aw' + L] * D * 0.6)); rot(b['hand' + L], 8, 0, 0);
    }
    // Body lean into lane changes and turns
    this.tilt += ((s.sideSpeed ?? 0) * -0.028 - this.tilt) * Math.min(1, dt * 11);
    this.group.position.set(s.x, s.y, s.z); this.group.rotation.set(0, s.yaw + (s.sideSpeed ?? 0) * -0.035, this.tilt, 'YXZ'); this.group.updateMatrixWorld(true);

    // Scarf
    const f = U.fwd.value; this.side.set(-f.z, 0, f.x); if (this.mode === 'idle') this.side.set(1, 0, 0);
    const gust = this.mode === 'run' ? speed * 0.55 : this.mode === 'slam' ? 1.2 : 3 + Math.sin(t * 0.8) * 1.4;
    if (this.mode === 'idle' || this.mode === 'look') this.wind.set(gust * 0.7, 0.4, gust * 0.55); else this.wind.copy(f).multiplyScalar(-gust); if (this.mode === 'fall') this.wind.set(0, 9, 0);
    this.backPt.set(0, 0, 0.17); b.chest.localToWorld(this.backPt);
    for (const [i, tail] of this.tails.entries()) { const out = i ? 1 : -1; this.anchor.set(out * 0.135, 0.215, 0.07); b.chest.localToWorld(this.anchor); tail.step(this.anchor, this.gale.copy(this.wind).addScaledVector(this.side, out * (0.8 + speed * 0.17)), this.side, dt, t, i * 2.1, this.backPt); }

    // Light from the relic, held a little ahead so the runner's shadow does not swallow the path
    const night = U.night.value, burst = U.burst.value; this.light.position.set(s.x + f.x * 0.9, s.y + 2.5, s.z + f.z * 0.9);
    this.light.intensity = (this.dim ?? 1) * (night * 34 + burst * (40 + 120 * night)) * (1 + Math.sin(t * 7.3) * 0.03 + Math.sin(t * 17) * 0.02); this.light.distance = 24 + burst * 40;
    this.relicMat.userData.charge.value = s.charge ?? 0;
    const wk = s.ward > 0 ? (s.ward < 2.5 ? 0.55 + 0.45 * Math.sin(t * 14) : 1) : 0; this.wardK.value = lerp(this.wardK.value, wk, Math.min(1, dt * 10)); this.bubble.visible = this.wardK.value > 0.01;
  }
}
