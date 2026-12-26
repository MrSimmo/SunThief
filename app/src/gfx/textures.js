import {
  DataArrayTexture, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshBasicNodeMaterial, NoColorSpace, QuadMesh,
  RGBAFormat, RenderTarget, RepeatWrapping, SRGBColorSpace, UnsignedByteType,
} from 'three/webgpu';
import {
  Fn, abs, atan, clamp, cos, dot, float, floor, fract, length, max, min, mix, mod, normalize, pow, select, sin, step, sub, texture, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { hash12, hash22, smoothstep } from './shared.js';

// Surfaces are painted on the GPU at start-up and packed into two texture arrays:
//   albedo.rgb + special mask (inlay, pigment), and normal.xy + roughness + occlusion.
export const LAYER = { slab: 0, ashlar: 1, relief: 2, rock: 3, soil: 4, wood: 5, gold: 6, polish: 7 };

// ---- tileable noise ----
const gnoise = Fn(([p, per]) => {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));
  const g = (x, y) => { const o = vec2(x, y); return dot(hash22(mod(i.add(o), per)).mul(2).sub(1), f.sub(o)); };
  return mix(mix(g(0, 0), g(1, 0), u.x), mix(g(0, 1), g(1, 1), u.x), u.y).mul(1.4);
}).setLayout({ name: 'gnoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'per', type: 'vec2' }] });

const fbm = Fn(([q, per]) => {
  let s = float(0), a = 0.5, f = 1;
  for (let i = 0; i < 6; i++) { s = s.add(gnoise(q.mul(f).add(i * 17), per.mul(f)).mul(a)); a *= 0.5; f *= 2; }
  return s;
}).setLayout({ name: 'fbm6', type: 'float', inputs: [{ name: 'q', type: 'vec2' }, { name: 'per', type: 'vec2' }] });

const worley = Fn(([p, per]) => {
  const i = floor(p), f = fract(p), f1 = float(9).toVar(), f2 = float(9).toVar(), id = float(0).toVar();
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
    const o = vec2(x, y), c = mod(i.add(o), per);
    const d = length(o.add(hash22(c.add(3.7))).sub(f)).toVar();
    const nearer = d.lessThan(f1);
    f2.assign(select(nearer, f1, min(f2, d)));
    id.assign(select(nearer, hash12(c.add(9.1)), id));
    f1.assign(min(f1, d));
  }
  return vec3(f1, f2, id);
}).setLayout({ name: 'worley', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }, { name: 'per', type: 'vec2' }] });

const n = (p, k) => gnoise(p.mul(k), vec2(k));
const f6 = (p, k) => fbm(p.mul(k), vec2(k));
const w = (p, k) => worley(p.mul(k), vec2(k));
const line = (d, r, s) => smoothstep(r + s, r - s, abs(d));

// ---- height fields: vec4(height, a, b, c) ----
const cracks = (p, k, width) => {
  const c = w(p.add(vec2(f6(p, 3), f6(p.add(0.37), 3)).mul(0.16)), k);
  return smoothstep(width, 0, c.y.sub(c.x)).mul(smoothstep(-0.05, 0.22, n(p, 3)));
};
const H = {
  slab: (p) => {
    const big = f6(p, 3), fine = f6(p.add(0.21), 24), pit = w(p, 30), cr = cracks(p, 3, 0.03);
    const pits = smoothstep(0.32, 0.05, pit.x).mul(smoothstep(0, 0.3, n(p.add(0.6), 7)));
    const chisel = sin(p.x.add(p.y.mul(0.35)).mul(Math.PI * 2 * 40).add(n(p, 8).mul(5))).mul(0.5).add(0.5).mul(smoothstep(-0.1, 0.35, n(p.add(0.13), 4)));
    return vec4(float(0.6).add(big.mul(0.22)).add(fine.mul(0.16)).add(chisel.mul(0.035)).sub(pits.mul(0.12)).sub(cr.mul(0.34)), cr, big, pits);
  },
  ashlar: (p) => {
    const rows = 5, y = p.y.mul(rows), r = floor(y), off = hash12(vec2(r, 3.3)), cols = 3;
    const x = p.x.mul(cols).add(off), c = floor(x), id = hash12(vec2(mod(c, cols), r.add(11)));
    const warp = f6(p, 8).mul(0.05), fx = fract(x), fy = fract(y);
    const d = min(min(fx, fx.oneMinus()).mul(rows / cols), min(fy, fy.oneMinus())).add(warp);
    const face = smoothstep(0.02, 0.1, d), cr = cracks(p, 5, 0.03);
    const slope = fx.sub(0.5).mul(id.sub(0.5)).mul(0.25);
    return vec4(face.mul(float(0.5).add(id.mul(0.2)).add(slope)).add(f6(p, 6).mul(0.16)).add(f6(p, 28).mul(0.1)).sub(cr.mul(0.16)), id, face, cr);
  },
  relief: (p) => {
    // A 3 x 3 grid of carved glyphs inside raised frames.
    const g = p.mul(3), cell = floor(g), q0 = fract(g).sub(0.5).mul(2), id = hash12(cell.add(5.3)), id2 = hash12(cell.add(21.7));
    const q = vec2(q0.x.mul(select(id2.greaterThan(0.5), 1, -1)), q0.y), ax = abs(q.x), ay = abs(q.y), box = max(ax, ay), r = length(q), a = atan(q.y, q.x);
    const S = 0.035;
    const fret = max(max(line(box.sub(0.66), 0.07, S).mul(step(-0.6, q.x.add(q.y.mul(0.2)))), line(box.sub(0.38), 0.07, S).mul(step(q.y, 0.3))), smoothstep(0.17, 0.12, box));
    const sun = max(max(smoothstep(0.24, 0.19, r), line(r.sub(0.36), 0.045, S)), smoothstep(0.1, 0.35, cos(a.mul(12))).mul(smoothstep(0.42, 0.47, r)).mul(smoothstep(0.74, 0.68, r)));
    const stepH = floor(ax.mul(4.6)).mul(0.24).sub(0.52);
    const pyramid = smoothstep(stepH.sub(0.03), stepH.add(0.03), q.y.negate().add(0.12)).mul(smoothstep(0.74, 0.69, ax)).mul(smoothstep(0.72, 0.67, ay)).mul(line(q.y.sub(0.38), 0.03, 0.02).oneMinus());
    const eyes = max(line(length(vec2(ax.sub(0.33), q.y.sub(0.22))).sub(0.17), 0.055, S), smoothstep(0.09, 0.05, length(vec2(ax.sub(0.33), q.y.sub(0.22)))));
    const face = max(max(eyes, line(box.sub(0.68), 0.05, S)), max(line(q.y.add(0.34), 0.13, S).mul(smoothstep(0.42, 0.38, ax)).mul(step(0.25, fract(ax.mul(5).add(0.3)))), smoothstep(0.09, 0.05, ax).mul(line(q.y.sub(0.02), 0.2, S))));
    const spiral = line(fract(r.mul(2.6).sub(a.div(Math.PI * 2))).sub(0.5), 0.2, 0.08).mul(smoothstep(0.76, 0.7, r));
    const glyph = select(id.lessThan(0.22), fret, select(id.lessThan(0.44), sun, select(id.lessThan(0.62), pyramid, select(id.lessThan(0.82), face, spiral))));
    const frame = smoothstep(0.86, 0.9, box), wear = smoothstep(-0.28, 0.12, f6(p, 5));
    const cr = cracks(p, 3, 0.03);
    const h = max(glyph.mul(wear), frame);
    // The mask follows the cut edges of each glyph: that is where paint and light collect.
    const cut = glyph.mul(glyph.oneMinus()).mul(4);
    return vec4(float(0.36).add(h.mul(0.34)).add(f6(p, 10).mul(0.12)).add(f6(p, 40).mul(0.05)).sub(cr.mul(0.3)), h, cut, cr);
  },
  rock: (p) => {
    const warp = f6(p, 3), strata = f6(vec2(p.x, p.y.add(warp.mul(0.14))).mul(vec2(1, 1)), 4), ridge = abs(f6(p.add(0.4), 5)).oneMinus();
    const beds = fract(p.y.mul(7).add(warp.mul(1.6))), bed = smoothstep(0, 0.2, beds).mul(smoothstep(1, 0.85, beds)), cr = cracks(p, 4, 0.05);
    return vec4(ridge.mul(0.45).add(bed.mul(0.16)).add(strata.mul(0.25)).add(f6(p, 20).mul(0.14)).sub(cr.mul(0.25)), warp, bed, cr);
  },
  soil: (p) => {
    const a = w(p, 14), b = w(p.add(0.31), 34), peb = w(p.add(0.77), 11), mossy = smoothstep(-0.2, 0.25, n(p, 4).add(f6(p, 9).mul(0.5)));
    const clump = a.x.oneMinus().mul(0.35).add(b.x.oneMinus().mul(0.2)), stone = smoothstep(0.3, 0.12, peb.x).mul(step(0.62, peb.z)).mul(mossy.oneMinus());
    return vec4(mix(float(0.3).add(f6(p, 16).mul(0.3)), clump.add(0.12), mossy).add(stone.mul(0.25)), mossy, stone, b.x);
  },
  wood: (p) => {
    const g = f6(vec2(p.x.mul(1), p.y), 2), grain = fbm(vec2(p.x.mul(26).add(g.mul(3)), p.y.mul(3)), vec2(26, 3)), ring = sin(p.x.mul(Math.PI * 2 * 9).add(g.mul(16)));
    const split = smoothstep(0.1, 0, abs(fbm(vec2(p.x.mul(9), p.y.mul(2)), vec2(9, 2)))).mul(0.5);
    return vec4(float(0.55).add(grain.mul(0.4)).add(ring.mul(0.05)).sub(split.mul(0.35)), grain, split, ring);
  },
  gold: (p) => {
    const dent = w(p, 9), q = fract(p.mul(4)).sub(0.5).mul(2), box = max(abs(q.x), abs(q.y));
    const eng = max(line(box.sub(0.72), 0.035, 0.02), max(line(length(q).sub(0.4), 0.035, 0.02), smoothstep(0.14, 0.1, length(q))));
    return vec4(float(0.6).add(dent.x.mul(dent.x).mul(0.22)).sub(eng.mul(0.22)).add(f6(p, 18).mul(0.04)), eng, dent.x, 0);
  },
  polish: (p) => {
    const g = p.mul(2), q = fract(g).sub(0.5).mul(2), box = max(abs(q.x), abs(q.y)), r = length(q), id = hash12(floor(g).add(2.2)), a = atan(q.y, q.x);
    const grout = smoothstep(0.965, 0.985, box), cr = cracks(p, 3, 0.022);
    const inlay = max(line(box.sub(0.86), 0.022, 0.01), max(line(r.sub(0.62), 0.024, 0.01), max(line(r.sub(0.2), 0.02, 0.01), smoothstep(0.3, 0.5, cos(a.mul(8))).mul(smoothstep(0.25, 0.28, r)).mul(smoothstep(0.55, 0.52, r)).mul(smoothstep(0.05, 0.12, cos(a.mul(8)).sub(r))))));
    const worn = smoothstep(-0.3, 0.05, f6(p, 4)), kept = inlay.mul(worn).mul(grout.oneMinus());
    return vec4(float(0.62).sub(grout.mul(0.3)).sub(cr.mul(0.25)).add(f6(p, 16).mul(0.03)).sub(kept.mul(0.03)), kept, id, cr);
  },
};
const STRENGTH = { slab: 5, ashlar: 9, relief: 9, rock: 11, soil: 7, wood: 5, gold: 5, polish: 2.6 };

// ---- colour, roughness and mask from the height field ----
const V = (r, g, b) => vec3(r, g, b);
const PAINT = {
  slab: (p, h, ao) => { const t = float(0.72).add(h.z.mul(0.35)).add(f6(p, 14).mul(0.22)); return { c: V(1, 0.965, 0.91).mul(t).mul(mix(1, 0.45, h.y)).mul(mix(0.72, 1, ao)), r: float(0.82).add(f6(p, 9).mul(0.2)), m: float(0) }; },
  ashlar: (p, h, ao) => { const t = float(0.56).add(h.y.mul(0.26)).add(f6(p, 10).mul(0.26)); return { c: mix(V(0.42, 0.39, 0.35), V(1, 0.95, 0.87).mul(t), h.z).mul(mix(0.6, 1, ao)), r: float(0.88), m: float(0) }; },
  relief: (p, h, ao) => { const t = float(0.66).add(h.y.mul(0.16)).add(f6(p, 9).mul(0.24)); return { c: V(1, 0.955, 0.88).mul(t).mul(mix(0.5, 1, ao)), r: float(0.84), m: h.z.mul(smoothstep(-0.25, 0.1, f6(p.add(0.5), 6)).mul(0.6).add(0.4)) }; },
  rock: (p, h, ao) => { const t = float(0.5).add(h.z.mul(0.2)).add(h.y.mul(0.35)).add(f6(p, 12).mul(0.25)); return { c: mix(V(0.86, 0.8, 0.74), V(1, 0.9, 0.78), h.z).mul(t).mul(mix(0.45, 1, ao)), r: float(0.93), m: float(0) }; },
  soil: (p, h, ao) => { const t = float(0.62).add(f6(p, 20).mul(0.4)).add(h.w.oneMinus().mul(0.2)); return { c: mix(mix(V(0.5, 0.36, 0.24), V(0.75, 0.68, 0.58), h.z), V(0.33, 0.5, 0.16), h.y).mul(t).mul(mix(0.45, 1.1, ao)), r: float(0.96), m: h.y }; },
  wood: (p, h, ao) => { const t = float(0.62).add(h.y.mul(0.6)).add(f6(p, 6).mul(0.2)); return { c: V(0.72, 0.5, 0.32).mul(t).mul(mix(1, 0.4, h.z)).mul(mix(0.6, 1, ao)), r: float(0.84), m: float(0) }; },
  gold: (p, h, ao) => ({ c: V(1, 0.76, 0.3).mul(mix(1, 0.5, h.y)).mul(mix(0.7, 1, ao)).mul(float(0.92).add(f6(p, 8).mul(0.25))), r: float(0.26).add(h.y.mul(0.2)).add(f6(p, 7).mul(0.18)), m: float(1) }),
  polish: (p, h, ao) => { const v = smoothstep(0.03, 0, abs(f6(p, 3))).mul(0.12); return { c: mix(V(1, 0.95, 0.88).mul(float(0.52).add(h.z.mul(0.2)).add(f6(p, 7).mul(0.16)).sub(v)), V(1, 0.74, 0.28), h.y).mul(mix(0.55, 1, ao)).mul(mix(1, 0.5, h.w)), r: mix(float(0.2).add(smoothstep(-0.1, 0.3, f6(p, 5)).mul(0.3)), 0.24, h.y), m: h.y }; },
};

const quad = new QuadMesh();
function draw(renderer, target, node) {
  const m = new MeshBasicNodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false;
  quad.material = m; renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(null); m.dispose();
}

/** Some backends pad each row when reading back. Return tightly packed bytes. */
function tight(px, w0, h0, ch) {
  const row = w0 * ch;
  if (px.length === row * h0) return px;
  const stride = (px.length - row) / (h0 - 1), out = new Uint8Array(row * h0);
  for (let y = 0; y < h0; y++) out.set(px.subarray(y * stride, y * stride + row), y * row);
  return out;
}

export async function bakeSurfaces(renderer, size, aniso, onStep = () => {}) {
  const names = Object.keys(LAYER), layers = names.length, bytes = size * size * 4;
  const alb = new Uint8Array(bytes * layers), nrm = new Uint8Array(bytes * layers);
  const opts = { depthBuffer: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearFilter, magFilter: LinearFilter };
  const hrt = new RenderTarget(size, size, { ...opts, type: HalfFloatType });
  const rt = new RenderTarget(size, size, { ...opts, type: UnsignedByteType, colorSpace: NoColorSpace });
  const px = 1 / size;
  for (const [i, name] of names.entries()) {
    draw(renderer, hrt, H[name](uv()));
    const h = (o) => texture(hrt.texture, uv().add(o));
    const c = h(vec2(0));
    const k = STRENGTH[name] * (size / 1024);
    const dx = h(vec2(px, 0)).x.sub(h(vec2(-px, 0)).x), dy = h(vec2(0, px)).x.sub(h(vec2(0, -px)).x);
    const normal = normalize(vec3(dx.mul(-k), dy.mul(-k), 0.5));
    let occ = float(0);
    for (let a = 0; a < 12; a++) { const t = a * 2.4, r = (0.004 + 0.02 * (a / 12)); occ = occ.add(max(h(vec2(Math.cos(t) * r, Math.sin(t) * r)).x.sub(c.x).sub(0.01), 0)); }
    const ao = clamp(sub(1, occ.mul(0.75)), 0, 1);
    const paint = PAINT[name](uv(), c, ao);
    draw(renderer, rt, vec4(pow(clamp(paint.c, 0.001, 1), vec3(1 / 2.2)), paint.m));
    alb.set(tight(await renderer.readRenderTargetPixelsAsync(rt, 0, 0, size, size), size, size, 4), bytes * i);
    draw(renderer, rt, vec4(normal.xy.mul(0.5).add(0.5), clamp(paint.r, 0.04, 1), ao));
    nrm.set(tight(await renderer.readRenderTargetPixelsAsync(rt, 0, 0, size, size), size, size, 4), bytes * i);
    onStep((i + 1) / layers);
  }
  hrt.dispose(); rt.dispose();
  const pack = (data, space) => {
    const t = new DataArrayTexture(data, size, size, layers);
    Object.assign(t, { format: RGBAFormat, type: UnsignedByteType, colorSpace: space, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: aniso, needsUpdate: true });
    return t;
  };
  return { albedo: pack(alb, SRGBColorSpace), normal: pack(nrm, NoColorSpace) };
}

/** One tileable noise texture for sky, fog, water and fire: four unrelated octave stacks. */
export async function bakeNoise(renderer, size = 512) {
  const rt = new RenderTarget(size, size, { depthBuffer: false, type: UnsignedByteType, colorSpace: NoColorSpace });
  const p = uv(), wr = w(p, 8), wr2 = w(p.add(0.4), 16);
  const billow = wr.x.oneMinus().mul(0.6).add(wr2.x.oneMinus().mul(0.3)).add(w(p.add(0.7), 34).x.oneMinus().mul(0.14));
  draw(renderer, rt, vec4(f6(p, 4).mul(0.8).add(0.5), f6(p.add(0.3), 9).mul(0.8).add(0.5), billow, wr.y.sub(wr.x)));
  const data = new Uint8Array(tight(await renderer.readRenderTargetPixelsAsync(rt, 0, 0, size, size), size, size, 4));
  rt.dispose();
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  Object.assign(t, { colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, needsUpdate: true });
  return t;
}
