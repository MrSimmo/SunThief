import { GAP_RIM, HALF_J, LANE, PATH_W, TILE } from '../core/config.js';
import { DAY, Kit, NIGHT } from './kit.js';

// Prefab space: -z runs forward along the path, +x is right, y = 0 is the walking surface.
// Side prefabs are built for the right-hand side and turned half round for the left.
const HT = TILE / 2, HW = PATH_W / 2;
const WATCH = Math.PI * 0.72;   // a right-hand statue turned toward the oncoming runner

// ---- floors ----
const FLOOR = {
  causeway: { layer: 'slab', moss: 0.34 },
  jungle: { layer: 'slab', moss: 0.62 },
  sanctum: { layer: 'polish', moss: 0.12 },
};

/** Flagstones over [x0,x1] x [z0,z1]. `torn` breaks the edge stones on the named sides (n = -z, s = +z). */
function paving(k, biome, x0, x1, z0, z1, torn = '') {
  const { layer, moss } = FLOOR[biome], r = k.r, polished = layer === 'polish';
  const rows = Math.max(1, Math.round((z1 - z0) / (polished ? 1.5 : 1.22)));
  let z = z0;
  for (let i = 0; i < rows; i++) {
    const dz = (z1 - z0) / rows, cuts = [x0];
    // Seams follow the three lanes so the lanes can be read at speed.
    for (const c of [-1.5 * LANE, -0.5 * LANE, 0.5 * LANE, 1.5 * LANE]) if (c > x0 + 0.3 && c < x1 - 0.3) cuts.push(c + (polished ? 0 : r.range(-0.1, 0.1)));
    if (!polished) for (let j = cuts.length - 1; j >= 0; j--) { const a = cuts[j], b = cuts[j + 1] ?? x1; if (b - a > 1.7 && r.chance(0.42)) cuts.push((a + b) / 2 + r.range(-0.3, 0.3)); }
    cuts.sort((a, b) => a - b); cuts.push(x1);
    const edge = (torn.includes('n') && i === 0) || (torn.includes('s') && i === rows - 1);
    for (let j = 0; j < cuts.length - 1; j++) {
      const w = cuts[j + 1] - cuts[j]; if (w < 0.12) continue;
      const cut = edge ? r.range(0, 0.45) * dz : 0, dir = torn.includes('n') && i === 0 ? 1 : -1;
      k.block(w - 0.03, 0.5, dz - 0.03 - cut, { x: (cuts[j] + cuts[j + 1]) / 2, y: -0.25 + (polished ? 0 : r.range(-0.028, 0.012)) - (edge ? r() * 0.08 : 0), z: z + dz / 2 + (cut / 2) * dir, layer, moss: moss * r.range(0.5, 1.25), rx: polished ? 0 : r.range(-0.012, 0.012), rz: polished ? 0 : r.range(-0.012, 0.012), rough: polished ? 0.004 : 0.02, bevel: polished ? 0.018 : 0.045, tint: polished ? 0.05 : 0.09, skip: 'b' });
      if (!polished && r.chance(biome === 'jungle' ? 0.5 : 0.18)) k.grass(cuts[j], 0, z + r.range(0.1, dz), 4, 0.2);
    }
    z += dz;
  }
}
/** The wall that holds up the causeway, seen from the side and in turns. */
function flank(k, z0, z1, xs = [-1, 1]) {
  const d = z1 - z0, zc = (z0 + z1) / 2, r = k.r;
  for (const s of xs) {
    k.block(0.7, 9, d - 0.02, { x: s * (HW + 0.05), y: -4.75, z: zc, layer: 'ashlar', moss: 0.5, bevel: 0.03, aoLow: 0.5 });
    k.block(0.95, 0.42, d - 0.04, { x: s * (HW + 0.1), y: -0.62, z: zc, layer: 'relief', moss: 0.42, uvs: 1 / 1.26 });
    k.block(1.0, 0.3, d - 0.06, { x: s * (HW + 0.12), y: -3.9, z: zc, moss: 0.7 });
    if (d > 3) k.block(1.0, 9, 1.3, { x: s * (HW + 0.42), y: -5.1, z: zc + r.range(-1, 1), layer: 'ashlar', moss: 0.6 });
  }
}
/** A walled pit for gaps where the ground carries on at both sides. */
function pit(k, x0, x1, z0, z1, walls = 'lrns') {
  const w = x1 - x0, d = z1 - z0, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2, o = { layer: 'ashlar', moss: 0.5, aoLow: 0.25 };
  if (walls.includes('l')) k.block(0.5, 5, d, { ...o, x: x0 - 0.25, y: -2.55, z: zc });
  if (walls.includes('r')) k.block(0.5, 5, d, { ...o, x: x1 + 0.25, y: -2.55, z: zc });
  if (walls.includes('n')) k.block(w, 5, 0.5, { ...o, x: xc, y: -2.75, z: z0 - 0.25 });
  if (walls.includes('s')) k.block(w, 5, 0.5, { ...o, x: xc, y: -2.75, z: z1 + 0.25 });
  for (let i = 0; i < 4; i++) k.spike(k.r.range(x0 + 0.4, x1 - 0.4), -3.3, k.r.range(z0 + 0.4, z1 - 0.4), 1.6, { rx: k.r.range(-0.15, 0.15) });
}
const wet = (k, w, d, x, y, z) => (k.liquid ??= []).push({ w, d, x, y, z });

export function floorTile(k, biome, kind, mask) {
  const hung = biome === 'causeway';
  if (kind === 'solid') { paving(k, biome, -HW, HW, -HT, HT); if (hung) flank(k, -HT, HT); return; }
  if (kind === 'ledge') {
    for (let l = -1; l <= 1; l++) {
      if (!(mask & (1 << (l + 1)))) continue;
      const x0 = l === -1 ? -HW : (l - 0.5) * LANE, x1 = l === 1 ? HW : (l + 0.5) * LANE;
      paving(k, biome, x0, x1, -HT, HT);
      k.block(x1 - x0 - 0.12, hung ? 5 : 4.4, TILE - 0.05, { x: (x0 + x1) / 2, y: hung ? -2.9 : -2.6, layer: 'ashlar', moss: 0.5, aoLow: 0.35 });
    }
    if (!hung) { pit(k, -HW, HW, -HT, HT, 'lr'); wet(k, PATH_W, TILE, 0, -3.4, 0); }
    return;
  }
  // Gaps: what is left standing. Local +z is where the runner comes from.
  const near = kind !== 'gapB', far = kind !== 'gapA';
  if (near) { paving(k, biome, -HW, HW, HT - GAP_RIM, HT, 'n'); }
  if (far) { paving(k, biome, -HW, HW, -HT, -HT + GAP_RIM, 's'); }
  if (hung) {
    if (near) { flank(k, HT - GAP_RIM, HT); k.block(PATH_W - 0.5, 8, 0.5, { y: -4.6, z: HT - GAP_RIM + 0.3, layer: 'ashlar', moss: 0.4, aoLow: 0.3 }); }
    if (far) { flank(k, -HT, -HT + GAP_RIM); k.block(PATH_W - 0.5, 8, 0.5, { y: -4.6, z: -HT + GAP_RIM - 0.3, layer: 'ashlar', moss: 0.4, aoLow: 0.3 }); }
  } else {
    pit(k, -HW, HW, far ? -HT + GAP_RIM : -HT, near ? HT - GAP_RIM : HT, 'lr' + (far ? 'n' : '') + (near ? 's' : ''));
    wet(k, PATH_W, TILE, 0, -3.4, 0);
  }
}

/** The square where paths meet: a sun medallion in rings of cut stone. */
export function junction(k, biome) {
  const { layer, moss } = FLOOR[biome], s = biome === 'sanctum' ? 'polish' : 'slab';
  k.lathe([[1.25, -0.3], [1.25, 0.012], [1.18, 0.03], [0.62, 0.03], [0.6, 0.06], [0.05, 0.075]], 32, { layer: 'gold', moss: 0, tint: 0.05 });
  const ring = (r0, r1, n) => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2, rm = (r0 + r1) / 2; k.block(((Math.PI * 2 * rm) / n) - 0.05, 0.4, r1 - r0 - 0.04, { x: Math.cos(a) * rm, z: Math.sin(a) * rm, y: -0.19, ry: -a - Math.PI / 2, layer: i % 2 ? 'slab' : 'relief', uvs: i % 2 ? 1 / 3 : 1 / 2.2, moss: moss * 0.6 }); } };
  ring(1.27, 2.05, 12); ring(2.07, 2.75, 18);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.block(1.5, 0.42, 1.5, { x: x * (HALF_J - 0.75), z: z * (HALF_J - 0.75), y: -0.22, layer, moss });
  k.block(PATH_W, 0.4, PATH_W, { y: -0.27, layer: s, moss, bevel: 0.02 });
  if (biome === 'causeway') { flank(k, -HALF_J, HALF_J); k.at(0, 0, 0, () => flank(k, -HALF_J, HALF_J), Math.PI / 2); }
}

/** The wall that says "turn": a great face with glowing chevrons on each open side. Faces +z. */
export function stele(k, end) {
  k.at(0, 0, 0, () => {
    k.moss = 0.3;
    k.block(6.6, 0.5, 1.5, { base: true, moss: 0.5 });
    k.wall(6.4, 3.3, { depth: 0.8, course: 0.66, broken: 0.1, moss: 0.25 });
    k.block(6.9, 0.45, 1.15, { y: 3.55, layer: 'relief', uvs: 1 / 1.35, moss: 0.4 });
    k.block(2.9, 1.2, 1.0, { y: 4.3, layer: 'slab', moss: 0.45 }); k.block(1.7, 0.5, 0.9, { y: 5.1, moss: 0.5 });
    k.figure('idol', 0, 0.45, -0.28, 1.5);
    // Chevrons on a dark slab, so they stand out in full sun as well as at night
    const plate = (s) => k.block(2.5, 2.1, 0.3, { x: s * 2.38, y: 1.75, z: -0.42, moss: 0, dark: 0.12, bevel: 0.05 });
    const arrow = (s) => { for (let i = 0; i < 3; i++) for (const u of [-1, 1]) k.block(1.06, 0.3, 0.3, { x: s * (1.62 + i * 0.68), y: 1.75 + u * 0.33, z: -0.62, rz: s * u * -0.79, layer: 'gold', moss: 0, bevel: 0.04, tint: 0.02 }); };
    if (end !== 'right') plate(1); if (end !== 'left') plate(-1);
    const from = k.s.n;
    if (end !== 'right') arrow(1); if (end !== 'left') arrow(-1);
    k.hot = [from, k.s.n];
    for (const s of [-1, 1]) { k.block(0.7, 1.9, 0.7, { x: s * 3.75, base: true, layer: 'relief', uvs: 1 / 2.1, z: -0.2 }); k.torch(s * 3.75, 1.95, -0.2, 1.15, { power: 1.6 }); }
    k.ivy(-1.6, 3.6, -0.55, 1.6, 1.2, 40); k.ivy(1.9, 3.6, -0.55, 1.2, 0.9, 26);
  }, Math.PI);
}

// ---- causeway sides ----
const parapet = (k, len, h = 0.85, broken = 0.7) => { k.at(HW + 0.12, 0, 0, () => k.wall(len, h, { depth: 0.55, course: 0.42, broken, moss: 0.4, long: 1.1 }), Math.PI / 2); };
const curb = (k) => { for (let z = -HT; z < HT - 0.1; z += 1.5) if (k.r.chance(0.8)) k.block(0.5, 0.34, 1.46, { x: HW + 0.1, y: 0.1, z: z + 0.75, moss: 0.5, layer: k.r.chance(0.3) ? 'relief' : 'slab', uvs: 1 / 1.5 }); };
const CAUSEWAY = [
  [4, (k) => { curb(k); k.fern(HW + 0.35, 0.05, k.r.range(-2, 2), 0.7, 7); k.at(HW + 0.5, -0.1, 0, () => k.ivy(0, 0, 0, 4, 2.6, 70), -Math.PI / 2); }],
  [4, (k) => { parapet(k, TILE); k.grass(HW - 0.2, 0, -1.8, 8, 0.35); k.grass(HW - 0.15, 0, 1.4, 6, 0.3); k.at(HW + 0.55, 0.2, 0.6, () => k.ivy(0, 0, 0, 3, 3, 60), -Math.PI / 2); }],
  [2.4, (k) => { curb(k); // a pair of standing columns with a lintel
    for (const z of [-1.7, 1.7]) { k.block(1.05, 0.5, 1.05, { x: HW + 0.35, z, base: true, moss: 0.5 }); k.lathe([[0.4, 0.5], [0.43, 0.62], [0.36, 0.72], [0.33, 3.6], [0.42, 3.75], [0.5, 3.95]], 18, { x: HW + 0.35, z, flute: 0.045, moss: 0.3 }); k.block(1.0, 0.3, 1.0, { x: HW + 0.35, y: 4.08, z, layer: 'relief', uvs: 0.9 }); }
    k.block(0.95, 0.6, 5, { x: HW + 0.35, y: 4.52, layer: 'relief', uvs: 1 / 1.8, moss: 0.45 }); k.vine(HW + 0.1, 4.2, -0.4, 2.2, 14); k.vine(HW + 0.2, 4.2, 0.6, 1.5, 10); k.crown(HW + 0.4, 4.9, 0.3, 1.1, 0.35, 1.9, 70, { size: 0.3, bloom: 0.2 }); }],
  [1.7, (k) => { curb(k); // guardian head on a bracket
    k.block(1.9, 0.7, 2.3, { x: HW + 1.0, y: -0.2, moss: 0.5 }); k.block(1.5, 0.55, 1.9, { x: HW + 0.95, y: 0.4, layer: 'relief', uvs: 0.7, moss: 0.3 }); k.figure('idol', HW + 0.95, 0.66, 0, 1.15, WATCH, 0, 0, true);
    k.torch(HW + 0.55, 0.3, 2.3, 0.85, { stand: true, power: 1.5 }); k.fern(HW + 0.4, 0.1, -2.2, 0.8, 8); }],
  [2.2, (k) => { curb(k); k.block(2.6, 0.8, 3.2, { x: HW + 1.4, y: -0.55, moss: 0.8 }); k.block(1.9, 1.4, 2.4, { x: HW + 1.3, y: -1.5, moss: 0.7 });
    k.tree(HW + 1.5, -0.2, 0, 4.4, { lean: [1.6, 0.4], girth: 0.3, crown: 2.0, leaves: 360, bloom: 0.42, size: 0.36, limbs: 4 }); for (let i = 0; i < 5; i++) k.flower(HW + 0.6 + k.r() * 1.2, -0.12, k.r.range(-1.3, 1.3), 0.1); }],
  [1.6, (k) => { parapet(k, TILE, 1.5, 1.4); k.torch(HW + 0.1, 0.75, 0, 0.9, { power: 1.5 }); for (let i = 0; i < 3; i++) k.figure('skull', HW - 0.15 + k.r() * 0.3, 0.0, -2.4 + i * 0.5, 1, k.r() * 6); }],
];

// ---- jungle sides ----
const bank = (k, w = 20) => { k.ground(w, TILE, { x: HW + w / 2 - 0.05, y: -0.12, nx: 9, nz: 5, amp: 0.22, edge: (x) => Math.max(0, x - HW - 2.2) * 0.13 }); };
const litter = (k, n = 1) => { for (let i = 0; i < 4 * n; i++) { const x = HW + 0.4 + k.r() * 5.5, z = k.r.range(-2.8, 2.8), y = -0.08 + Math.max(0, x - HW - 2.2) * 0.13; k.r.chance(0.45) ? k.fern(x, y, z, k.r.range(0.6, 1.2), 8) : k.r.chance(0.5) ? k.broad(x, y, z, k.r.range(0.7, 1.4), 6) : k.grass(x, y, z, 12, 0.6); } };
const JUNGLE = [
  [3, (k) => { bank(k); k.at(HW + 0.9, -0.1, 0, () => { k.wall(TILE, 2.9, { depth: 0.8, course: 0.62, broken: 0.75, moss: 0.55 }); }, -Math.PI / 2); k.at(HW + 0.45, 2.7, 0, () => k.ivy(0, 0, 0, 5.4, 2.4, 150), Math.PI / 2); k.crown(HW + 2.2, 2.7, 0, 1.6, 1.0, 2.8, 170, { size: 0.42 }); litter(k, 0.6); }],
  [3, (k) => { bank(k); litter(k, 1.6); k.tree(HW + 5.2, 0.1, k.r.range(-1, 1), 9.5, { lean: [-3.2, 0], girth: 0.62, crown: 3.9, leaves: 620, size: 0.62 }); k.crown(HW + 3.4, 0.7, -1.9, 1.3, 0.9, 1.2, 100, { size: 0.36, bloom: 0.16 }); }],
  [2, (k) => { bank(k); // stepped shrine
    for (let i = 0; i < 4; i++) k.block(5 - i * 0.95, 0.85, 5 - i * 0.95, { x: HW + 4, y: i * 0.84 - 0.2, base: true, layer: i % 2 ? 'relief' : 'ashlar', uvs: i % 2 ? 1 / 2.55 : 1 / 3, moss: 0.5 });
    k.figure('idol', HW + 4, 3.15, 0, 0.95, WATCH, 0, 0, true); k.torch(HW + 1.0, 0, 2.3, 0.95, { stand: true, power: 1.6 }); litter(k, 0.8); k.crown(HW + 7.8, 2.2, 0, 2.4, 2.2, 3, 230, { size: 0.6 }); }],
  [2.4, (k) => { bank(k); litter(k, 1.8); // carved stone and a flowering bush
    k.block(1.2, 3.4, 0.7, { x: HW + 1.5, base: true, y: -0.2, z: -1.4, rz: 0.06, ry: 0.5, layer: 'relief', uvs: 1 / 1.7, moss: 0.35 }); k.block(0.9, 1.6, 0.6, { x: HW + 1.9, base: true, y: -0.2, z: 0.6, rz: -0.25, ry: 0.2, layer: 'relief', uvs: 1 / 1.7, moss: 0.4 });
    k.crown(HW + 2.7, 0.8, 1.7, 1.5, 1.1, 1.3, 190, { size: 0.34, bloom: 0.34 }); k.tree(HW + 8, 0.6, 1, 11, { girth: 0.7, crown: 4.2, leaves: 520, size: 0.7 }); for (let i = 0; i < 3; i++) k.figure('skull', HW + 0.5 + k.r() * 0.5, -0.05, -2.2 + i * 0.35, 1, k.r() * 6); }],
  [1.6, (k) => { bank(k); litter(k, 1); k.tree(HW + 3.4, -0.1, 0, 12, { girth: 1.05, crown: 4.8, leaves: 760, size: 0.72, lean: [-1.5, 0.5], limbs: 5 }); k.vine(HW + 0.9, 7.6, -1, 4.6, 26); k.vine(HW + 0.5, 7.2, 1.4, 3.6, 20); }],
];

// ---- sanctum sides ----
const HALL = 10.6;
const hallBase = (k) => {
  k.block(0.62, 1.1, TILE - 0.02, { x: HW + 0.31, y: -0.48, layer: 'relief', uvs: 1 / 1.6, moss: 0.1, bevel: 0.05 });
  wet(k, 3.1, TILE, HW + 2.15, -0.55, 0);
  k.block(4, 1.6, TILE - 0.02, { x: HW + 5.6, y: -0.6, layer: 'slab', moss: 0.2 });
  k.block(0.9, HALL + 1.4, TILE, { x: HW + 7.6, y: HALL / 2 - 0.2, layer: 'ashlar', moss: 0.22, bevel: 0.02 });
  k.block(0.5, 1.6, TILE - 0.04, { x: HW + 7.05, y: 1.3, layer: 'relief', uvs: 1 / 1.6, moss: 0.08 }); k.block(0.6, 1.1, TILE - 0.04, { x: HW + 7.05, y: 7.2, layer: 'relief', uvs: 1 / 1.1, moss: 0.2 });
};
const column = (k, z) => {
  const x = HW + 4.5;
  k.block(2.2, 0.7, 2.2, { x, z, y: 0.2, base: true, layer: 'slab' }); k.block(1.8, 0.5, 1.8, { x, z, y: 0.88, base: true, layer: 'relief', uvs: 0.7 });
  k.lathe([[0.86, 1.36], [0.92, 1.5], [0.74, 1.72], [0.68, HALL - 2.6], [0.62, HALL - 2.3], [0.8, HALL - 2.0], [1.05, HALL - 1.5]], 26, { x, z, flute: 0.035, moss: 0.12 });
  for (const y of [3.4, 5.9]) k.lathe([[0.71, y], [0.79, y + 0.07], [0.79, y + 0.3], [0.71, y + 0.37]], 26, { x, z, layer: 'gold', moss: 0 });
  k.block(2.3, 0.7, 2.3, { x, z, y: HALL - 1.5, base: true, layer: 'relief', uvs: 0.62 });
};
const SANCTUM = [
  [4, (k) => { hallBase(k); column(k, 0); k.torch(HW + 0.35, 0.1, 2.2, 0.95, { stand: true, power: 1.7 }); }],
  [2.6, (k) => { hallBase(k); k.block(2.6, 1.1, 2.6, { x: HW + 5.0, y: 0.2, base: true, layer: 'relief', uvs: 1 / 1.1 }); k.figure('idol', HW + 5.0, 1.25, 0, 1.75, WATCH, 0, 0, true); for (const z of [-2.1, 2.1]) k.torch(HW + 4.1, 0.2, z, 1.05, { stand: true, power: 1.9 }); }],
  [2, (k) => { hallBase(k); column(k, 0); k.at(HW + 4.4, HALL - 1.6, 0, () => k.vine(-0.9, 0, 0.5, 5.5, 22)); k.crown(HW + 5.5, 0.5, 2.2, 1.0, 0.6, 0.8, 70, { size: 0.32 }); for (let i = 0; i < 4; i++) k.figure('skull', HW + 0.3, 0.07, -2.2 + i * 0.42, 1, k.r.range(1, 2)); }],
];
/** One bay of the hall roof. Open bays let the light in. */
export function vault(k, open) {
  const W = HW + 7.8;
  k.block(W * 2, 0.9, 1.1, { y: HALL - 0.2, layer: 'relief', uvs: 1 / 1.8, moss: 0.15 });
  for (const s of [-1, 1]) { k.block(0.8, 0.7, TILE, { x: s * (HW + 4.5), y: HALL - 0.45, layer: 'slab' }); k.block(4.6, 0.5, TILE - 0.03, { x: s * (W - 2.2), y: HALL + 0.4, layer: 'ashlar', aoLow: 0.5 }); }
  if (!open) k.block(W * 2 - 8, 0.5, TILE - 0.03, { y: HALL + 0.4, layer: 'ashlar', aoLow: 0.5 });
  else { for (let i = 0; i < 7; i++) k.vine(k.r.range(-5, 5), HALL + 0.3, k.r.range(-2.5, 2.5), k.r.range(1.2, 4), 16); for (const s of [-1, 1]) k.crown(s * 5.2, HALL + 0.4, 0, 1.6, 0.5, 2.6, 120, { size: 0.45, bloom: 0.1 }); }
}
export const SIDES = { causeway: CAUSEWAY, jungle: JUNGLE, sanctum: SANCTUM };

// ---- things over the path ----
export function arch(k, biome) {
  k.moss = biome === 'jungle' ? 0.55 : 0.35;
  for (const s of [-1, 1]) { k.block(1.5, 0.7, 1.7, { x: s * (HW + 0.85), base: true, y: -0.1 }); k.at(s * (HW + 0.85), 0.5, 0, () => k.wall(1.25, 4.6, { depth: 1.25, course: 0.66, long: 1.1 })); }
  const n = 9, R = HW + 0.95; // round arch of wedge stones
  for (let i = 0; i <= n; i++) { const a = Math.PI * (i / n), x = -Math.cos(a) * R, y = 5.0 + Math.sin(a) * 2.35; k.block(1.18, 1.35, 1.2, { x, y, rz: Math.PI / 2 - a, layer: i === 4 || i === 5 ? 'relief' : 'slab', uvs: 0.6, moss: 0.4 + Math.sin(a) * 0.35 }); }
  k.block(3.4, 0.5, 1.5, { y: 8.25, moss: 0.7 });
  for (let i = 0; i < 5; i++) k.vine(k.r.range(-3, 3), 6.9, k.r.range(-0.4, 0.4), k.r.range(0.8, 2.3), 14);
  k.crown(0, 8.6, 0, 2.7, 0.5, 0.9, 130, { size: 0.36, bloom: 0.2 });
}
export function canopy(k) {
  for (const s of [-1, 1]) { k.tube([[s * 9, 9.6, 0.5], [s * 5, 10.3, 0], [s * 1.5, 9.7, -0.4], [-s * 0.8, 9.2, 0]], [0.5, 0.36, 0.24, 0.08], 7, { moss: 0.6 }); }
  for (let i = 0; i < 6; i++) k.crown(k.r.range(-6.5, 6.5), k.r.range(9.8, 11.4), k.r.range(-2.4, 2.4), 2.4, 1.1, 2.2, 130, { size: 0.66 });
  for (let i = 0; i < 6; i++) k.vine(k.r.range(-5, 5), 9.4, k.r.range(-2, 2), k.r.range(1.6, 4.6), 20);
}

/** Rock towers that stand in the cloud sea, some with shrines and falls. */
export function spire(k, i) {
  const r = k.r, h = [26, 38, 19, 32][i % 4], R = [6.5, 7.5, 9, 5.5][i % 4], prof = [];
  for (let j = 0; j <= 11; j++) { const u = j / 11; prof.push([R * (1.25 - 0.45 * u) * r.range(0.86, 1.14) * (u > 0.95 ? 0.86 : 1), h * u]); }
  prof.push([R * 0.3, h + 0.6], [0.05, h + 0.7]);
  k.lathe(prof, 16, { layer: 'rock', moss: 0.4, flute: 0.05 });
  for (let j = 0; j < 5; j++) { const a = r() * 6.28; k.lathe([[2.6, 0], [2.3, h * r.range(0.35, 0.6)], [1.9, h * r.range(0.62, 0.8)], [0.1, h * 0.83]], 9, { x: Math.cos(a) * R * 0.85, z: Math.sin(a) * R * 0.85, layer: 'rock', moss: 0.5, flute: 0.07 }); }
  k.crown(0, h + 0.5, 0, R * 0.85, 1.6, R * 0.85, 330, { size: 1.15 }); for (let j = 0; j < 5; j++) { const a = r() * 6.28; k.crown(Math.cos(a) * R * 0.95, h * r.range(0.4, 0.85), Math.sin(a) * R * 0.95, 2, 1.4, 2, 70, { size: 0.95 }); }
  if (i % 2 === 0) { for (let j = 0; j < 4; j++) k.block(6.4 - j * 1.35, 1.5, 6.4 - j * 1.35, { y: h + j * 1.45, base: true, layer: j % 2 ? 'relief' : 'ashlar', uvs: j % 2 ? 1 / 4.5 : 1 / 3, moss: 0.35 }); k.torch(0, h + 5.8, 0, 3, { power: 6 }); }
  else k.fall = { x: 0, y: h * 0.5 - 1, z: R * 1.02, w: 2.6, h };
}

/** Where every run begins: the temple the sun was taken from. Faces -z, so it sits behind the start. */
export function temple(k) {
  k.moss = 0.34; const Z = 13;
  k.block(PATH_W, 0.5, 9, { z: 8, y: -0.25, moss: 0.35 }); // forecourt
  for (const s of [-1, 1]) { k.block(9, 0.5, 14, { x: s * 8.1, y: -0.3, z: 6, moss: 0.6 }); k.block(9, 9, 14, { x: s * 8.1, y: -5, z: 6, layer: 'ashlar', moss: 0.5 }); }
  for (let t = 0; t < 5; t++) { // stepped tiers with an opening for the gate
    const w = 34 - t * 5.4, d = 20 - t * 2.6, y = t * 3.0, zf = Z + t * 1.5, open = t < 2;
    const side = (s, a, b) => k.at(s * (a + b) / 2, y, zf, () => { k.wall(b - a, 2.55, { depth: 1.2, course: 0.85, long: 1.9, moss: 0.35, broken: t > 3 ? 0.4 : 0.12 }); k.block(b - a + 0.2, 0.5, 1.5, { y: 2.78, layer: 'relief', uvs: 1 / 1.5, moss: 0.5 }); }, 0);
    if (open) { side(1, 3.1, w / 2); side(-1, 3.1, w / 2); } else side(1, -w / 2, w / 2);
    if (open) for (const s of [-1, 1]) k.block(w / 2 - 3.5, 2.9, d, { x: s * (w / 4 + 1.75), y: y + 1.45, z: zf + d / 2 + 0.6, layer: 'ashlar', moss: 0.6 });
    else k.block(w - 1.5, 2.9, d, { y: y + 1.45, z: zf + d / 2 + 0.6, layer: 'ashlar', moss: 0.6 });
    for (const s of [-1, 1]) if (t < 5) { k.crown(s * (w / 2 - 1.2), y + 3.2, zf + 0.2, 1.5, 0.7, 0.8, 70, { size: 0.45, bloom: t % 2 ? 0.25 : 0 }); k.at(s * (w / 2 - 2.6), y + 3.0, zf - 0.72, () => k.ivy(0, 0, 0, 2.4, 2.6, 60)); }
  }
  // Gate: jambs, lintel, and the great face above it
  for (const s of [-1, 1]) { k.block(1.5, 5.6, 1.9, { x: s * 3.0, y: 0, z: Z - 0.4, base: true, layer: 'relief', uvs: 1 / 1.9, moss: 0.25 }); k.block(1.9, 0.6, 2.3, { x: s * 3.0, y: 0, z: Z - 0.4, base: true }); k.torch(s * 4.75, 0, Z - 3.0, 1.5, { stand: true, power: 3 }); }
  k.block(8.4, 1.25, 2.1, { y: 6.2, z: Z - 0.4, layer: 'relief', uvs: 1 / 2.4, moss: 0.35 }); k.block(7.0, 0.5, 2.3, { y: 7.05, z: Z - 0.4, layer: 'gold', moss: 0 });
  k.figure('idol', 0, 7.2, Z + 0.4, 1.75);
  // The chamber behind the gate: dark, with one fire at the back
  k.shade = 0.2; k.block(7.4, 6.8, 0.6, { y: 3.2, z: Z + 7, layer: 'ashlar' }); k.block(7.4, 0.5, 8, { y: 6.1, z: Z + 3.6, layer: 'ashlar' }); k.block(7.4, 0.4, 8.4, { y: -0.2, z: Z + 3.2 });
  for (const s of [-1, 1]) k.block(0.6, 6.6, 8, { x: s * 3.5, y: 3, z: Z + 3.6, layer: 'ashlar' }); k.shade = 1;
  // Great empty ring where the sun used to hang
  k.at(0, 17.6, Z + 7, () => { for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; k.block(1.1, 0.8, 0.9, { x: Math.cos(a) * 3.3, y: Math.sin(a) * 3.3, rz: a + Math.PI / 2, layer: 'gold', moss: 0, uvs: 0.4 }); if (i % 2) k.block(0.6, 1.5, 0.5, { x: Math.cos(a) * 4.4, y: Math.sin(a) * 4.4, rz: a + Math.PI / 2, layer: 'gold', moss: 0 }); } });
  for (const s of [-1, 1]) {
    k.block(2.0, 0.9, 2.0, { x: s * 5.8, y: -0.1, z: 3.4, base: true, layer: 'relief', uvs: 0.66 }); k.figure('idol', s * 5.8, 0.78, 3.4, 1.05, s * -0.25);
    k.tree(s * 9.6, -0.2, 6.5, 7.6, { lean: [s * -1.2, -0.8], girth: 0.5, crown: 3.1, leaves: 640, bloom: 0.34, size: 0.46 }); k.crown(s * 8.6, 0.4, 1.8, 1.8, 0.8, 1.4, 170, { size: 0.36, bloom: 0.25 });
    k.fern(s * 4.6, 0, 1.3, 1.0, 10); k.broad(s * 7.4, 0, 1.0, 1.4, 7);
  }
}

// ---- obstacles ----
const topping = (k, w, y, z = 0) => { // blossom by day, iron by night
  for (let i = 0; i < w * 3.2; i++) k.flower(k.r.range(-w / 2, w / 2) * 0.92, y - 0.03, z + k.r.range(-0.2, 0.2), 0.12, k.r());
  for (let i = 0; i < w * 3; i++) k.spike(-w / 2 + ((i + 0.5) / (w * 3)) * w, y - 0.03, z, 0.34, { rx: k.r.range(-0.18, 0.18) });
};
export const HURDLES = [
  (k, w) => { k.block(w, 0.72, 0.62, { base: true, y: 0, layer: 'relief', uvs: 1 / 0.74 / 3, moss: 0.12, warm: 0.25 }); k.block(w + 0.12, 0.2, 0.8, { y: 0.8, layer: 'slab', moss: 0.35 }); topping(k, w, 0.9); },
  (k, w) => { k.at(-w / 2, 0.46, 0, () => k.lathe([[0.02, 0], [0.4, 0.01], [0.46, 0.06], [0.42, 0.16], [0.4, w - 0.16], [0.46, w - 0.06], [0.4, w - 0.01], [0.02, w]], 18, { flute: 0.045, moss: 0.4 }), 0, 0, -Math.PI / 2); for (let x = -w / 2 + 0.5; x < w / 2; x += 1.4) k.block(0.5, 0.26, 1.15, { x, y: 0.1, moss: 0.5, ry: k.r.range(-0.3, 0.3) }); for (let i = 0; i < w * 1.4; i++) k.fern(k.r.range(-w / 2, w / 2), 0.05, 0.45, 0.4, 6); topping(k, w * 0.8, 0.86); },
  (k, w) => { k.tube([[-w / 2, 0.42, 0.04], [-w / 6, 0.47, -0.05], [w / 6, 0.43, 0.05], [w / 2, 0.46, 0]], [0.43, 0.4, 0.41, 0.37], 12, { moss: 0.55 }); for (let i = 0; i < w * 1.3; i++) { const x = k.r.range(-w / 2, w / 2) * 0.85, a = k.r.range(-0.9, 0.9); k.tube([[x, 0.6, 0], [x + 0.1, 0.85, a * 0.25], [x + 0.18, 1.02, a * 0.42]], [0.09, 0.06, 0.01], 5); } topping(k, w * 0.9, 0.84); },
];
export const BEAMS = [
  (k, w) => { const h = w / 2 + 0.05; for (const s of [-1, 1]) k.block(0.42, 3.3, 0.7, { x: s * h, base: true, y: 0, layer: 'relief', uvs: 0.7, moss: 0.25 }); k.block(w + 0.7, 0.95, 0.75, { y: 1.62, layer: 'relief', uvs: 1 / 0.95 / 3, moss: 0.1, warm: 0.25 }); k.block(w + 0.4, 0.3, 0.9, { y: 1.27, layer: 'gold', moss: 0 }); k.block(w + 0.9, 0.9, 0.85, { y: 2.65, layer: 'slab', moss: 0.45 }); k.crown(0, 3.15, 0, w * 0.45, 0.25, 0.4, 24 * w, { size: 0.26, bloom: 0.3 }); for (let x = -w / 2 + 0.2; x < w / 2; x += 0.42) k.spike(x, 1.15, 0, 0.26, { rx: Math.PI }); },
  (k, w) => { const h = w / 2 + 0.05; for (const s of [-1, 1]) k.tube([[s * h, -0.1, 0], [s * h, 1.7, 0.08], [s * h, 3.4, -0.05]], [0.26, 0.2, 0.17], 8, { moss: 0.5 }); for (const [y, r0] of [[1.42, 0.3], [1.98, 0.27], [2.5, 0.25]]) k.tube([[-h - 0.35, y, 0.06], [0, y - 0.03, -0.05], [h + 0.35, y + 0.03, 0.04]], [r0, r0 * 0.94, r0], 9, { moss: 0.45 }); k.ivy(0, 2.7, -0.28, w, 1.5, 34 * w); k.at(0, 0, 0, () => k.ivy(0, 2.7, -0.28, w, 1.5, 34 * w), Math.PI); for (let x = -w / 2 + 0.2; x < w / 2; x += 0.5) k.spike(x, 1.16, 0.02, 0.26, { rx: Math.PI }); },
];
export const PILLARS = [
  (k) => { k.block(1.95, 0.75, 1.5, { base: true, layer: 'relief', uvs: 0.45, moss: 0.25, warm: 0.2 }); k.figure('idol', 0, 0.72, 0.05, 1.0, Math.PI); k.block(1.8, 0.3, 1.35, { y: 2.88, layer: 'gold', moss: 0 }); k.block(1.4, 0.4, 1.1, { y: 3.2, moss: 0.6 }); k.crown(0, 3.45, 0, 0.7, 0.3, 0.6, 46, { size: 0.26, bloom: 0.4 }); },
  (k) => { k.block(1.95, 0.45, 1.6, { base: true, moss: 0.5 }); k.lathe([[0.88, 0.42], [0.92, 0.56], [0.76, 0.7], [0.72, 2.9], [0.66, 3.35], [0.05, 3.2]], 22, { flute: 0.04, jag: 0.16, moss: 0.35 }); k.lathe([[0.77, 1.5], [0.85, 1.56], [0.85, 1.96], [0.77, 2.02]], 22, { layer: 'relief', moss: 0 }); k.ivy(0, 2.9, -0.72, 1.2, 2, 46); k.at(0, 0, 0, () => k.ivy(0, 3, -0.74, 1.2, 2.2, 60), Math.PI); },
  (k) => { let y = 0; for (const [w, h] of [[1.9, 0.95], [1.65, 0.9], [1.4, 0.85]]) { k.block(w, h - 0.02, w * 0.8, { y, base: true, ry: k.r.range(-0.07, 0.07), layer: 'relief', uvs: 1 / (h * 1.0) / 3, moss: 0.2, warm: 0.25 }); y += h; } k.torch(0, y, 0, 1.25, { power: 2 }); },
];
export function gallows(k) { // frame for the swinging hazard
  for (const s of [-1, 1]) { k.block(0.85, 0.7, 1.2, { x: s * (HW + 0.35), base: true, moss: 0.5 }); k.tube([[s * (HW + 0.35), 0.5, 0], [s * (HW + 0.3), 3, 0.05], [s * (HW + 0.2), 5.7, 0]], [0.27, 0.23, 0.2], 9, { moss: 0.3 }); k.tube([[s * (HW + 0.25), 4.2, 0], [s * (HW - 1.0), 5.4, 0]], [0.13, 0.11], 6); }
  k.tube([[-HW - 1, 5.5, 0], [0, 5.58, 0], [HW + 1, 5.5, 0]], [0.27, 0.25, 0.27], 10, { moss: 0.35 });
  for (const x of [-0.3, 0.3]) k.lathe([[0.31, -0.09], [0.36, -0.05], [0.36, 0.05], [0.31, 0.09]], 14, { x, y: 5.57, rz: Math.PI / 2, layer: 'gold' });
  for (let i = 0; i < 3; i++) k.vine(k.r.range(-3, 3), 5.4, 0, k.r.range(0.6, 1.3), 10);
}
/** Hangs from its pivot at y = 0. A flower-wrapped log by day, an iron crescent by night. */
export function pendulum(k) {
  k.tube([[0, 0, 0], [0, -2, 0.02], [0, -3.9, 0]], [0.08, 0.075, 0.09], 7, { layer: 'wood' });
  k.at(0, -4.45, 0, () => {
    k.at(0, 0, 0, () => k.lathe([[0.02, -0.82], [0.46, -0.8], [0.5, -0.7], [0.47, 0], [0.5, 0.7], [0.46, 0.8], [0.02, 0.82]], 16, { layer: 'wood', mode: DAY, moss: 0.4 }), 0, 0, Math.PI / 2);
    k.crown(0, 0.1, 0, 0.78, 0.5, 0.52, 80, { size: 0.24, bloom: 0.75 });
    // crescent blade, built as a thin fan
    for (let i = 0; i < 9; i++) { const a = Math.PI * (1.12 + (i / 8) * 0.76), R = 0.98; k.block(0.34, 0.62, i % 8 ? 0.1 : 0.07, { x: Math.cos(a) * R * 0.95, y: Math.sin(a) * R * 0.72 + 0.52, rz: a + Math.PI / 2, layer: 'gold', mode: NIGHT, moss: 0, bevel: 0.045, tint: 0.45, rough: 0.004 }); }
    k.block(1.25, 0.34, 0.16, { y: 0.16, layer: 'gold', mode: NIGHT, moss: 0, tint: 0.5 });
  });
}

export const makeKit = (seed, detail) => new Kit(seed, detail);
export { HALL };
