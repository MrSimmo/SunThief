import { BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { makeRng } from '../core/rng.js';
import { LAYER } from './textures.js';

export const ALWAYS = 0.5, DAY = 0, NIGHT = 1;
const TAU = Math.PI * 2, UVS = 1 / 3;   // one texture tile covers 3 m
const v = new Vector3(), v2 = new Vector3(), q = new Quaternion(), e = new Euler(), m4 = new Matrix4(), one = new Vector3(1, 1, 1);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

class Buf {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.data = []; this.stem = []; this.idx = []; }
  get n() { return this.pos.length / 3; }
}

/** Builds the geometry of one prefab. Everything is merged into a stone part and a leaf part. */
export class Kit {
  constructor(seed, detail = 1) {
    this.r = makeRng(seed); this.detail = detail;
    this.s = new Buf(); this.l = new Buf(); this.torches = []; this.flames = []; this.figures = [];
    this.stack = [new Matrix4()];
    this.moss = 0; this.shade = 1;
  }
  get m() { return this.stack[this.stack.length - 1]; }
  /** Run `fn` inside a local frame. */
  at(x, y, z, fn, ry = 0, rx = 0, rz = 0, s = 1) {
    m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), v2.set(s, s, s));
    this.stack.push(new Matrix4().multiplyMatrices(this.m, m4)); fn(this); this.stack.pop();
    return this;
  }

  /**
   * A hand-hewn block: 24 vertices, face normals, rounded bevels, uneven corners.
   * at = centre, or base with `base:true`.
   */
  block(w, h, d, o = {}) {
    const { x = 0, y = 0, z = 0, base = false, rx = 0, ry = 0, rz = 0, layer = 'slab', bevel = Math.min(0.05, Math.min(w, h, d) * 0.16), rough = 0.018, tint = 0.1, moss = this.moss, mode = ALWAYS, warm = 0, uvs = UVS, skip = '', aoLow = 0.72, dark = 1 } = o;
    const r = this.r, b = this.s, m = this.m, hx = w / 2, hy = h / 2, hz = d / 2;
    const c = [];
    for (let i = 0; i < 8; i++) c.push([r.range(-rough, rough), r.range(-rough, rough), r.range(-rough, rough), r() < 0.07 ? r.range(1.8, 3.4) : r.range(0.75, 1.35)]);
    q.setFromEuler(e.set(rx, ry, rz)); m4.compose(v.set(x, base ? y + hy : y, z), q, one).premultiply(m);
    const M = m4.clone(), t = dark * (1 - r() * tint * 2), warmth = r.range(-0.5, 0.5) * tint + warm;
    const rgb = [clamp01(0.92 * t + warmth * 0.5), clamp01(0.92 * t), clamp01(0.92 * t - warmth * 0.6)];
    const ou = r() * 4, ov = r() * 4, start = b.n, L = LAYER[layer];
    const p = new Vector3(), nn = new Vector3();
    // axis of the face normal, for each corner: three vertices per corner
    for (let i = 0; i < 8; i++) {
      const sx = i & 1 ? 1 : -1, sy = i & 2 ? 1 : -1, sz = i & 4 ? 1 : -1, k = c[i], be = Math.min(bevel * k[3], Math.min(hx, hy, hz) * 0.8);
      for (let a = 0; a < 3; a++) {
        const ix = sx * (hx - (a === 0 ? 0 : be)) + k[0], iy = sy * (hy - (a === 1 ? 0 : be)) + k[1], iz = sz * (hz - (a === 2 ? 0 : be)) + k[2];
        p.set(ix, iy, iz).applyMatrix4(M); nn.set(a === 0 ? sx : 0, a === 1 ? sy : 0, a === 2 ? sz : 0).transformDirection(M);
        b.pos.push(p.x, p.y, p.z); b.nrm.push(nn.x, nn.y, nn.z);
        const [u0, v0] = a === 0 ? [iz * sx, iy] : a === 1 ? [ix, iz] : [-ix * sz, iy];
        b.uv.push(u0 * uvs + ou, v0 * uvs + ov);
        const ao = (sy < 0 && a !== 1 ? aoLow : 1) * this.shade;
        b.col.push(rgb[0], rgb[1], rgb[2], ao);
        b.data.push(L / 255, moss, 0, mode);
      }
    }
    const V = (i, a) => start + i * 3 + a, I = b.idx;
    const face = (a0, a1, a2, a3, a) => { I.push(V(a0, a), V(a1, a), V(a2, a), V(a0, a), V(a2, a), V(a3, a)); };
    if (!skip.includes('x')) face(1, 3, 7, 5, 0); if (!skip.includes('X')) face(0, 4, 6, 2, 0);
    if (!skip.includes('t')) face(2, 6, 7, 3, 1); if (!skip.includes('b')) face(0, 1, 5, 4, 1);
    if (!skip.includes('z')) face(4, 5, 7, 6, 2); if (!skip.includes('Z')) face(0, 2, 3, 1, 2);
    // bevels: [corner, corner, axisA, axisB]
    const strip = (i, j, a, c2, f) => { if (f) I.push(V(i, a), V(j, a), V(j, c2), V(i, a), V(j, c2), V(i, c2)); else I.push(V(i, a), V(j, c2), V(j, a), V(i, a), V(i, c2), V(j, c2)); };
    for (const [i, j, a, c2] of [[2, 3, 1, 2], [6, 7, 1, 2], [0, 1, 1, 2], [4, 5, 1, 2], [0, 2, 0, 2], [1, 3, 0, 2], [4, 6, 0, 2], [5, 7, 0, 2], [0, 4, 0, 1], [1, 5, 0, 1], [2, 6, 0, 1], [3, 7, 0, 1]]) {
      const s = (k) => (i & k ? 1 : -1), along = i ^ j;
      const na = [0, 0, 0], nb = [0, 0, 0]; na[a] = s(1 << a); nb[c2] = s(1 << c2);
      const dir = [0, 0, 0]; dir[along === 1 ? 0 : along === 2 ? 1 : 2] = 1;
      const cr = [dir[1] * (nb[2] - na[2]) - dir[2] * (nb[1] - na[1]), dir[2] * (nb[0] - na[0]) - dir[0] * (nb[2] - na[2]), dir[0] * (nb[1] - na[1]) - dir[1] * (nb[0] - na[0])];
      strip(i, j, a, c2, cr[0] * (na[0] + nb[0]) + cr[1] * (na[1] + nb[1]) + cr[2] * (na[2] + nb[2]) > 0);
    }
    for (let i = 0; i < 8; i++) { const odd = ((i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1)) % 2; if (odd) I.push(V(i, 0), V(i, 1), V(i, 2)); else I.push(V(i, 0), V(i, 2), V(i, 1)); }
    return this;
  }

  /** A wall of separate stones, `w` along x, facing -z. Gaps and missing stones optional. */
  wall(w, h, o = {}) {
    const { course = 0.55, depth = 0.5, layer = 'slab', broken = 0, moss = this.moss, lean = 0, long = 1.3 } = o, r = this.r;
    const rows = Math.max(1, Math.round(h / course)), ch = h / rows;
    for (let i = 0; i < rows; i++) {
      let x = -w / 2;
      while (x < w / 2 - 0.05) {
        let bw = Math.min(w / 2 - x, long * r.range(0.55, 1.35)); if (w / 2 - x - bw < 0.35) bw = w / 2 - x;
        const high = i / rows;
        if (!(broken && r() < broken * high * high * 1.6)) this.block(bw - 0.012, ch - 0.012, depth * r.range(0.9, 1.08), { x: x + bw / 2, y: i * ch, z: lean * i * ch, base: true, layer, moss: clamp01(moss + high * 0.25), ry: r.range(-0.012, 0.012), aoLow: i ? 0.86 : 0.5 });
        x += bw;
      }
    }
    return this;
  }

  /** Turned shape around y. profile = [[radius, y], ...] from bottom to top. */
  lathe(profile, sides, o = {}) {
    const { x = 0, y = 0, z = 0, layer = 'slab', moss = this.moss, mode = ALWAYS, tint = 0, flute = 0, rx = 0, rz = 0, ry = 0, jag = 0, warm = 0 } = o, b = this.s, r = this.r;
    sides = Math.max(6, Math.round(sides * (this.detail < 0.7 ? 0.6 : 1)));
    m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one).premultiply(this.m); const M = m4.clone(), p = new Vector3(), nn = new Vector3();
    const t = 0.92 - r() * tint, start = b.n, ou = r() * 3; let run = r() * 3;
    const top = profile.length - 1;
    for (let i = 0; i <= top; i++) {
      const [ra, py] = profile[i], prev = profile[Math.max(0, i - 1)], next = profile[Math.min(top, i + 1)];
      if (i) run += Math.hypot(ra - prev[0], py - prev[1]) * UVS;
      const dy = next[1] - prev[1], dr = next[0] - prev[0], l = Math.hypot(dy, dr) || 1;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU, k = 1 + flute * Math.cos(a * 14) + (jag && i >= top - 1 ? 0 : 0), jy = jag && i >= top - 1 ? Math.sin(a * 3 + ou) * jag + Math.sin(a * 7 + 1) * jag * 0.5 : 0;
        p.set(Math.cos(a) * ra * k, py + jy, Math.sin(a) * ra * k).applyMatrix4(M);
        nn.set(Math.cos(a) * (dy / l), -dr / l, Math.sin(a) * (dy / l)).transformDirection(M);
        b.pos.push(p.x, p.y, p.z); b.nrm.push(nn.x, nn.y, nn.z);
        const reps = Math.max(1, Math.round(TAU * Math.max(0.3, profile[0][0]) * UVS));
        b.uv.push((s / sides) * reps + ou, run);
        b.col.push(clamp01(t + warm * 0.4), t, clamp01(t - warm * 0.4), (0.7 + 0.3 * Math.min(1, py / 1.2)) * this.shade); b.data.push(LAYER[layer] / 255, moss, 0, mode);
      }
    }
    const w = sides + 1;
    for (let i = 0; i < top; i++) for (let s = 0; s < sides; s++) { const a = start + i * w + s, c = a + w; b.idx.push(a, c, a + 1, a + 1, c, c + 1); }
    return this;
  }

  /** A bent, tapering tube: trunks, roots, vines, ropes. */
  tube(points, radii, sides, o = {}) {
    const { layer = 'wood', moss = this.moss, mode = ALWAYS, tint = 0.1, knob = 0.12 } = o, b = this.s, r = this.r;
    sides = Math.max(4, Math.round(sides * (this.detail < 0.7 ? 0.7 : 1)));
    const P0 = points.map((p) => new Vector3(...p)), start = b.n, t = 0.92 - r() * tint, up = new Vector3(0.31, 0.9, 0.29).normalize(), p = new Vector3(), nn = new Vector3(), side = new Vector3(), bin = new Vector3(), dir = new Vector3();
    let run = 0; const seed = r() * 9;
    P0.forEach((c, i) => {
      dir.subVectors(P0[Math.min(P0.length - 1, i + 1)], P0[Math.max(0, i - 1)]).normalize();
      side.crossVectors(up, dir).normalize(); bin.crossVectors(dir, side);
      if (i) run += c.distanceTo(P0[i - 1]) * UVS;
      const ra = Array.isArray(radii) ? radii[Math.min(i, radii.length - 1)] : radii;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU, k = ra * (1 + knob * Math.sin(a * 3 + seed + i) + knob * 0.6 * Math.sin(a * 5 - i * 1.7));
        nn.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(bin, Math.sin(a));
        p.copy(c).addScaledVector(nn, k).applyMatrix4(this.m); nn.transformDirection(this.m);
        b.pos.push(p.x, p.y, p.z); b.nrm.push(nn.x, nn.y, nn.z); b.uv.push((s / sides) * Math.max(1, Math.round(TAU * ra * UVS * 1.4)), run);
        b.col.push(t, t, t, 0.92 * this.shade); b.data.push(LAYER[layer] / 255, moss, 0, mode);
      }
    });
    const w = sides + 1;
    for (let i = 0; i < P0.length - 1; i++) for (let s = 0; s < sides; s++) { const a = start + i * w + s, c = a + w; b.idx.push(a, a + 1, c, a + 1, c + 1, c); }
    return this;
  }

  /** A gently uneven patch of ground in the xz plane. */
  ground(w, d, o = {}) {
    const { x = 0, y = 0, z = 0, nx = 6, nz = 6, amp = 0.2, layer = 'soil', moss = 0.7, edge = null, shade = 1 } = o, b = this.s, start = b.n, p = new Vector3(), nn = new Vector3(), s1 = this.r() * 6;
    const f = (a, c) => (Math.sin(a * 0.9 + s1) * Math.cos(c * 0.7 - s1) + Math.sin(a * 2.1 - c * 1.3 + s1) * 0.4) * amp + (edge ? edge(a, c) : 0);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const px = x - w / 2 + (w * i) / nx, pz = z - d / 2 + (d * j) / nz, wrap = Math.sin((j / nz) * Math.PI); // flat at the ends, so neighbours meet
      const h = f(px, pz) * wrap;
      p.set(px, y + h, pz).applyMatrix4(this.m); nn.set(-(f(px + 0.2, pz) - f(px - 0.2, pz)) * 2.5 * wrap, 1, -(f(px, pz + 0.2) - f(px, pz - 0.2)) * 2.5 * wrap).normalize().transformDirection(this.m);
      b.pos.push(p.x, p.y, p.z); b.nrm.push(nn.x, nn.y, nn.z); b.uv.push(px * UVS, pz * UVS); b.col.push(0.95, 0.95, 0.95, shade * this.shade); b.data.push(LAYER[layer] / 255, moss, 0, ALWAYS);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = start + j * (nx + 1) + i, c = a + nx + 1; b.idx.push(a, c, a + 1, a + 1, c, c + 1); }
    return this;
  }

  // ---- growth ----
  /** One curved leaf from `stem` along `dir`. */
  leaf(stem, dir, len, wid, o = {}) {
    const { hue = this.r(), kind = 0, sway = 0.5, shade = 1, thin = 0.8, droop = 0.35, n = null, stay = 0.3 } = o, b = this.l, start = b.n;
    const d = v.set(...dir).normalize().clone(), side = new Vector3().crossVectors(d, v2.set(0.13, 1, 0.07)).normalize(), up = new Vector3().crossVectors(side, d).normalize(), base = new Vector3(...stem).applyMatrix4(this.m), p = new Vector3(), nn = new Vector3(), ph = this.r(), vig = this.r() < stay ? 1 : this.r() * 0.9;
    const N = n ? new Vector3(...n).normalize() : up;
    // five points: base, two shoulders, tip, and a raised midrib
    for (const [u, w, h, tip] of [[0, 0, 0, 0], [0.45, 0.5, 0.06, 0.4], [0.42, 0, -0.05, 0.3], [0.45, -0.5, 0.06, 0.4], [1, 0, 0, 1]]) {
      p.set(...stem).addScaledVector(d, len * u).addScaledVector(side, wid * w).addScaledVector(up, len * h); p.y -= droop * len * u * u;
      p.applyMatrix4(this.m); nn.copy(N).addScaledVector(side, w * 0.5).normalize().transformDirection(this.m);
      b.pos.push(p.x, p.y, p.z); b.nrm.push(nn.x, nn.y, nn.z); b.col.push(hue, tip, shade * (0.6 + 0.4 * u) * this.shade, thin); b.data.push(ph, sway, kind, vig); b.stem.push(base.x, base.y, base.z);
    }
    b.idx.push(start, start + 1, start + 2, start, start + 2, start + 3, start + 1, start + 4, start + 2, start + 2, start + 4, start + 3);
    return this;
  }
  grass(x, y, z, n = 7, h = 0.4, o = {}) {
    const r = this.r;
    for (let i = 0; i < n * Math.max(0.5, this.detail); i++) { const a = r() * TAU; this.leaf([x + r.range(-0.12, 0.12), y, z + r.range(-0.12, 0.12)], [Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45], h * r.range(0.6, 1.25), h * 0.12, { hue: r.range(0.4, 1), sway: 0.8, droop: 0.5, n: [0, 1, 0], ...o }); }
    return this;
  }
  fern(x, y, z, size = 0.9, fronds = 9) {
    const r = this.r, leaflets = this.detail < 0.7 ? 5 : 9;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * TAU + r() * 0.5, L = size * r.range(0.75, 1.15), lift = r.range(0.7, 1.15), hue = r.range(0.1, 0.75);
      for (let i = 1; i <= leaflets; i++) {
        const u = i / leaflets, px = x + Math.cos(a) * L * u, pz = z + Math.sin(a) * L * u, py = y + lift * L * (u - u * u * 0.95) + 0.03, w = Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.08)) * L * 0.34;
        for (const s of [-1, 1]) this.leaf([px, py, pz], [Math.cos(a + s * 1.15), 0.12, Math.sin(a + s * 1.15)], w, w * 0.34, { hue, sway: 0.35 + u * 0.4, shade: 0.55 + 0.45 * u, droop: 0.3, n: [Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25] });
      }
    }
    return this;
  }
  /** Big paddle leaves. */
  broad(x, y, z, size = 1.2, n = 6) {
    const r = this.r;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r(), l = size * r.range(0.7, 1.15); this.leaf([x, y, z], [Math.cos(a) * 0.8, 1, Math.sin(a) * 0.8], l, l * 0.42, { hue: r.range(0.2, 0.8), sway: 0.4, droop: 0.75, n: [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4] }); }
    return this;
  }
  flower(x, y, z, size = 0.16, hue = this.r()) {
    const r = this.r, h = size * r.range(1.6, 3);
    this.leaf([x, y, z], [0.05, 1, 0.05], h, 0.02, { hue: 0.4, droop: 0, sway: 0.5 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; this.leaf([x, y + h, z], [Math.cos(a), 0.55, Math.sin(a)], size, size * 0.6, { hue, kind: 1, sway: 0.3, droop: 0.2, thin: 1, n: [0, 1, 0] }); }
    return this;
  }
  /** Leafy blob with outward normals: hedges and tree crowns. */
  crown(x, y, z, rx, ry, rz, n, o = {}) {
    const { size = 0.55, bloom = 0, sway = 0.3, hue = null } = o, r = this.r, h0 = hue ?? r.range(0.25, 0.75);
    // Twigs hold the shape when the leaves are gone
    for (let i = 0; i < Math.min(9, n / 26); i++) { const a = r() * TAU, l = r.range(0.6, 1), h = r.range(-0.1, 0.9), ex = x + Math.cos(a) * rx * l, ez = z + Math.sin(a) * rz * l, ey = y + ry * h; this.tube([[x, y - ry * 0.5, z], [(x + ex) / 2 + r.range(-0.2, 0.2), (y + ey) / 2 + r.range(0, 0.2), (z + ez) / 2], [ex, ey, ez]], [0.035 * rx + 0.012, 0.02 * rx + 0.008, 0.004], 4, { moss: 0.1, knob: 0 }); }
    n *= 1.9;
    for (let i = 0; i < n * this.detail; i++) {
      const a = r() * TAU, c = r.range(-0.7, 1), s = Math.sqrt(1 - c * c), k = Math.cbrt(r.range(0.35, 1)), nx = Math.cos(a) * s, ny = c, nz = Math.sin(a) * s;
      const isBloom = r() < bloom, sz = size * r.range(0.75, 1.45) * (isBloom ? 0.6 : 1);
      this.leaf([x + nx * rx * k, y + ny * ry * k, z + nz * rz * k], [nx + r.range(-0.6, 0.6), ny * 0.5 + r.range(-0.35, 0.5), nz + r.range(-0.6, 0.6)], sz, sz * 0.5, { hue: isBloom ? r() * 0.35 : clamp01(h0 + r.range(-0.2, 0.2) + ny * 0.2), kind: isBloom ? 1 : 0, sway, stay: 0, shade: 0.42 + 0.58 * clamp01((k - 0.6) * 1.6 + ny * 0.45), n: [nx, ny + 0.35, nz] });
    }
    return this;
  }
  /** Ivy that hangs from (x, y) down a wall facing -z. */
  ivy(x, y, z, w, drop, n = 40) {
    const r = this.r;
    for (let i = 0; i < n * this.detail; i++) { const u = r.range(-0.5, 0.5), k = r() * r(), dy = drop * k * (1 - Math.abs(u) * 0.9) * r.range(0.6, 1.3), s = r.range(0.14, 0.28); this.leaf([x + u * w, y - dy, z - r() * 0.07], [r.range(-0.6, 0.6), -0.8, -0.55], s, s * 0.8, { hue: r.range(0.05, 0.55), sway: 0.15, droop: 0.2, shade: 0.65 + 0.35 * r(), n: [r.range(-0.3, 0.3), 0.35, -1] }); }
    return this;
  }
  vine(x, y, z, len, leaves = 10) {
    const r = this.r, pts = []; const sx = r.range(-0.2, 0.2), sz = r.range(-0.2, 0.2);
    for (let i = 0; i <= 5; i++) pts.push([x + Math.sin(i * 1.1) * sx, y - (len * i) / 5, z + Math.cos(i * 1.3) * sz]);
    this.tube(pts, [0.035, 0.03, 0.028, 0.022, 0.018, 0.008], 5, { moss: 0.5, knob: 0 });
    for (let i = 0; i < leaves * this.detail; i++) { const u = r(), k = Math.min(4, Math.floor(u * 5)), f = u * 5 - k, a = r() * TAU, s = r.range(0.14, 0.26); this.leaf([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f, pts[k][2]], [Math.cos(a), -0.4, Math.sin(a)], s, s * 0.55, { sway: 0.5, hue: r.range(0.2, 0.8) }); }
    return this;
  }
  /** A tree with roots, limbs and layered crowns. */
  tree(x, y, z, h = 7, o = {}) {
    const { lean = [0, 0], girth = 0.42, crown = 2.6, leaves = 420, bloom = 0, limbs = 4, hue = null, size = 0.55 } = o, r = this.r;
    const top = [x + lean[0], y + h, z + lean[1]], mid = [x + lean[0] * 0.35 + r.range(-0.3, 0.3), y + h * 0.5, z + lean[1] * 0.35 + r.range(-0.3, 0.3)];
    this.tube([[x, y - 0.4, z], [x, y + 0.5, z], mid, top], [girth * 1.7, girth * 1.05, girth * 0.72, girth * 0.4], 9, { moss: 0.45 });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + r(), l = Math.min(3.1, girth * r.range(2.4, 4)); this.tube([[x + Math.cos(a) * girth * 0.5, y + girth * 1.3, z + Math.sin(a) * girth * 0.5], [x + Math.cos(a) * l * 0.5, y + girth * 0.4, z + Math.sin(a) * l * 0.5], [x + Math.cos(a) * l, y - 0.25, z + Math.sin(a) * l]], [girth * 0.55, girth * 0.4, girth * 0.15], 6, { moss: 0.6 }); }
    const per = leaves / (limbs + 1);
    this.crown(top[0], top[1] + crown * 0.25, top[2], crown * 0.85, crown * 0.6, crown * 0.85, per * 1.4, { bloom, hue, size });
    for (let i = 0; i < limbs; i++) {
      const a = (i / limbs) * TAU + r(), L = crown * r.range(0.8, 1.15), sy = y + h * r.range(0.55, 0.85), t = (sy - y) / h, sx = x + lean[0] * t, sz = z + lean[1] * t, ex = sx + Math.cos(a) * L, ez = sz + Math.sin(a) * L, ey = sy + h * 0.16;
      this.tube([[sx, sy, sz], [(sx + ex) / 2, sy + h * 0.05, (sz + ez) / 2], [ex, ey, ez]], [girth * 0.42, girth * 0.28, girth * 0.12], 6, { moss: 0.3 });
      this.crown(ex, ey + 0.2, ez, crown * 0.62, crown * 0.42, crown * 0.62, per, { bloom, hue, size });
    }
    return this;
  }

  // ---- props ----
  /** Iron or stone bowl on a stand, with a flame. */
  torch(x, y, z, size = 1, o = {}) {
    if (o.stand) this.lathe([[0.16, 0], [0.1, 0.12], [0.07, 0.9], [0.1, 1.1], [0.28, 1.25], [0.32, 1.42], [0.24, 1.42]].map(([a, b]) => [a * size, b * size]), 10, { x, y, z, layer: 'gold', tint: 0.2 });
    const top = o.stand ? y + 1.4 * size : y;
    this.flames.push(this.#world(x, top - 0.08 * size, z, size));
    const p = new Vector3(x, top + 0.45 * size, z).applyMatrix4(this.m);
    this.torches.push({ x: p.x, y: p.y, z: p.z, power: o.power ?? size });
    return this;
  }
  #world(x, y, z, s) { return new Matrix4().multiplyMatrices(this.m, new Matrix4().compose(new Vector3(x, y, z), new Quaternion(), new Vector3(s, s, s))); }
  /** Place a sculpted figure. Drawn separately because it has its own material. */
  figure(name, x, y, z, s = 1, ry = 0, rx = 0, rz = 0, watch = false) {
    this.figures.push({ name, watch, matrix: new Matrix4().multiplyMatrices(this.m, new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(s, s, s))) });
    return this;
  }
  /** Upright spike with a glint, night only by default. */
  spike(x, y, z, h = 0.6, o = {}) { return this.lathe([[0.075, 0], [0.05, h * 0.4], [0.004, h]], 7, { x, y, z, layer: 'gold', mode: NIGHT, tint: 0.5, rx: o.rx ?? 0, rz: o.rz ?? 0, moss: 0 }); }

  /** Light every stone vertex from the torches placed so far. */
  #light() {
    const { pos, nrm, data } = this.s;
    if (!this.torches.length) return;
    for (let i = 0; i < pos.length / 3; i++) {
      let g = 0;
      for (const t of this.torches) { const dx = t.x - pos[i * 3], dy = t.y - pos[i * 3 + 1], dz = t.z - pos[i * 3 + 2], d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1; const nl = (dx * nrm[i * 3] + dy * nrm[i * 3 + 1] + dz * nrm[i * 3 + 2]) / d; g += (t.power * Math.max(0, nl * 0.75 + 0.25)) / (1 + d2 * 0.42); }
      data[i * 4 + 2] = Math.min(0.94, Math.sqrt(g) * 0.85); // 1 is kept for signs
    }
  }

  finish() {
    this.#light();
    const u8 = (a, n) => new BufferAttribute(Uint8Array.from(a, (x) => Math.round(clamp01(x) * 255)), n, true);
    const geo = (b, leafy) => {
      if (!b.idx.length) return null;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nrm), 3));
      if (leafy) g.setAttribute('stem', new BufferAttribute(new Float32Array(b.stem), 3)); else g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
      g.setAttribute('color', u8(b.col, 4)); g.setAttribute('data', u8(b.data, 4));
      g.setIndex(new BufferAttribute(b.n < 65536 ? new Uint16Array(b.idx) : new Uint32Array(b.idx), 1));
      return g;
    };
    return { stone: geo(this.s, false), leaves: geo(this.l, true), flames: this.flames, torches: this.torches, figures: this.figures };
  }
}
