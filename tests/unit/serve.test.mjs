import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../tools/serve.mjs', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'sunthief-')), kids = [];
const start = (...args) => new Promise((ok, no) => { const k = spawn(process.execPath, [script, ...args], { env: { ...process.env, CERTS: dir } }); kids.push(k); k.stdout.once('data', () => ok(k)); k.once('exit', (c) => no(new Error(`exited ${c}`))); });
// `path` goes out exactly as written, as a hostile client would send it.
const get = (lib, port, path, method = 'GET') => new Promise((ok, no) => { lib.request({ host: '127.0.0.1', port, path, method, rejectUnauthorized: false }, (r) => { let body = ''; r.on('data', (d) => { body += d; }).on('end', () => ok({ status: r.statusCode, body, type: r.headers['content-type'] })); }).on('error', no).end(); });
const LAN = 18443, LOCAL = 14173;

before(async () => {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=test', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' });
  copyFileSync(join(dir, 'cert.pem'), join(dir, 'root.pem'));
  await Promise.all([start('--lan', String(LAN)), start(String(LOCAL))]);
});
after(() => { for (const k of kids) k.kill(); rmSync(dir, { recursive: true, force: true }); });

test('--lan serves the game and the public root over https, and nothing else', async () => {
  const home = await get(https, LAN, '/'); assert.equal(home.status, 200); assert.match(home.body, /<title>Sunthief<\/title>/);
  const trust = await get(https, LAN, '/trust'); assert.match(trust.body, /BEGIN CERTIFICATE/); assert.doesNotMatch(trust.body, /PRIVATE/); assert.equal(trust.type, 'application/x-x509-ca-cert');
  for (const p of ['/dev/view.html', '/../package.json', '/..%2f.certs%2fkey.pem', '/%2e%2e/%2e%2e/etc/passwd', '/.certs/key.pem', '/..%5c..%5cpackage.json', '/%00']) { const r = await get(https, LAN, p); assert.ok(r.status >= 400, `${p} gave ${r.status}`); assert.doesNotMatch(r.body, /PRIVATE|root:/); }
});

test('malformed requests do not stop either server', async () => {
  for (const [lib, port] of [[https, LAN], [http, LOCAL]]) {
    for (const p of ['/%', '/%E0%A4%A', '//', '/' + 'a'.repeat(5000)]) assert.ok((await get(lib, port, p)).status >= 200);
    assert.equal((await get(lib, port, '/', 'POST')).status, 405); assert.equal((await get(lib, port, '/', 'HEAD')).body, ''); assert.equal((await get(lib, port, '/')).status, 200);
  }
});

/** How many times the process has the big model file open. Linux build machines may not have lsof. */
function opened(pid) {
  if (process.platform === 'linux') return readdirSync(`/proc/${pid}/fd`).filter((fd) => { try { return readlinkSync(`/proc/${pid}/fd/${fd}`).includes('sculpts.bin'); } catch { return false; } }).length;
  return execFileSync('lsof', ['-nP', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter((l) => l.includes('sculpts.bin')).length;
}

test('interrupted downloads do not leave files open', { skip: process.platform === 'win32' }, async () => {
  const pid = kids.find((k) => k.spawnargs.includes('--lan')).pid;
  const drop = () => new Promise((ok) => { const r = https.get({ host: '127.0.0.1', port: LAN, path: '/assets/sculpts.bin', rejectUnauthorized: false }, (res) => res.once('data', () => { r.destroy(); ok(); })); r.on('error', ok); });
  for (let i = 0; i < 30; i++) await drop();
  for (let i = 0; i < 20 && opened(pid) > 0; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(opened(pid), 0);
});

test('a missing certificate file stops --lan at the start, by name', async () => {
  const bare = mkdtempSync(join(tmpdir(), 'sunthief-')); for (const f of ['key.pem', 'cert.pem']) copyFileSync(join(dir, f), join(bare, f));
  const k = spawn(process.execPath, [script, '--lan', '18444'], { env: { ...process.env, CERTS: bare } }); const late = setTimeout(() => k.kill(), 5000); let err = ''; k.stderr.on('data', (d) => { err += d; });
  assert.equal(await new Promise((r) => k.once('close', r)), 1); clearTimeout(late); assert.match(err, /root\.pem/); rmSync(bare, { recursive: true, force: true });
});

test('without --lan the server listens on this computer only, and keeps /dev/', async () => {
  assert.equal((await get(http, LOCAL, '/dev/view.html')).status, 200); assert.equal((await get(http, LOCAL, '/trust')).status, 404);
  const { networkInterfaces } = await import('node:os'), out = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal);
  if (out) await assert.rejects(new Promise((ok, no) => { http.get({ host: out.address, port: LOCAL, timeout: 2000 }, ok).on('error', no).on('timeout', function () { this.destroy(new Error('timeout')); }); }));
});
