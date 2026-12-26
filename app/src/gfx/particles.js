import { AdditiveBlending, DoubleSide, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Quaternion, Vector3, Euler } from 'three/webgpu';
import {
  abs, attribute, cameraPosition, cameraViewMatrix, color, cos, cross, float, fract, length, max, mix, normalize, positionGeometry, saturate, select, sin, step, texture, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { U, dn, smoothstep } from './shared.js';
import { P } from './palette.js';

const quads = (n, attrs, plane = new PlaneGeometry(1, 1)) => {
  const g = new InstancedBufferGeometry(); g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.setAttribute('uv', plane.attributes.uv); g.setAttribute('normal', plane.attributes.normal);
  g.instanceCount = n; for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a); return g;
};
const seeds = (n) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return new InstancedBufferAttribute(a, 4); };
const camRight = vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x), camUp = vec3(cameraViewMatrix.element(0).y, cameraViewMatrix.element(1).y, cameraViewMatrix.element(2).y);

/** Petals and pollen by day, embers and ash by night. Position is a pure function of time, so it costs no CPU. */
function air(n) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const s = attribute('seed', 'vec4'), box = vec3(38, 15, 46), N = U.night;
  const petal = step(s.w, 0.42), vel = mix(vec3(-1.1, mix(-0.12, -0.75, petal), 0.7), vec3(0.8, mix(0.55, 1.6, s.y), 0.5), N);
  const wob = vec3(sin(U.time.mul(s.x.add(0.6)).add(s.y.mul(40))), sin(U.time.mul(1.3).add(s.z.mul(30))).mul(0.4), cos(U.time.mul(s.y.add(0.5)).add(s.x.mul(40)))).mul(0.7);
  const centre = cameraPosition.add(U.fwd.mul(17));
  const p = fract(s.xyz.add(vel.mul(U.time).add(wob).sub(centre).div(box))).sub(0.5).mul(box).add(centre);
  const spin = U.time.mul(s.x.mul(3).add(1.5)).add(s.z.mul(20)), size = mix(mix(0.03, 0.115, petal), mix(0.022, 0.05, s.x), N);
  const flat = mix(1, abs(cos(spin)).mul(0.8).add(0.2), petal.mul(N.oneMinus()));
  const g = positionGeometry, off = camRight.mul(g.x.mul(cos(spin)).sub(g.y.mul(sin(spin)))).add(camUp.mul(g.x.mul(sin(spin)).add(g.y.mul(cos(spin))).mul(flat))).mul(size);
  m.positionNode = p.add(off);
  const q = uv().sub(0.5).mul(2), round = smoothstep(1, 0.2, length(q)), leaf = smoothstep(1, 0.86, length(vec2(q.x.mul(1.55), q.y)));
  const tint = mix(mix(color('#FFE9A6'), select(s.y.greaterThan(0.5), color(P.bloom[0]), color('#FFD0DC')), petal), mix(color('#FF6A1F'), color('#FFC46A'), s.z), N);
  const blink = sin(U.time.mul(9).add(s.x.mul(50))).mul(0.35).add(0.8);
  m.colorNode = tint.mul(mix(1.1, blink.mul(5), N));
  const fade = smoothstep(1.6, 4, length(p.sub(cameraPosition)));
  m.opacityNode = mix(mix(round.mul(0.75), leaf, petal), round, N).mul(fade).mul(mix(1, step(s.w, 0.75), N));
  const mesh = new Mesh(quads(n, { seed: seeds(n) }), m); mesh.frustumCulled = false; mesh.renderOrder = 6; return mesh;
}

/** Rain, leaning with the runner's speed. `cover` turns it off under a roof. */
function rain(n, speed, cover) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
  const s = attribute('seed', 'vec4'), box = vec3(30, 17, 36), centre = cameraPosition.add(U.fwd.mul(13)).add(vec3(0, 2, 0));
  const fall = vec3(-2.2, mix(-19, -27, s.w), 0.8);
  const p = fract(s.xyz.add(fall.mul(U.time).sub(centre).div(box))).sub(0.5).mul(box).add(centre);
  const dir = normalize(fall.sub(U.fwd.mul(speed))), side = normalize(cross(dir, cameraPosition.sub(p)));
  m.positionNode = p.add(dir.mul(positionGeometry.y.mul(mix(0.55, 1.1, s.w)))).add(side.mul(positionGeometry.x.mul(0.016)));
  m.colorNode = color('#9FB0E8').mul(U.flash.mul(3).add(0.62));
  m.opacityNode = smoothstep(0.5, 0.1, abs(uv().x.sub(0.5))).mul(smoothstep(0, 0.5, uv().y)).mul(0.36).mul(U.night).mul(cover.oneMinus()).mul(smoothstep(0.8, 3, length(p.sub(cameraPosition))));
  const mesh = new Mesh(quads(n, { seed: seeds(n) }), m); mesh.frustumCulled = false; mesh.renderOrder = 7; return mesh;
}

/** One-shot particles written into a ring buffer and moved by the GPU. */
class Bursts {
  constructor(n, noise, additive) {
    this.n = n; this.i = 0;
    this.a = new InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4); this.b = new InstancedBufferAttribute(new Float32Array(n * 4), 4); this.c = new InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, ...(additive ? { blending: AdditiveBlending } : {}) });
    const a = attribute('ba', 'vec4'), b = attribute('bb', 'vec4'), c = attribute('bc', 'vec4');
    const t = U.time.sub(a.w), life = b.w, u = saturate(t.div(max(life, 0.01))), on = step(0, t).mul(step(t, life));
    const drag = additive ? t.mul(float(1).sub(u.mul(0.35))) : float(1).sub(t.mul(-2.4).exp()).div(2.4);
    const g = additive ? -7.5 : 0.5, p = a.xyz.add(b.xyz.mul(drag)).add(vec3(0, t.mul(t).mul(g * 0.5), 0));
    const size = c.w.mul(additive ? u.oneMinus() : u.mul(2.2).add(0.6)).mul(on), ang = fract(a.x.mul(7.3).add(a.z)).mul(6.28).add(t);
    const q = positionGeometry, x = q.x.mul(cos(ang)).sub(q.y.mul(sin(ang))), y = q.x.mul(sin(ang)).add(q.y.mul(cos(ang)));
    m.positionNode = p.add(camRight.mul(x).add(camUp.mul(y)).mul(size));
    const st = uv().sub(0.5).mul(2), r = length(st);
    if (additive) { m.colorNode = c.rgb.mul(smoothstep(1, 0, r).mul(1.4).add(smoothstep(0.35, 0, r).mul(3))); m.opacityNode = smoothstep(1, 0.1, r).mul(on); }
    else { const puff = texture(noise, uv().mul(0.24).add(vec2(a.x, a.z).mul(0.13))).b; m.colorNode = c.rgb.mul(puff.mul(0.6).add(0.7)); m.opacityNode = smoothstep(1, 0.15, r.add(puff.sub(0.5).mul(0.6))).mul(u.oneMinus()).mul(smoothstep(0, 0.08, u)).mul(0.5).mul(on); }
    this.mesh = new Mesh(quads(n, { ba: this.a, bb: this.b, bc: this.c }), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 9 : 8;
  }
  put(x, y, z, vx, vy, vz, life, size, r, g, b) {
    const i = this.i; this.i = (i + 1) % this.n;
    this.a.setXYZW(i, x, y, z, U.time.value); this.b.setXYZW(i, vx, vy, vz, life); this.c.setXYZW(i, r, g, b, size);
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
}

const m = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(), rnd = (a, b) => a + Math.random() * (b - a);
export class Particles {
  constructor(scene, noise, quality, stoneMat) {
    this.speed = uniform(12); this.cover = uniform(0);
    this.sparks = new Bursts(quality.sparks, noise, true); this.dust = new Bursts(Math.round(quality.sparks / 3), noise, false);
    this.rain = rain(quality.rain, this.speed, this.cover);
    scene.add(air(quality.air), this.rain, this.sparks.mesh, this.dust.mesh);
    // Broken stone
    this.rubble = new InstancedMesh(new IcosahedronGeometry(0.2, 0), stoneMat, 90); this.rubble.frustumCulled = false; this.rubble.castShadow = true; this.rubble.count = 90; scene.add(this.rubble);
    this.bits = Array.from({ length: 90 }, () => ({ t: 9, p: new Vector3(0, -99, 0), v: new Vector3(), r: new Vector3(), s: 1 })); this.next = 0; this.#place();
  }
  sparkle(pos, n, { up = 3, spread = 2.6, size = 0.13, life = 0.55, rgb = [1, 0.7, 0.2], drift = null } = {}) {
    for (let i = 0; i < n; i++) this.sparks.put(pos.x + rnd(-0.15, 0.15), pos.y + rnd(-0.15, 0.15), pos.z + rnd(-0.15, 0.15), rnd(-spread, spread) + (drift?.x ?? 0), rnd(0.2, 1) * up, rnd(-spread, spread) + (drift?.z ?? 0), life * rnd(0.6, 1.3), size * rnd(0.6, 1.4), ...rgb);
  }
  puff(pos, n, { spread = 1.6, up = 0.7, size = 0.55, life = 0.6, drift = null } = {}) {
    const k = U.night.value, rgb = [0.93 - 0.72 * k, 0.8 - 0.62 * k, 0.6 - 0.36 * k];
    for (let i = 0; i < n; i++) this.dust.put(pos.x + rnd(-0.2, 0.2), pos.y + 0.08, pos.z + rnd(-0.2, 0.2), rnd(-spread, spread) + (drift?.x ?? 0), rnd(0.1, up), rnd(-spread, spread) + (drift?.z ?? 0), life * rnd(0.7, 1.3), size * rnd(0.7, 1.3), ...rgb);
  }
  smash(pos, vel) {
    for (let i = 0; i < 16; i++) { const b = this.bits[this.next]; this.next = (this.next + 1) % this.bits.length; b.t = 0; b.s = rnd(0.5, 1.9); b.p.set(pos.x + rnd(-0.9, 0.9), pos.y + rnd(0.1, 1.9), pos.z + rnd(-0.6, 0.6)); b.v.set(vel.x * rnd(0.5, 1.25) + rnd(-5, 5), rnd(2, 8.5), vel.z * rnd(0.5, 1.25) + rnd(-5, 5)); b.r.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)); }
    this.puff(pos, 14, { spread: 4, up: 2.4, size: 1.2, life: 0.9, drift: vel.clone().multiplyScalar(0.4) }); this.sparkle({ x: pos.x, y: pos.y + 1, z: pos.z }, 26, { up: 6, spread: 6, size: 0.17, life: 0.7 });
  }
  #place() {
    for (const [i, b] of this.bits.entries()) { m.compose(b.p, q.setFromEuler(e.set(b.r.x * b.t, b.r.y * b.t, b.r.z * b.t)), s.setScalar(b.t < 2.4 ? b.s * Math.min(1, (2.4 - b.t) * 2) : 0)); this.rubble.setMatrixAt(i, m); }
    this.rubble.instanceMatrix.needsUpdate = true;
  }
  update(dt, speed, covered) {
    this.speed.value = speed; this.cover.value += ((covered ? 1 : 0) - this.cover.value) * Math.min(1, dt * 4); this.rain.visible = U.night.value > 0.02;
    let any = false;
    for (const b of this.bits) { if (b.t > 2.4) continue; any = true; b.t += dt; b.v.y -= 20 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.1 && b.v.y < 0 && b.p.y > -0.6) { b.p.y = 0.1; b.v.y *= -0.36; b.v.x *= 0.7; b.v.z *= 0.7; } }
    if (any || this.moved) this.#place(); this.moved = any;
  }
}
