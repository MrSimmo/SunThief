// Copies the pinned three.js build and the few add-ons the game imports into app/vendor/,
// so the deployed site never needs node_modules or another origin (ADR-0001).
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/three');
const out = join(root, 'app/vendor/three');

const BUILD = ['three.core.js', 'three.nodes.js', 'three.webgpu.js', 'three.tsl.js'];
const ADDONS = [
  'tsl/display/BloomNode.js',
  'tsl/display/GTAONode.js',
  'tsl/display/GodraysNode.js',
  'tsl/display/SSRNode.js',
  'tsl/display/FXAANode.js',
];

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const f of BUILD) await cp(join(src, 'build', f), join(out, f));
await cp(join(src, 'LICENSE'), join(out, 'LICENSE'));

// Follow relative imports so add-on helpers come along automatically.
const seen = new Set();
async function addon(rel) {
  rel = normalize(rel);
  if (seen.has(rel)) return;
  seen.add(rel);
  const code = await readFile(join(src, 'examples/jsm', rel), 'utf8');
  await mkdir(dirname(join(out, 'addons', rel)), { recursive: true });
  await writeFile(join(out, 'addons', rel), code);
  for (const m of code.matchAll(/from\s+'(\.[^']+)'/g)) await addon(join(dirname(rel), m[1]));
}
for (const a of ADDONS) await addon(a);

const { version } = JSON.parse(await readFile(join(src, 'package.json'), 'utf8'));
await writeFile(join(out, 'VERSION'), version + '\n');
console.log(`three ${version}: ${BUILD.length} build files, ${seen.size} add-on files`);
