// node scripts/web-checks/test.mjs — uptime-check, name-check and exchange-rate, with the network mocked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseUptime, parseUptimeCall, uptime, parseName, nameCheck, reservedReason, parsePairs, parseEcb, exchange } from '../../api/_web-checks.js';
import checks from '../../api/_web-checks-svc.js';
import data from '../../api/data.js';

// Uptime
for (const bad of ['', 'http://127.0.0.1/', 'http://localhost', 'http://[::1]/', 'http://169.254.169.254/latest/', 'ftp://a.com', 'https://a.com https://b.com', 'http://user:pw@a.com']) assert.ok(parseUptime(bad).error, bad);
assert.equal(parseUptime('example.com/x').input, 'https://example.com/x');
const tls = { valid: true }, site = (map) => async (u) => { const r = map[u.href]; if (r instanceof Error) throw r; return { headers: {}, tls, ms: 5, ...r }; };
const err = (code) => Object.assign(new Error(code), { code });
const run = async (map, u = 'https://a.com/') => uptime(u, { get: site(map), pause: 1 });
assert.deepEqual([(await run({ 'https://a.com/': { status: 200 } })).body.up, (await run({ 'https://a.com/': { status: 404 } })).body.ok, (await run({ 'https://a.com/': { status: 404 } })).body.up], [true, false, true]);
assert.equal((await run({ 'https://a.com/': { status: 503 } })).body.reason, 'server_error');
assert.equal((await run({ 'https://a.com/': { status: 200, tls: { valid: false } } })).body.reason, 'invalid_certificate');
for (const [c, r] of [['ENOTFOUND', 'dns_not_found'], ['EAI_AGAIN', 'dns_error'], ['HPE_INVALID_CONSTANT', 'invalid_response'], ['ECONNREFUSED', 'connection_refused'], ['TIMEOUT', 'timeout']]) assert.equal((await run({ 'https://a.com/': err(c) })).body.reason, r);
const inside = await run({ 'https://a.com/': new Error('address is not public') }); assert.equal(inside.delivered, false, 'private address: not charged');
const hop = await run({ 'https://a.com/': { status: 301, headers: { location: 'http://10.0.0.1/' } } }); assert.equal(hop.body.reason, 'redirect_refused'); assert.equal(hop.body.redirects[0].to, null);
assert.equal((await run({ 'https://a.com/': { status: 302, headers: { location: '/' } } })).body.reason, 'too_many_redirects');

// Checked once more before we say it is down, and cookies stay with the host that set them
let calls = 0; const seen = [];
const flaky = await uptime('https://a.com/', { pause: 1, get: async () => { if (!calls++) throw err('ECONNRESET'); return { status: 200, headers: {}, tls, ms: 5 }; } });
assert.deepEqual([flaky.body.up, flaky.body.attempts, flaky.body.first_attempt.reason], [true, 2, 'connection_reset']);
calls = 0; const gone = await uptime('https://a.com/', { pause: 1, get: async () => { calls++; throw err('ENOTFOUND'); } });
assert.deepEqual([calls, gone.body.attempts], [1, undefined], 'a name that does not exist is not asked twice');
await uptime('https://a.com/', { get: async (u, left, o) => { seen.push([u.host, o.cookie]); return seen.length === 1 ? { status: 302, headers: { location: '/b', 'set-cookie': ['k=v; Secure'] }, tls, ms: 1 } : seen.length === 2 ? { status: 302, headers: { location: 'https://b.com/' }, tls, ms: 1 } : { status: 200, headers: {}, tls, ms: 1 }; } });
assert.deepEqual(seen, [['a.com', undefined], ['a.com', 'k=v'], ['b.com', undefined]]);

// Name
assert.equal(parseName('Acme Robotics, Inc.').input.slug, 'acmerobotics'); assert.equal(parseName('Café & Co').input.slug, 'cafeand'); assert.equal(parseName('Cisco').input.slug, 'cisco'); assert.ok(parseName('!').error);
const io = { ns: async (d) => { if (d === 'acme.com') return ['ns1']; throw err('ENOTFOUND'); }, fetch: async (u) => ({ status: /acme\.net$/.test(u) || /github/.test(u) ? 200 : /acme\.dev$/.test(u) ? 500 : 404 }) };
const n = (await nameCheck(parseName('Acme').input, io)).body, st = Object.fromEntries(n.domains.map((d) => [d.domain, d.status]));
assert.deepEqual([st['acme.com'], st['acme.net'], st['acme.org'], st['acme.io'], st['acme.dev']], ['registered', 'registered', 'available', 'likely_available', 'likely_available']);
assert.equal(n.handles[0].status, 'taken'); assert.equal(n.first_free, 'acme.ai');
assert.ok(!n.domains.some((d) => d.may_be_reserved), 'a normal name is not flagged');
// Reserved names: the registry has no record (404), so they look free. They are flagged and first_free skips them.
assert.equal(reservedReason('whois', 'dev'), 'registry_operations_name'); assert.equal(reservedReason('whois', 'com'), null); assert.equal(reservedReason('nic', 'app'), 'registry_operations_name'); assert.equal(reservedReason('nic', 'org'), null);
assert.equal(reservedReason('qx', 'io'), 'two_character_name'); assert.equal(reservedReason('getqx', 'com'), null); assert.equal(reservedReason('acme', 'app'), null);
const none = { ns: async () => { throw err('ENOTFOUND'); }, fetch: async () => ({ status: 404 }) };
const q = (await nameCheck(parseName('QX').input, none)).body, qd = Object.fromEntries(q.domains.map((d) => [d.domain, d]));
assert.equal(qd['qx.com'].status, 'available'); assert.equal(qd['qx.com'].may_be_reserved, true); assert.equal(qd['qx.com'].reserved_reason, 'two_character_name');
assert.equal(qd['qx.io'].may_be_reserved, true, 'likely_available is flagged too'); assert.equal(qd['getqx.com'].may_be_reserved, undefined);
assert.equal(q.first_free, 'getqx.com', 'first_free skips names that may be reserved');
const w = (await nameCheck(parseName('Whois').input, none)).body, wd = Object.fromEntries(w.domains.map((d) => [d.domain, d]));
assert.equal(wd['whois.dev'].reserved_reason, 'registry_operations_name'); assert.equal(wd['whois.com'].may_be_reserved, undefined); assert.equal(w.first_free, 'whois.com');
const taken = (await nameCheck(parseName('QX').input, { ns: async () => ['ns1'], fetch: async () => ({ status: 200 }) })).body;
assert.ok(!taken.domains.some((d) => d.may_be_reserved), 'registered names are not flagged');
assert.equal((await nameCheck(parseName('Acme').input, { ns: async () => { throw err('ESERVFAIL'); }, fetch: async () => { throw err('x'); } })).delivered, false, 'nothing read, nothing charged');

// Rates
const xml = `<Cube time='2026-12-29'>${['USD', 'JPY', 'GBP', 'BRL', 'CHF', 'CAD', 'AUD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'TRY', 'CNY', 'HKD', 'IDR', 'ILS', 'INR'].map((c, i) => `<Cube currency='${c}' rate='${i + 2}'/>`).join('')}</Cube>`;
assert.equal(parseEcb(xml).rates.USD, 2); assert.throws(() => parseEcb('<html>'));
const x = (await exchange(parsePairs('eur-usd,USD/JPY,USD-XXX').input, { fetch: async () => ({ ok: true, text: async () => xml }) })).body;
assert.deepEqual(x.results.map((r) => r.rate), [2, 1.5, undefined]); assert.ok(parsePairs('USD').error); assert.ok(parsePairs(Array(21).fill('USD-EUR').join()).error);

// Every service through the shared function: the 402, the catalogs and OpenAPI agree; never on the launch price.
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../../public/${p}`, import.meta.url)));
const x402 = read('.well-known/x402'), openapi = read('openapi.json'), market = read('x402market-manifest.json'), rewrites = JSON.parse(fs.readFileSync(new URL('../../vercel.json', import.meta.url))).rewrites;
const ask = async (url) => { const o = {}; const res = { setHeader() {}, status(c) { o.status = c; return res; }, json(b) { o.json = b; } }; await data({ method: 'GET', url, headers: {} }, res); return o; };
for (const [s, price] of [['uptime-check', '10000'], ['name-check', '20000'], ['exchange-rate', '10000'], ['weather', null]]) {
  assert.ok(checks[s] || s === 'weather'); assert.ok(rewrites.some((r) => r.source === `/api/${s}` && r.destination === `/api/data?service=${s}`));
  for (const url of [`/api/${s}`, `/api/data?service=${s}`]) {
    const r = await ask(url), url402 = `https://leandrocaladoferreira.com/api/${s}`;
    assert.equal(r.status, 402); assert.equal(r.json.resource.url, url402); assert.ok(r.json.input_required);
    assert.ok(r.json.resource.description.length <= 500 && r.json.resource.tags.length <= 5 && r.json.resource.serviceName.length <= 32);
    if (!price) continue;
    const usd = Number(price) / 1e6, entry = x402.resources.find((e) => e.url === url402), op = openapi.paths[`/api/${s}`].get;
    assert.equal(r.json.accepts[0].amount, price); assert.equal(r.json.promo, undefined);
    assert.equal(entry.accepts[0].amount, price); assert.equal(Number(entry.price.amount), usd); assert.equal(entry.description, r.json.resource.description);
    assert.equal(Number(op['x-payment-info'].price.amount), usd); assert.equal(Number(market.tools.find((e) => e.url === url402).price), usd);
    const fields = op.responses['200'].content['application/json'].schema.properties;
    for (const k of Object.keys(r.json.extensions.bazaar.info.output.example)) assert.ok(fields[k], `${s}: ${k}`);
  }
}
assert.equal((await ask('/api/data')).status, 404);

// The query shape of the APIs agents already buy from: ?from=&to= for rates, ?timeout_ms= and ?method= for uptime.
const call = (q) => parseUptimeCall('https://a.com', new URLSearchParams(q));
assert.deepEqual(call('').input, { href: 'https://a.com/', method: 'GET', budget: 10000 });
assert.deepEqual(call('timeout_ms=30000&method=head').input, { href: 'https://a.com/', method: 'HEAD', budget: 15000 });
for (const bad of ['timeout_ms=5', 'timeout_ms=abc', 'timeout_ms=-900', 'method=POST']) assert.ok(call(bad).error, bad);
let sent; await uptime('https://a.com/', { method: 'HEAD', get: async (u, left, net) => { sent = net; return { status: 200, headers: {}, ms: 1 }; } }); assert.deepEqual(sent, { method: 'HEAD' });

let settled = 0;
globalThis.fetch = async (u) => {
  if (/\/verify$/.test(u)) return { ok: true, status: 200, json: async () => ({ isValid: true }) };
  if (/\/settle$/.test(u)) { settled++; return { ok: true, status: 200, json: async () => ({ success: true, transaction: '0xtx' }) }; }
  if (/ecb\.europa\.eu/.test(u)) return { ok: true, text: async () => xml };
  throw new Error('no network in tests');
};
const due = await ask('/api/exchange-rate?from=USD&to=EUR'); assert.equal(due.status, 402); assert.equal(due.json.input_required, undefined);
const payment = Buffer.from(JSON.stringify({ x402Version: 2, accepted: due.json.accepts[0], payload: {} })).toString('base64');
const buy = async (url) => { const o = {}; const res = { setHeader() {}, status(c) { o.status = c; return res; }, json(b) { o.json = b; } }; await data({ method: 'GET', url, headers: { 'payment-signature': payment } }, res); return o; };
const one = await buy('/api/exchange-rate?from=usd&to=EUR');
assert.equal(one.status, 200); assert.deepEqual([one.json.from, one.json.to, one.json.rate, one.json.inverse_rate], ['USD', 'EUR', 0.5, 2]); assert.equal(one.json.results.length, 1); assert.equal(settled, 1);
// The rewrite in vercel.json adds ?service= to the same query.
assert.equal((await buy('/api/data?service=exchange-rate&from=USD&to=EUR')).json.rate, 0.5); assert.equal(settled, 2);
const many = await buy('/api/exchange-rate?pair=USD-EUR,GBP-JPY'); assert.equal(many.status, 200); assert.equal(many.json.rate, undefined); assert.equal(many.json.results.length, 2); assert.equal(settled, 3);
for (const [bad, status] of [['from=USD', 400], ['to=EUR', 400], ['from=USD&to=EUR,GBP-JPY', 400], ['from=dollars&to=EUR', 400], ['from=USD&to=XXX', 502]]) assert.equal((await buy(`/api/exchange-rate?${bad}`)).status, status, bad);
assert.equal((await ask('/api/exchange-rate?from=USD')).status, 400); assert.equal((await ask('/api/uptime-check?url=example.com&method=DELETE')).status, 400);
assert.equal(settled, 3, 'bad input and missing rates are not charged');
console.log('web-checks: ok');
