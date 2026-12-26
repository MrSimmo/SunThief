import { BackSide, Color, Mesh, MeshBasicNodeMaterial, PMREMGenerator, Scene, SphereGeometry, Vector3 } from 'three/webgpu';
import {
  Fn, abs, atan, cameraPosition, clamp, color, dot, exp, float, fog, length, max, mix, normalize, oneMinus, pmremTexture, positionLocal, positionWorld, pow, saturate, sub, texture, vec2, vec3, vec4, cross,
} from 'three/tsl';
import { U, dn, smoothstep } from './shared.js';
import { P } from './palette.js';

const two = (p, n) => mix(color(p[0]), color(p[1]), n);

/** Colour of the air toward `d`, without clouds. Fog uses it too, so distance melts into sky. */
export function air(d, n) {
  const h = d.y, s = max(dot(d, U.sunDir), 0);
  const low = mix(two(P.horizon, n), two(P.sky, n), smoothstep(-0.02, mix(0.3, 0.24, n), h));
  let c = mix(low, two(P.zenith, n), smoothstep(0.18, 0.85, h));
  // Warm haze gathers under the sun
  c = c.add(two(P.fogSun, n).mul(pow(s, 6)).mul(oneMinus(smoothstep(0.0, 0.5, h))).mul(mix(0.55, 1.15, n)));
  return c;
}

/** Everything overhead. `n` is the night amount, passed in so both skies can be baked for reflections. */
export function skyColor(d, noise, n, rich) {
  const h = d.y, s = dot(d, U.sunDir);
  let c = air(d, n).toVar();
  const N = (p) => texture(noise, p);

  // Sun by day
  const disc = smoothstep(0.9987, 0.9993, s), halo = pow(max(s, 0), 220).mul(0.7).add(pow(max(s, 0), 24).mul(0.22));
  c.addAssign(vec3(1, 0.86, 0.58).mul(disc.mul(9).add(halo)).mul(n.oneMinus()));

  // Eclipse by night: a hole where the sun was, with a ragged corona
  const right = normalize(cross(vec3(0, 1, 0), U.sunDir)), upv = cross(U.sunDir, right);
  const q = vec2(dot(d, right), dot(d, upv)).mul(7.6), r = length(q), a = atan(q.y, q.x), front = smoothstep(0.7, 0.9, s);
  const rays = N(vec2(a.mul(0.4775), U.time.mul(0.006))).r.mul(0.7).add(N(vec2(a.mul(1.2732), U.time.mul(-0.01))).g.mul(0.5));
  const corona = exp(r.sub(0.62).mul(-3.4).div(rays.mul(1.5).add(0.25))).mul(smoothstep(0.6, 0.64, r));
  const ring = smoothstep(0.075, 0, abs(r.sub(0.645))).mul(3.2);
  c.addAssign(mix(vec3(0.72, 0.78, 1), vec3(1, 0.72, 0.42), smoothstep(1.4, 0.6, r)).mul(corona.mul(1.15).add(ring)).mul(front).mul(n));

  // Clouds: a drifting deck overhead, lit from the sun side
  const deck = max(h, 0.015).add(0.12), uvc = d.xz.div(deck).mul(0.085), drift = vec2(U.time.mul(0.0014), U.time.mul(0.0008)).mul(mix(1, 3.2, n));
  const dens = (p) => N(p.add(drift)).b.mul(0.62).add(N(p.mul(2.7).sub(drift.mul(1.6))).r.mul(0.36)).add(rich ? N(p.mul(7.3).add(drift)).g.mul(0.12) : float(0.06));
  const base = dens(uvc), cover = mix(0.665, 0.46, n);
  const body = smoothstep(cover, cover.add(mix(0.16, 0.3, n)), base).mul(smoothstep(0.0, 0.12, h));
  const toward = rich ? dens(uvc.add(U.sunDir.xz.div(max(U.sunDir.y, 0.2)).mul(0.02))) : base;
  const lit = saturate(oneMinus(toward.sub(cover).mul(3.4)).add(base.sub(toward).mul(3)));
  let cl = mix(two(P.cloudShade, n), two(P.cloud, n), lit).add(two(P.fogSun, n).mul(pow(max(s, 0), 5)).mul(lit).mul(mix(0.5, 0.5, n)));
  cl = cl.add(color('#B9BEFF').mul(U.flash).mul(pow(base, 3)).mul(5).mul(n));
  c.assign(mix(c, cl, body.mul(mix(0.95, 0.9, n)).mul(sub(1, disc.mul(n.oneMinus()).mul(0.8)))));

  // The hole stays a hole, whatever drifts across it
  c.assign(mix(c, vec3(0.004, 0.004, 0.014).add(color('#B9BEFF').mul(U.flash).mul(0.1)), smoothstep(0.63, 0.6, r).mul(front).mul(n).mul(0.94)));

  // Towering cloud banks along the horizon
  const az = atan(d.x, d.z.negate()).mul(0.4775), bank = N(vec2(az, float(0.2).add(U.time.mul(0.0006)))).b.mul(0.17).add(N(vec2(az.mul(3), 0.61)).b.mul(0.07)).add(N(vec2(az.mul(7), h.mul(2.2))).r.mul(0.05)).sub(0.035);
  const inBank = smoothstep(0.0, 0.028, bank.sub(h)), shade = N(vec2(az.mul(3.0), h.mul(2.6).add(0.13))).b;
  c.assign(mix(c, mix(mix(two(P.cloudShade, n), two(P.horizon, n), 0.45), two(P.cloud, n).mul(mix(1.04, 1.3, n)), saturate(shade.mul(1.25).add(h.mul(2)).sub(0.12))), inBank.mul(mix(0.82, 0.5, n))));

  // Mountains, three veils deep
  for (const [i, k, tall, haze] of [[0, 2, 0.115, 0.62], [1, 3, 0.075, 0.4], [2, 5, 0.04, 0.2]]) {
    const ridge = abs(N(vec2(az.mul(k), 0.13 + i * 0.27)).r.sub(0.5)).mul(-1.7).add(1).mul(N(vec2(az.mul(k * 3), 0.77 - i * 0.2)).g.mul(0.35).add(0.8)).mul(tall).sub(0.022);
    const rock = mix(color('#4E86A8'), color('#0A0A16'), n);
    c.assign(mix(c, mix(rock, air(vec3(d.x, 0.02, d.z).normalize(), n), haze), smoothstep(-0.0016, 0.0016, ridge.sub(h))));
  }
  return c;
}

/** Fog that takes the colour of the sky behind it and thickens low down. */
export function skyFog(q) {
  const v = positionWorld.sub(cameraPosition), dist = length(v), d = v.div(dist);
  const flatD = normalize(vec3(d.x, max(d.y, 0.0).mul(0.6).add(0.015), d.z));
  const c = mix(air(flatD, U.night), dn(P.fogNear[0], P.fogNear[1]), 0.34).add(color('#8890FF').mul(U.flash).mul(0.12));
  const far = q.view;
  const depth = oneMinus(exp(dist.div(far * 0.62).pow(2.1).negate()));
  const low = saturate(positionWorld.y.add(3).negate().mul(dn(0.055, 0.06))).mul(smoothstep(8, 60, dist));
  const reach = smoothstep(far * 0.8, far * 0.985, dist);
  return fog(c, clamp(max(max(depth.mul(dn(0.9, 0.96)), low), reach), 0, 1));
}

export class Sky {
  constructor(noise, q) {
    this.noise = noise; this.targets = [];
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
    m.positionNode = positionLocal;
    m.colorNode = Fn(() => vec4(skyColor(normalize(positionWorld.sub(cameraPosition)), noise, U.night, q.richSky), 1))();
    this.mesh = new Mesh(new SphereGeometry(1, 48, 24), m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  follow(camera) { this.mesh.position.copy(camera.position); this.mesh.scale.setScalar(camera.far * 0.9); }

  dispose() { for (const t of this.targets) t.dispose(); this.targets = []; }

  /** Bake both skies once, so lighting can slide between them while the mode changes. */
  async bakeEnvironment(renderer) {
    const gen = new PMREMGenerator(renderer), out = [];
    for (const n of [0, 1]) {
      const m = new MeshBasicNodeMaterial({ side: BackSide, fog: false }), d = normalize(positionLocal);
      const ground = n ? color(P.ambientGround[1]) : color(P.ambientGround[0]).mul(0.7);
      m.colorNode = Fn(() => vec4(mix(ground, clamp(skyColor(normalize(vec3(d.x, max(d.y, 0.002), d.z)), this.noise, float(n), false), 0, 6), smoothstep(-0.08, 0.02, d.y)), 1))();
      const s = new Scene(); s.add(new Mesh(new SphereGeometry(10, 32, 16), m));
      const rt = gen.fromScene(s, 0.01, 0.1, 30); this.targets.push(rt); out.push(rt.texture); m.dispose(); s.children[0].geometry.dispose();
    }
    gen.dispose();
    return mix(pmremTexture(out[0]), pmremTexture(out[1]), U.night);
  }
}

const A = new Color(), B = new Color();
export const lerpPair = (p, t, out) => out.copy(A.set(p[0]).lerp(B.set(p[1]), t));
export const SUN_DAY = new Vector3(0.5, 0.42, -0.76).normalize(), SUN_NIGHT = new Vector3(0.2, 0.235, -0.95).normalize();
