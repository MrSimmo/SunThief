// Lists every file in app/ with a content hash, for the service worker.
//   node tools/build-precache.mjs          write app/precache.js
//   node tools/build-precache.mjs --check  fail if it is out of date
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../app/', import.meta.url)), SKIP = new Set(['sw.js', 'precache.js', '.nojekyll']);
const entries = (await readdir(root, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => relative(root, join(e.parentPath, e.name)).split(sep).join('/')).filter((f) => !SKIP.has(f)).sort();
const sum = (data) => createHash('sha256').update(data).digest('hex');
// './' is index.html as the host serves it for the folder.
const files = await Promise.all(entries.map(async (f) => [f === 'index.html' ? './' : './' + f, sum(await readFile(join(root, f))).slice(0, 16)]));
const version = sum(JSON.stringify(files) + sum(await readFile(join(root, 'sw.js')))).slice(0, 12);
const out = `// Written by tools/build-precache.mjs. Do not edit.\nself.PRECACHE = { version: '${version}', files: [\n${files.map((f) => '  ' + JSON.stringify(f)).join(',\n')},\n] };\n`;
const at = join(root, 'precache.js');
if (process.argv.includes('--check')) { if ((await readFile(at, 'utf8').catch(() => '')) !== out) { console.error('app/precache.js is out of date. Run: npm run precache'); process.exit(1); } console.log('precache is current'); }
else { await writeFile(at, out); console.log(`${files.length} files listed`); }
