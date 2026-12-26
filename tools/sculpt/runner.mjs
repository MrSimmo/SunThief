import { Sculpt, box, cone, ellipsoid, mesh, noise, torus } from './sdf.mjs';

// The runner faces -z. Metres. Arms rest at about 45° so shoulders bend cleanly both ways.
export const BONES = [
  ['hips', null, [0, 0.9, 0]], ['spine', 'hips', [0, 1.02, 0]], ['chest', 'spine', [0, 1.17, 0]], ['neck', 'chest', [0, 1.37, 0]], ['head', 'neck', [0, 1.46, 0]],
  ...['L', 'R'].flatMap((n) => { const s = n === 'L' ? -1 : 1; return [
    ['arm' + n, 'chest', [s * 0.165, 1.325, 0]], ['fore' + n, 'arm' + n, [s * 0.355, 1.13, 0]], ['hand' + n, 'fore' + n, [s * 0.505, 0.955, -0.02]],
    ['thigh' + n, 'hips', [s * 0.088, 0.87, 0]], ['shin' + n, 'thigh' + n, [s * 0.1, 0.48, -0.01]], ['foot' + n, 'shin' + n, [s * 0.104, 0.1, 0.018]],
  ]; }),
];
// Paint channels, blended per vertex so outfits can recolour the runner live.
export const PAINT = ['skin', 'hair', 'coat', 'cowl', 'trousers', 'leather', 'metal', 'dark'];

export function runner(h = 0.009) {
  const S = new Sculpt(), P = (paint, bone, k = 0.02, x = {}) => ({ paint, bone, k, ...x });
  S.add(ellipsoid([0, 0.905, 0], [0.142, 0.115, 0.112]), P('trousers', 'hips'));
  S.add(ellipsoid([0, 1.04, 0], [0.122, 0.13, 0.095]), P('coat', 'spine', 0.05));
  S.add(ellipsoid([0, 1.21, -0.004], [0.152, 0.145, 0.112]), P('coat', 'chest', 0.05));
  S.add(ellipsoid([0, 0.955, 0], [0.158, 0.072, 0.13]), P('coat', 'hips', 0.018));
  S.add(cone([-0.05, 0.93, 0.105], [-0.07, 0.74, 0.135], 0.052, 0.03), P('coat', 'hips', 0.03));
  S.add(cone([0.05, 0.93, 0.105], [0.07, 0.74, 0.135], 0.052, 0.03), P('coat', 'hips', 0.03));
  // Belt, buckle, pouches
  S.add((x, y, z) => { const q = Math.hypot(x / 0.142, z / 0.114); return Math.hypot((q - 1) * 0.125, y - 1.0 - x * 0.06) - 0.017; }, P('leather', 'hips', 0.006));
  S.add(box([0, 1.0, -0.128], [0.026, 0.02, 0.012], 0.006), P('metal', 'hips', 0.004));
  S.add(box([0.145, 0.955, 0.02], [0.03, 0.045, 0.042], 0.014, [0, 0, 0.12]), P('leather', 'hips', 0.008));
  S.add(box([-0.142, 0.96, 0.045], [0.026, 0.036, 0.036], 0.012, [0, 0, -0.12]), P('leather', 'hips', 0.008));
  // Cowl: two thick folds that sit on the shoulders
  S.add((x, y, z) => { const q = Math.hypot(x / 0.15, (z - 0.012) / 0.118); return Math.hypot((q - 1) * 0.12, (y - 1.345 + z * 0.22) * 0.85) - 0.043; }, P('cowl', 'chest', 0.025));
  S.add((x, y, z) => { const q = Math.hypot(x / 0.1, (z - 0.008) / 0.086); return Math.hypot((q - 1) * 0.09, y - 1.412 + z * 0.3) - 0.036; }, P('cowl', 'neck', 0.015));
  // Neck and head
  S.add(cone([0, 1.36, 0], [0, 1.5, -0.005], 0.05, 0.052), P('skin', 'neck', 0.015));
  S.add(ellipsoid([0, 1.625, -0.008], [0.128, 0.15, 0.14]), P('skin', 'head', 0.02));
  S.add(ellipsoid([0, 1.555, -0.045], [0.09, 0.078, 0.092]), P('skin', 'head', 0.05));
  S.add(ellipsoid([0, 1.6, -0.148], [0.016, 0.02, 0.02]), P('skin', 'head', 0.02));
  S.pair((s) => [ellipsoid([s * 0.128, 1.602, 0.0], [0.018, 0.034, 0.024]), P('skin', 'head', 0.012)]);
  // Hair: a cap and swept tufts, the shape seen most of the game
  S.add(ellipsoid([0, 1.668, 0.026], [0.146, 0.132, 0.15]), P('hair', 'head', 0.008));
  // Thick locks swept back and down, in overlapping rows. Each: azimuth, height angle, length, girth (degrees, metres).
  const lock = (az, el, len, girth, sweep) => {
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180, c = [0, 1.66, 0.02], R = [0.13, 0.125, 0.135];
    const p = [c[0] + Math.sin(a) * Math.cos(e) * R[0], c[1] + Math.sin(e) * R[1], c[2] + Math.cos(a) * Math.cos(e) * R[2]];
    const d = [Math.sin(a) * Math.cos(e) * 0.75, Math.sin(e) * 0.7 + sweep, Math.cos(a) * Math.cos(e) * 0.75 + 0.42], l = Math.hypot(...d);
    const m = p.map((v, i) => v + (d[i] / l) * len * 0.55), q = [m[0] + (d[0] / l) * len * 0.5, m[1] + (d[1] / l) * len * 0.5 - 0.022, m[2] + (d[2] / l) * len * 0.5];
    S.add(cone(p, m, girth, girth * 0.74), P('hair', 'head', 0.022)); S.add(cone(m, q, girth * 0.74, 0.006), P('hair', 'head', 0.01));
  };
  for (const [az, el, len, g] of [[-60, 6, 0.1, 0.042], [-20, 2, 0.115, 0.046], [22, 4, 0.11, 0.046], [62, 7, 0.1, 0.042]]) lock(az, el, len, g, -0.3);
  for (const [az, el, len, g] of [[-88, 28, 0.105, 0.042], [-42, 30, 0.13, 0.05], [2, 27, 0.14, 0.052], [46, 31, 0.13, 0.05], [90, 29, 0.105, 0.042]]) lock(az, el, len, g, -0.05);
  for (const [az, el, len, g] of [[-72, 58, 0.13, 0.05], [-14, 56, 0.155, 0.056], [36, 60, 0.15, 0.053], [80, 56, 0.125, 0.048], [180, 76, 0.135, 0.054]]) lock(az, el, len, g, 0.32);
  // Fringe, thrown to one side
  for (const [x0, x1, y1, z1, g] of [[-0.075, -0.125, 1.75, -0.115, 0.036], [-0.02, -0.075, 1.772, -0.168, 0.042], [0.04, 0.0, 1.785, -0.175, 0.044], [0.085, 0.1, 1.755, -0.135, 0.036]]) S.add(cone([x0, 1.755, -0.075], [x1, y1, z1], g, 0.008), P('hair', 'head', 0.016));
  S.pair((s) => [cone([s * 0.125, 1.66, -0.03], [s * 0.128, 1.555, -0.035], 0.026, 0.008), P('hair', 'head', 0.01)]);
  // Arms
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.158, 1.318, 0], [s * 0.35, 1.135, 0], 0.062, 0.048), P('coat', 'arm' + n, 0.045)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.355, 1.13, 0], [s * 0.495, 0.967, -0.018], 0.045, 0.036), P('skin', 'fore' + n, 0.02)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.405, 1.072, -0.006], [s * 0.488, 0.975, -0.017], 0.051, 0.046), P('leather', 'fore' + n, 0.006)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.33, 1.155, 0], [s * 0.352, 1.133, 0], 0.056, 0.056), P('cowl', 'arm' + n, 0.008)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [ellipsoid([s * 0.532, 0.922, -0.026], [0.043, 0.05, 0.04]), P('leather', 'hand' + n, 0.02)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.553, 0.9, -0.03], [s * 0.548, 0.868, -0.052], 0.034, 0.027), P('skin', 'hand' + n, 0.012)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.515, 0.915, -0.056], [s * 0.53, 0.882, -0.072], 0.018, 0.014), P('skin', 'hand' + n, 0.01)]; });
  // Legs and boots
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.085, 0.865, 0], [s * 0.1, 0.5, -0.008], 0.088, 0.062), P('trousers', 'thigh' + n, 0.03)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.1, 0.5, -0.008], [s * 0.104, 0.3, 0.012], 0.062, 0.058), P('trousers', 'shin' + n, 0.03)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.103, 0.335, 0.012], [s * 0.104, 0.1, 0.018], 0.064, 0.052), P('leather', 'shin' + n, 0.01)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [torus([s * 0.103, 0.345, 0.012], 0.058, 0.02), P('cowl', 'shin' + n, 0.006)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [torus([s * 0.104, 0.17, 0.017], 0.05, 0.011), P('metal', 'shin' + n, 0.004)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.105, 0.062, 0.03], [s * 0.109, 0.054, -0.105], 0.055, 0.05), P('leather', 'foot' + n, 0.03)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * 0.107, 0.014, -0.036], [0.055, 0.014, 0.122], 0.012), P('dark', 'foot' + n, 0.008)]; });

  const m = mesh(S.field, [-0.64, -0.02, -0.24], [0.64, 1.92, 0.27], h);
  const n = m.pos.length / 3, names = BONES.map((b) => b[0]);
  const skinIdx = new Uint8Array(n * 4), skinWt = new Uint8Array(n * 4), paint = new Uint8Array(n * 8), tone = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) {
    const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2], near = new Map(), pd = new Map();
    for (const p of S.parts) {
      const d = p.sdf(x, y, z);
      if (d < (near.get(p.bone) ?? 9)) near.set(p.bone, d);
      if (d < (pd.get(p.paint) ?? 9)) pd.set(p.paint, d);
    }
    // Straps that carry the sun, painted over the coat
    if (y > 1.02 && y < 1.36 && Math.abs(Math.abs(x) - (0.105 - Math.max(0, 1.2 - y) * 0.12)) < 0.017 && pd.get('coat') < 0.012) pd.set('leather', -0.02);
    if (y > 1.12 && y < 1.15 && z < 0 && Math.abs(x) < 0.1 && pd.get('coat') < 0.012) pd.set('leather', -0.02);
    const top = [...near].map(([b, d]) => [names.indexOf(b), Math.exp(-Math.max(-0.03, d) / 0.014)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, t) => s + t[1], 0); let left = 255;
    top.forEach((t, i) => { const w = i === top.length - 1 ? left : Math.min(left, Math.round((255 * t[1]) / sum)); left -= w; skinIdx[v * 4 + i] = t[0]; skinWt[v * 4 + i] = w; });
    const best = Math.min(...pd.values()); let ps = 0; const pw = PAINT.map((c) => { const w = Math.max(0, 1 - ((pd.get(c) ?? 9) - best) / 0.0085); ps += w; return w; });
    pw.forEach((w, i) => { paint[v * 8 + i] = Math.round((255 * w) / ps); });
    tone[v * 4] = Math.round(255 * m.ao[v]);
    tone[v * 4 + 1] = Math.round(255 * noise(x * 26, y * 26, z * 26));
    tone[v * 4 + 2] = 128; tone[v * 4 + 3] = 255;
  }
  return { ...m, skinIdx, skinWt, paint, tone };
}
