// Dev server for app/.
//   node tools/serve.mjs [port] [/base/]          this computer only, http, port 4173
//   node tools/serve.mjs --lan [port] [/base/]    the local network, https, port 8443
// The second form needs .certs/cert.pem and .certs/key.pem (see README.md, "Try it on a phone or tablet").
import http from 'node:http';
import https from 'node:https';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { pipeline } from 'node:stream';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../app/', import.meta.url));
const tools = fileURLToPath(new URL('./dev/', import.meta.url));
const certs = process.env.CERTS ?? fileURLToPath(new URL('../.certs/', import.meta.url));
const lan = process.argv.includes('--lan'), args = process.argv.slice(2).filter((a) => a !== '--lan');
const port = Number(args[0] ?? (lan ? 8443 : 4173));
const base = args[1] ?? '/';
// Read at the start, so anything missing is reported now and not on a phone's first request.
const [key, cert, trust] = lan ? ['key.pem', 'cert.pem', 'root.pem'].map((f) => readFileSync(join(certs, f))) : [];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8',
};

async function answer(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end('Bad request'); return; }
  // The public half of the mkcert root, so a phone can be told to trust this server.
  if (lan && path === '/trust') { res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="sunthief-root.crt"' }).end(trust); return; }
  if (!path.startsWith(base)) { res.writeHead(404).end('Not found'); return; }
  // /dev/ serves tools/dev/, which is never deployed and never offered to the network.
  const rel = path.slice(base.length), dev = !lan && rel.startsWith('dev/'), home = dev ? tools : root;
  let file = normalize(join(home, dev ? rel.slice(4) : rel));
  if (!(file + sep).startsWith(home)) { res.writeHead(403).end(); return; }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const { size } = await stat(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') res.end(); else pipeline(createReadStream(file), res, () => {}); // unlike pipe(), closes the file when the client leaves early
  } catch { res.writeHead(404).end('Not found'); }
}

if (lan) {
  const server = https.createServer({ key, cert }, answer);
  server.setTimeout(60_000); // drop clients that connect and then stall
  server.listen(port, '0.0.0.0', () => { for (const list of Object.values(networkInterfaces())) for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`Sunthief on https://${a.address}:${port}${base}`); });
} else http.createServer(answer).listen(port, '127.0.0.1', () => console.log(`Sunthief on http://localhost:${port}${base}`));
