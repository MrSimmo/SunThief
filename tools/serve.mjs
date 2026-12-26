// Dev server for app/. Optional second argument serves it under a sub-path, as GitHub Pages does.
//   node tools/serve.mjs [port] [/base/]
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../app/', import.meta.url));
const tools = fileURLToPath(new URL('./dev/', import.meta.url));
const port = Number(process.argv[2] ?? 4173);
const base = process.argv[3] ?? '/';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8',
};

http.createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(base)) { res.writeHead(404).end('Not found'); return; }
  // /dev/ serves tools/dev/, which is never deployed.
  const rel = path.slice(base.length), dev = rel.startsWith('dev/'), home = dev ? tools : root;
  let file = normalize(join(home, dev ? rel.slice(4) : rel));
  if (!(file + sep).startsWith(home)) { res.writeHead(403).end(); return; }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const { size } = await stat(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'no-cache' });
    createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Sunthief on http://localhost:${port}${base}`));
