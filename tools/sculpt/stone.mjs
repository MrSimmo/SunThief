import { Sculpt, box, cells, cone, ellipsoid, fbm, mesh, smax, torus } from './sdf.mjs';

// The guardian: a gorilla-built golem, 3.9 m tall at rest, facing -z.
export const G_BONES = [
  ['hips', null, [0, 1.45, 0.25]], ['chest', 'hips', [0, 2.15, 0.1]], ['head', 'chest', [0, 3.0, -0.62]], ['jaw', 'head', [0, 2.72, -0.72]],
  ...['L', 'R'].flatMap((n) => { const s = n === 'L' ? -1 : 1; return [
    ['arm' + n, 'chest', [s * 1.12, 2.75, 0]], ['fore' + n, 'arm' + n, [s * 1.45, 1.75, -0.05]], ['hand' + n, 'fore' + n, [s * 1.45, 0.62, -0.2]],
    ['thigh' + n, 'hips', [s * 0.48, 1.35, 0.28]], ['shin' + n, 'thigh' + n, [s * 0.58, 0.72, 0.2]], ['foot' + n, 'shin' + n, [s * 0.58, 0.2, 0.25]],
  ]; }),
];

const rough = (f, amp, scale) => (x, y, z) => f(x, y, z) + (fbm(x * scale, y * scale, z * scale, 3) - 0.45) * amp;

/** Turn a sculpt into a mesh with rock detail. tone = occlusion, crack, growth, eye. */
function finish(S, lo, hi, h, { crack = 1.6, depth = 0.05, chip = 0.05, bones = null, eyes = null, soft = 0.05, grow = 1 }) {
  const detail = (x, y, z) => {
    const d = S.field(x, y, z);
    if (d > h * 5) return d;
    const c = cells(x * crack, y * crack, z * crack);
    return d + (fbm(x * 3.1, y * 3.1, z * 3.1, 4) - 0.47) * chip - c.id * depth * 0.5 + Math.max(0, 1 - c.edge / 0.075) * depth;
  };
  const m = mesh(detail, lo, hi, h), n = m.pos.length / 3, names = bones?.map((b) => b[0]);
  const tone = new Uint8Array(n * 4), skinIdx = new Uint8Array(n * 4), skinWt = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) {
    const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2];
    const c = cells(x * crack, y * crack, z * crack);
    let eye = 0; if (eyes) for (const e of eyes) eye = Math.max(eye, 1 - Math.max(0, Math.hypot(x - e[0], y - e[1], z - e[2]) - e[3]) / 0.03);
    tone[v * 4] = 255 * m.ao[v]; tone[v * 4 + 1] = 255 * Math.max(0, 1 - c.edge / 0.1);
    tone[v * 4 + 2] = 255 * Math.min(1, Math.max(0, m.nrm[v * 3 + 1] * 1.3 - 0.35 + (fbm(x * 2.3, y * 2.3, z * 2.3, 3) - 0.45) * 2.2)) * grow;
    tone[v * 4 + 3] = 255 * Math.max(0, eye);
    if (bones) {
      const near = new Map(); for (const p of S.parts) if (!p.cut) { const d = p.sdf(x, y, z); if (d < (near.get(p.bone) ?? 9)) near.set(p.bone, d); }
      const top = [...near].map(([b, d]) => [names.indexOf(b), Math.exp(-Math.max(-0.1, d) / soft)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((s, t) => s + t[1], 0); let left = 255;
      top.forEach((t, i) => { const w = i === top.length - 1 ? left : Math.min(left, Math.round((255 * t[1]) / sum)); left -= w; skinIdx[v * 4 + i] = t[0]; skinWt[v * 4 + i] = w; });
    }
  }
  return bones ? { ...m, tone, skinIdx, skinWt } : { ...m, tone };
}

export function guardian(h = 0.042) {
  const S = new Sculpt(), B = (bone, k = 0.05, x = {}) => ({ bone, k, ...x });
  S.add(box([0, 1.5, 0.28], [0.62, 0.42, 0.45], 0.16), B('hips'));
  S.add(box([0, 2.2, 0.12], [0.88, 0.62, 0.62], 0.24, [0.25, 0, 0]), B('chest', 0.12));
  S.add(box([0, 2.78, 0.12], [1.05, 0.42, 0.62], 0.2, [0.3, 0, 0]), B('chest', 0.08));
  S.add(box([0, 3.12, 0.38], [0.62, 0.26, 0.42], 0.12, [0.4, 0, 0]), B('chest', 0.05)); // hump
  for (const [i, y] of [3.32, 3.02, 2.62, 2.2].entries()) S.add(box([0, y, 0.72 + i * 0.05], [0.2, 0.17, 0.2], 0.05, [0.7, 0, 0]), B(i < 3 ? 'chest' : 'hips', 0.03)); // spine plates
  S.add(torus([0, 2.45, -0.56], 0.3, 0.07, 'z'), B('chest', 0.03)); // empty sun socket in its chest
  S.add(ellipsoid([0, 2.45, -0.62], [0.23, 0.23, 0.16]), { cut: true, k: 0.04 });
  // Head: a carved idol mask
  S.add(box([0, 3.02, -0.7], [0.42, 0.38, 0.36], 0.12, [0.1, 0, 0]), B('head', 0.06));
  S.add(box([0, 3.3, -0.84], [0.5, 0.11, 0.26], 0.05, [0.28, 0, 0]), B('head', 0.03)); // brow
  S.add(box([0, 3.02, -1.06], [0.1, 0.2, 0.12], 0.05, [-0.25, 0, 0]), B('head', 0.03)); // nose
  S.pair((s) => [box([s * 0.5, 3.12, -0.6], [0.12, 0.3, 0.2], 0.05, [0, 0, s * -0.2]), B('head', 0.03)]);
  S.pair((s) => [cone([s * 0.38, 3.36, -0.6], [s * 0.78, 3.86, -0.62], 0.15, 0.03), B('head', 0.04)]); // horns
  S.pair((s) => [cone([s * 0.3, 3.4, -0.7], [s * 0.4, 3.66, -0.86], 0.09, 0.03), B('head', 0.03)]);
  S.pair((s) => [ellipsoid([s * 0.21, 3.1, -1.06], [0.125, 0.085, 0.12]), { cut: true, k: 0.03 }]);
  S.pair((s) => [ellipsoid([s * 0.21, 3.1, -0.96], [0.075, 0.06, 0.06]), B('head', 0.01)]);
  S.add(box([0, 2.62, -0.78], [0.4, 0.13, 0.32], 0.06, [0.05, 0, 0]), B('jaw', 0.03));
  for (let i = -2; i <= 2; i++) S.add(box([i * 0.145, 2.765, -1.03 + Math.abs(i) * 0.03], [0.052, 0.085, 0.05], 0.02), B(i % 2 ? 'jaw' : 'head', 0.01));
  // Arms: huge forearms, block fists
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [ellipsoid([s * 1.18, 2.78, 0.02], [0.46, 0.44, 0.46]), B('arm' + n, 0.06)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * 1.32, 2.96, 0.02], [0.4, 0.2, 0.44], 0.08, [0, 0, s * -0.35]), B('arm' + n, 0.03)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 1.25, 2.6, 0], [s * 1.45, 1.8, -0.04], 0.3, 0.26), B('arm' + n, 0.06)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * 1.45, 1.2, -0.12], [0.36, 0.54, 0.38], 0.12, [0.1, 0, 0]), B('fore' + n, 0.06)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * 1.62, 1.42, -0.1], [0.22, 0.3, 0.34], 0.06, [0.1, 0, s * -0.15]), B('fore' + n, 0.03)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * 1.45, 0.4, -0.24], [0.38, 0.32, 0.38], 0.1), B('hand' + n, 0.04)]; });
  for (let f = 0; f < 3; f++) S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * (1.22 + f * 0.23), 0.3, -0.62], [0.1, 0.2, 0.14], 0.05), B('hand' + n, 0.015)]; });
  // Legs
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [cone([s * 0.46, 1.35, 0.28], [s * 0.58, 0.8, 0.16], 0.36, 0.28), B('thigh' + n, 0.06)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * 0.58, 0.48, 0.22], [0.3, 0.32, 0.3], 0.1), B('shin' + n, 0.05)]; });
  S.pair((s) => { const n = s < 0 ? 'L' : 'R'; return [box([s * 0.6, 0.15, 0.1], [0.34, 0.16, 0.46], 0.07), B('foot' + n, 0.04)]; });
  return finish(S, [-2.05, -0.1, -1.45], [2.05, 4.05, 1.25], h, { bones: G_BONES, crack: 1.7, depth: 0.045, chip: 0.06, eyes: [[-0.21, 3.1, -0.98, 0.09], [0.21, 3.1, -0.98, 0.09]] });
}

/** A carved idol head, 2 m tall, facing -z. Used on stelae, totems and gates. */
export function idol(h = 0.04) {
  const S = new Sculpt(), k = (v) => ({ k: v });
  S.add(box([0, 1, 0.1], [0.82, 0.98, 0.6], 0.14), k(0.05));
  S.add(box([0, 1.62, -0.42], [0.86, 0.13, 0.24], 0.05, [0.2, 0, 0]), k(0.03));
  S.add(box([0, 1.86, -0.22], [0.92, 0.12, 0.42], 0.04), k(0.02));
  S.add(box([0, 1.2, -0.56], [0.15, 0.32, 0.16], 0.06, [-0.2, 0, 0]), k(0.05));
  S.pair((s) => [ellipsoid([s * 0.38, 1.36, -0.56], [0.22, 0.13, 0.16]), { cut: true, k: 0.04 }]);
  S.pair((s) => [ellipsoid([s * 0.38, 1.36, -0.45], [0.14, 0.09, 0.09]), k(0.02)]);
  S.add(box([0, 0.56, -0.58], [0.5, 0.24, 0.3], 0.1), { cut: true, k: 0.05 });
  S.add(torus([0, 0.56, -0.5], 0.4, 0.07, 'z'), k(0.05));
  for (let i = -2; i <= 2; i++) S.add(box([i * 0.17, 0.75, -0.46], [0.065, 0.1, 0.07], 0.02), k(0.01));
  S.pair((s) => [box([s * 0.9, 1.1, 0], [0.14, 0.42, 0.3], 0.05), k(0.03)]);
  S.pair((s) => [torus([s * 0.98, 0.74, -0.04], 0.17, 0.06, 'x'), k(0.02)]);
  S.pair((s) => [torus([s * 0.62, 0.86, -0.5], 0.12, 0.035, 'z'), k(0.02)]);
  return finish(S, [-1.25, -0.05, -0.95], [1.25, 2.1, 0.8], h, { crack: 1.3, depth: 0.022, chip: 0.035, eyes: [[-0.38, 1.36, -0.5, 0.13], [0.38, 1.36, -0.5, 0.13]] });
}

export const boulder = (h = 0.085) => finish(new Sculpt().add(rough(ellipsoid([0, 0, 0], [1.02, 1.0, 1.02]), 0.12, 1.4), {}), [-1.3, -1.3, -1.3], [1.3, 1.3, 1.3], h, { crack: 1.5, depth: 0.07, chip: 0.1, grow: 0.4 });

export function skull(h = 0.016) {
  const S = new Sculpt(), k = (v, x) => ({ k: v, ...x });
  S.add(ellipsoid([0, 0.2, 0.02], [0.145, 0.14, 0.17]), k(0.02)); S.add(box([0, 0.09, -0.08], [0.085, 0.06, 0.08], 0.03), k(0.05));
  S.add(box([0, 0.022, -0.07], [0.075, 0.022, 0.075], 0.015), k(0.01));
  S.pair((s) => [ellipsoid([s * 0.058, 0.165, -0.15], [0.042, 0.04, 0.06]), k(0.015, { cut: true })]);
  S.add(cone([0, 0.115, -0.17], [0, 0.09, -0.17], 0.012, 0.024), k(0.01, { cut: true }));
  S.pair((s) => [cone([s * 0.1, 0.13, -0.11], [s * 0.13, 0.13, 0.0], 0.018, 0.014), k(0.015)]);
  return finish(S, [-0.19, -0.02, -0.21], [0.19, 0.37, 0.22], h, { crack: 5, depth: 0.002, chip: 0.006, grow: 0.2 });
}

/** The stolen sun: a rayed disc, 0.46 m across, facing +z. */
export function relic(h = 0.0085) {
  const S = new Sculpt(), k = (v) => ({ k: v });
  S.add((x, y, z) => smax(Math.hypot(x, y) - 0.15, Math.abs(z) - 0.028, 0.012), k(0.01));
  S.add(torus([0, 0, 0.012], 0.142, 0.02, 'z'), k(0.008)); S.add(torus([0, 0, 0.026], 0.1, 0.009, 'z'), k(0.006));
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = i % 2 ? 0.2 : 0.235; S.add(cone([c * 0.15, s * 0.15, 0], [c * r, s * r, 0], i % 2 ? 0.014 : 0.022, 0.004), k(0.008)); }
  S.add(ellipsoid([0, 0, 0.02], [0.082, 0.082, 0.045]), k(0.006));
  const m = mesh(S.field, [-0.26, -0.26, -0.06], [0.26, 0.26, 0.09], h), n = m.pos.length / 3, tone = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) { const r = Math.hypot(m.pos[v * 3], m.pos[v * 3 + 1]); tone[v * 4] = 255 * m.ao[v]; tone[v * 4 + 3] = r < 0.086 && m.pos[v * 3 + 2] > 0.01 ? 255 : 0; }
  return { ...m, tone };
}
