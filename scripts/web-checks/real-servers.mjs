// node scripts/web-checks/real-servers.mjs [--json]
// The code behind /api/uptime-check against real sockets: DNS, TCP, TLS and HTTP servers with known faults, all on this machine.
// Needs openssl (3.x). Names resolve to 127.0.0.1 and ports are mapped here; nothing else differs from production. No internet used,
// except the lookup of a name under .invalid, which can never exist (RFC 6761). The silent DNS server is a simulated error code.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { head, uptime } from '../../api/_web-checks.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uptime-')), f = (n) => path.join(dir, n), ssl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: 'pipe' });
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';
ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-subj', '/O=Bench CA/CN=Bench CA', '-days', '30');
fs.writeFileSync(f('index.txt'), ''); fs.writeFileSync(f('serial'), '01');
fs.writeFileSync(f('ca.cnf'), `[ca]\ndefault_ca=d\n[d]\nnew_certs_dir=${dir}\ndatabase=${f('index.txt')}\nserial=${f('serial')}\ndefault_md=sha256\npolicy=p\ncopy_extensions=copy\nunique_subject=no\n[p]\ncommonName=supplied\n`);
function cert(name, host, from, to) {
  ssl('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${name}.key`, '-out', `${name}.csr`, '-subj', `/CN=${host}`, '-addext', `subjectAltName=DNS:${host}`);
  ssl('ca', '-batch', '-config', 'ca.cnf', '-cert', 'ca.pem', '-keyfile', 'ca.key', '-in', `${name}.csr`, '-out', `${name}.pem`, '-startdate', day(from), '-enddate', day(to), '-notext');
  return { key: fs.readFileSync(f(`${name}.key`)), cert: fs.readFileSync(f(`${name}.pem`)) };
}
const HOST = 'site.test', good = cert('good', HOST, -1, 20), ca = fs.readFileSync(f('ca.pem'));
ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'self.key', '-out', 'self.pem', '-subj', `/CN=${HOST}`, '-addext', `subjectAltName=DNS:${HOST}`, '-days', '20');
const open = [], listen = (s) => new Promise((r) => { open.push(s); s.on('connection', (c) => { c.on('error', () => {}); open.push({ close: () => c.destroy() }); }); s.on('error', () => {}); s.listen(0, '127.0.0.1', () => r(s.address().port)); });
const reply = (status, headers = {}, body = 'ok') => (q, r) => { r.writeHead(status, headers); r.end(body); };
const web = (h, c = good) => listen(https.createServer(c, h)), raw = (h) => listen(net.createServer(h));
const closed = await listen(net.createServer()); await new Promise((r) => open.at(-1).close(r));

const S = 'https://site.test/', okPort = await web(reply(200));
// [case, what a correct answer says, port, options]
const cases = [
  ['healthy site', { up: true, ok: true, status: 200 }, okPort],
  ['asks for a login (401)', { up: true, ok: false, status: 401 }, await web(reply(401))],
  ['page not found (404)', { up: true, ok: false, status: 404 }, await web(reply(404))],
  ['headers after 0.6 s', { up: true, ok: true, status: 200 }, await web((q, r) => setTimeout(reply(200), 600, q, r))],
  ['body that never ends', { up: true, ok: true, status: 200 }, await web((q, r) => { r.writeHead(200); r.write('x'); })],
  ['five redirects, then a page', { up: true, ok: true, status: 200 }, await web((q, r) => { const n = Number(q.url.slice(1) || 0); (n < 5 ? reply(302, { location: `/${n + 1}` }) : reply(200))(q, r); })],
  ['server error (500)', { up: false, reason: 'server_error', status: 500 }, await web(reply(500))],
  ['unavailable (503)', { up: false, reason: 'server_error', status: 503 }, await web(reply(503))],
  ['name does not exist', { up: false, reason: 'dns_not_found', stage: 'dns' }, okPort, { url: 'https://no-such-site.invalid/', lookup: dns.lookup }],
  ['DNS server gives no answer', { up: false, reason: 'dns_error', stage: 'dns' }, okPort, { lookup: (h, o, cb) => setImmediate(cb, Object.assign(new Error('getaddrinfo EAI_AGAIN site.test'), { code: 'EAI_AGAIN' })) }],
  ['closed port', { up: false, reason: 'connection_refused', stage: 'connect' }, closed],
  ['accepts, never answers HTTP', { up: false, reason: 'timeout', stage: 'response' }, await web(() => {})],
  ['accepts TCP, never answers TLS', { up: false, reason: 'timeout', stage: 'tls' }, await raw(() => {})],
  ['closes without answering', { up: false, reason: 'connection_reset', stage: 'response' }, await web((q) => q.socket.destroy())],
  ['answers something that is not HTTP', { up: false, reason: 'invalid_response', stage: 'response' }, await raw((s) => s.write('SSH-2.0-OpenSSH_9.6\r\n')), { url: 'http://site.test/' }],
  ['plain HTTP on the HTTPS port', { up: false, reason: 'tls_error', stage: 'tls' }, await listen(http.createServer(reply(200)))],
  ['expired certificate', { up: false, reason: 'invalid_certificate', problem: 'CERT_HAS_EXPIRED' }, await web(reply(200), cert('old', HOST, -40, -2))],
  ['certificate not valid yet', { up: false, reason: 'invalid_certificate', problem: 'CERT_NOT_YET_VALID' }, await web(reply(200), cert('early', HOST, 2, 20))],
  ['certificate for another name', { up: false, reason: 'invalid_certificate', problem: 'ERR_TLS_CERT_ALTNAME_INVALID' }, await web(reply(200), cert('other', 'other.test', -1, 20))],
  ['self-signed certificate', { up: false, reason: 'invalid_certificate', problem: 'DEPTH_ZERO_SELF_SIGNED_CERT' }, await web(reply(200), { key: fs.readFileSync(f('self.key')), cert: fs.readFileSync(f('self.pem')) })],
  ['HEAD, on a server that refuses GET', { up: true, ok: true, status: 200 }, await web((q, r) => reply(q.method === 'HEAD' ? 200 : 405)(q, r)), { method: 'HEAD' }],
  ['redirects until its cookie comes back', { up: true, ok: true, status: 200 }, await web((q, r) => (/seen=1/.test(q.headers.cookie || '') ? reply(200) : reply(302, { location: '/', 'set-cookie': 'seen=1; Path=/; HttpOnly' }))(q, r))],
  ['drops the first connection, then answers', { up: true, ok: true, status: 200, attempts: 2 }, await (() => { let n = 0; return web((q, r) => (n++ ? reply(200)(q, r) : q.socket.destroy())); })()],
  ['redirect loop', { up: false, reason: 'too_many_redirects' }, await web(reply(302, { location: '/' }))],
  ['redirect into a private network', { up: false, reason: 'redirect_refused' }, await web(reply(302, { location: 'http://10.0.0.1/' }))],
];
const local = (h, o, cb) => setImmediate(() => (o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)));
const rows = [];
for (const [name, want, port, o = {}] of cases) {
  const { body } = await uptime(o.url || S, { budget: 2000, pause: 50, method: o.method, get: (u, left, sent) => head(u, left, { ...sent, port, lookup: o.lookup || local, ...(u.protocol === 'https:' ? { ca } : {}) }) });
  const got = { ...body, problem: body.tls?.problem }, wrong = Object.keys(want).filter((k) => got[k] !== want[k]);
  rows.push({ case: name, right: !wrong.length, want, got: Object.fromEntries(['up', 'ok', 'reason', 'stage', 'status', 'problem'].filter((k) => got[k] != null).map((k) => [k, got[k]])), upDownRight: got.up === want.up });
}
open.forEach((s) => s.close()); fs.rmSync(dir, { recursive: true });
if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 1));
else for (const r of rows) console.log(r.right ? 'ok   ' : 'WRONG', r.case.padEnd(36), JSON.stringify(r.got));
console.log(`up or down: ${rows.filter((r) => r.upDownRight).length} of ${rows.length}; every expected field: ${rows.filter((r) => r.right).length} of ${rows.length}`);
assert.ok(rows.every((r) => r.right));
process.exit(0);
