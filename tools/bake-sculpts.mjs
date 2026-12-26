// Meshes every sculpt and packs them into app/assets/sculpts.bin.
// Layout: uint32 header length, JSON header, then 4-byte aligned arrays.
import { mkdir, writeFile } from 'node:fs/promises';
import { BONES, PAINT, runner } from './sculpt/runner.mjs';
import { G_BONES, boulder, guardian, idol, relic, skull } from './sculpt/stone.mjs';

// The `Lite` meshes are for the low and medium tiers: phones spend most of a frame on triangles.
const items = { runner: runner(), guardian: guardian(), idol: idol(), boulder: boulder(), skull: skull(), relic: relic(), runnerLite: runner(0.0155), guardianLite: guardian(0.075), idolLite: idol(0.08), skullLite: skull(0.032), relicLite: relic(0.014) };
const chunks = [], head = { meshes: {}, bones: { runner: BONES, guardian: G_BONES }, paint: PAINT };
let at = 0;
const put = (arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4; const off = at; chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; return { off, n: arr.length, t: arr.constructor.name }; };
for (const [name, m] of Object.entries(items)) {
  const n = m.pos.length / 3, nrm = new Int8Array(n * 4);
  for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) nrm[v * 4 + c] = Math.round(m.nrm[v * 3 + c] * 127);
  const out = { pos: put(m.pos), nrm: put(nrm), tone: put(m.tone), idx: put(n < 65536 ? new Uint16Array(m.idx) : m.idx) };
  for (const k of ['skinIdx', 'skinWt', 'paint']) if (m[k]) out[k] = put(m[k]);
  head.meshes[name] = out;
  console.log(name.padEnd(9), n, 'vertices', m.idx.length / 3, 'triangles');
}
let json = JSON.stringify(head); json += ' '.repeat((4 - ((json.length + 4) % 4)) % 4);
const len = Buffer.alloc(4); len.writeUInt32LE(json.length);
await mkdir(new URL('../app/assets/', import.meta.url), { recursive: true });
const all = Buffer.concat([len, Buffer.from(json), ...chunks]);
await writeFile(new URL('../app/assets/sculpts.bin', import.meta.url), all);
console.log((all.length / 1048576).toFixed(2), 'MB');
