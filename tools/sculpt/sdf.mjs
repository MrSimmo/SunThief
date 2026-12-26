// Signed-distance sculpting: primitives, smooth blending, and a surface-nets mesher.
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const ellipsoid = (c, r) => (x, y, z) => {
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  const k0 = len(px / r[0], py / r[1], pz / r[2]);
  const k1 = len(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2]));
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** Tapered capsule from a (radius ra) to b (radius rb). */
export const cone = (a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], bb = bx * bx + by * by + bz * bz;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const h = clamp((px * bx + py * by + pz * bz) / bb, 0, 1);
    return len(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
  };
};
/** Rounded box. `rot` is an XYZ Euler rotation in radians. */
export const box = (c, half, round = 0.02, rot = [0, 0, 0]) => {
  const [cx, sx] = [Math.cos(rot[0]), Math.sin(rot[0])], [cy, sy] = [Math.cos(rot[1]), Math.sin(rot[1])], [cz, sz] = [Math.cos(rot[2]), Math.sin(rot[2])];
  const hx = half[0] - round, hy = half[1] - round, hz = half[2] - round;
  return (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2], t;
    t = cz * px + sz * py; py = -sz * px + cz * py; px = t;
    t = cy * px - sy * pz; pz = sy * px + cy * pz; px = t;
    t = cx * py + sx * pz; pz = -sx * py + cx * pz; py = t;
    const qx = Math.abs(px) - hx, qy = Math.abs(py) - hy, qz = Math.abs(pz) - hz;
    return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
  };
};
/** Ring in the plane facing `axis` ('x' | 'y' | 'z'). */
export const torus = (c, R, r, axis = 'y') => (x, y, z) => {
  const p = [x - c[0], y - c[1], z - c[2]];
  const [u, v, w] = axis === 'y' ? [p[0], p[2], p[1]] : axis === 'z' ? [p[0], p[1], p[2]] : [p[1], p[2], p[0]];
  return Math.hypot(Math.hypot(u, v) - R, w) - r;
};
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);

// Value noise and cell noise for rock surfaces.
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), s = (t) => t * t * (3 - 2 * t);
  const u = s(x - ix), v = s(y - iy), w = s(z - iz), m = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => hash(ix + i, iy + j, iz + k);
  return m(m(m(c(0, 0, 0), c(1, 0, 0), u), m(c(0, 1, 0), c(1, 1, 0), u), v), m(m(c(0, 0, 1), c(1, 0, 1), u), m(c(0, 1, 1), c(1, 1, 1), u), v), w);
};
export const fbm = (x, y, z, o = 4) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.9; a *= 0.5; } return s; };
/** Distance to the border between two cells: near zero along cracks. */
export const cells = (x, y, z) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let f1 = 9, f2 = 9, id = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const a = ix + i, b = iy + j, c = iz + k;
    const d = len(a + hash(a, b, c) - x, b + hash(a + 57, b, c) - y, c + hash(a, b + 91, c) - z);
    if (d < f1) { f2 = f1; f1 = d; id = hash(a, b + 7, c + 13); } else if (d < f2) f2 = d;
  }
  return { edge: f2 - f1, id };
};

/** Naive surface nets. Returns shared vertices with gradient normals, wound outwards. */
export function mesh(field, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const at = (i, j, k) => i + nx * (j + ny * k), f = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[at(i, j, k)] = field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of edges) {
      const p = corner[a], q = corner[b], fa = f[at(i + p[0], j + p[1], k + p[2])], fb = f[at(i + q[0], j + q[1], k + q[2])];
      if ((fa < 0) === (fb < 0)) continue;
      const t = fa / (fa - fb); x += p[0] + (q[0] - p[0]) * t; y += p[1] + (q[1] - p[1]) * t; z += p[2] + (q[2] - p[2]) * t; n++;
    }
    if (!n) continue;
    vid[at(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[at(i, j, k)] < 0;
    if (s !== f[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
    if (s !== f[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
    if (s !== f[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
  }
  const nrm = new Float32Array(pos.length), ao = new Float32Array(pos.length / 3), e = h * 0.5;
  for (let v = 0; v < pos.length; v += 3) {
    let [x, y, z] = [pos[v], pos[v + 1], pos[v + 2]];
    let gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e);
    const l = len(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    const d = field(x, y, z); pos[v] = x -= gx * d * 0.9; pos[v + 1] = y -= gy * d * 0.9; pos[v + 2] = z -= gz * d * 0.9;
    nrm[v] = gx; nrm[v + 1] = gy; nrm[v + 2] = gz;
    let occ = 0, w = 1; // occlusion: how much closer the surface is than open space would be
    for (let s = 1; s <= 5; s++) { const r = s * h * 2.6; occ += w * Math.max(0, r - field(x + gx * r, y + gy * r, z + gz * r)) / r; w *= 0.7; }
    ao[v / 3] = clamp(1 - occ * 0.42, 0, 1);
  }
  return { pos: new Float32Array(pos), nrm, ao, idx: new Uint32Array(idx) };
}

/** A sculpt made of tagged primitives. Later primitives blend into earlier ones with their own radius. */
export class Sculpt {
  constructor() { this.parts = []; }
  add(sdf, { k = 0.02, ...tag } = {}) { this.parts.push({ sdf, k, ...tag }); return this; }
  /** Add mirrored copies across x. `make(side)` returns [sdf, tag]. */
  pair(make) { for (const s of [-1, 1]) { const [sdf, tag] = make(s); this.add(sdf, tag); } return this; }
  field = (x, y, z) => {
    let d = 1e9;
    for (const p of this.parts) {
      const v = p.sdf(x, y, z);
      d = p.cut ? smax(d, -v, p.k) : d > 1e8 ? v : smin(d, v, p.k);
    }
    return d;
  };
}
