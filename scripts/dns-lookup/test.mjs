// node scripts/dns-lookup/test.mjs — dns-lookup with the resolver mocked. Real names: scripts/dns-lookup/real.mjs.
import assert from 'node:assert/strict';
import { parseDomains, dnsLookup } from '../../api/_dns.js';
import data from '../../api/data.js';

for (const bad of ['', ' , ', 'localhost', '127.0.0.1', '::1', 'a', 'db.internal', 'x.local', '1.0.0.127.in-addr.arpa', 'a b.com', '-a.com', 'user@a.com', 'http://10.0.0.1/', Array(11).fill(0).map((_, i) => `a${i}.com`).join()]) assert.ok(parseDomains(bad).error, bad);
assert.deepEqual(parseDomains('https://Example.com/x, example.com., münchen.de,_dmarc.a.com').input, ['example.com', 'xn--mnchen-3ya.de', '_dmarc.a.com']);

const err = (code) => Object.assign(new Error(code), { code });
// zone: { 'name TYPE': value | error code }. A name with no entry at all does not exist.
const io = (zone) => ({ resolve: async (n, t) => { const v = zone[`${n} ${t}`]; if (typeof v === 'string') throw err(v); if (v) return v; throw err(Object.keys(zone).some((k) => k.startsWith(`${n} `)) ? 'ENODATA' : 'ENOTFOUND'); } });
const get = async (zone, d = 'a.com') => { const r = await dnsLookup([d], io(zone), 300); return { ...r, r: r.body.results[0] }; };

let x = await get({ 'a.com A': ['2.2.2.2', '1.1.1.1'], 'a.com MX': [{ priority: 20, exchange: 'm2' }, { priority: 10, exchange: 'm1' }], 'a.com TXT': [['v=spf1 include:x', '.com ~all'], ['other']], '_dmarc.a.com TXT': [['v=DMARC1; p=reject; sp=none']], 'a.com CAA': [{ critical: 0, issue: 'pki.goog' }] });
assert.equal(x.delivered, true); assert.equal(x.r.complete, true);
assert.deepEqual(x.r.records.A, ['1.1.1.1', '2.2.2.2']); assert.equal(x.r.records.MX[0].exchange, 'm1'); assert.deepEqual(x.r.records.AAAA, []);
assert.deepEqual(x.r.records.CAA, [{ critical: 0, tag: 'issue', value: 'pki.goog' }]);
assert.equal(x.r.mail.spf.record, 'v=spf1 include:x.com ~all'); assert.equal(x.r.mail.spf.all, 'softfail'); assert.equal(x.r.mail.dmarc.policy, 'reject'); assert.equal(x.r.mail.mx_status, 'present');
// A failed lookup is null with a reason, not an empty list, and not "no SPF".
x = await get({ 'a.com A': ['1.1.1.1'], 'a.com TXT': 'ESERVFAIL', 'a.com MX': 'ETIMEOUT', '_dmarc.a.com TXT': 'EREFUSED' });
assert.deepEqual([x.r.records.TXT, x.r.records.MX, x.r.mail.spf, x.r.mail.dmarc, x.r.mail.mx_status, x.r.complete], [null, null, null, null, 'unknown', false]);
assert.deepEqual(x.r.errors, { MX: 'timeout', TXT: 'servfail', DMARC: 'refused' });
// Does not exist: an answer, and charged. No answer at all: not charged.
x = await get({}); assert.equal(x.r.exists, false); assert.equal(x.delivered, true); assert.equal(x.r.mail.mx_status, 'none'); assert.deepEqual(x.r.records.A, []);
const dead = { resolve: async () => { throw err('ETIMEOUT'); } }, hang = { resolve: () => new Promise(() => {}) };
for (const [i, b] of [[dead, 300], [hang, 40]]) { const r = await dnsLookup(['a.com'], i, b); assert.equal(r.delivered, false); assert.equal(r.body.results[0].exists, null); assert.equal(r.body.results[0].errors.A, 'timeout'); }
// Parent policy, sp, a broken walk, duplicates, null MX, no MX.
x = await get({ 's.a.com A': ['1.1.1.1'], '_dmarc.a.com TXT': [['v=DMARC1; p=reject; sp=quarantine']] }, 's.a.com');
assert.deepEqual([x.r.mail.dmarc.policy, x.r.mail.dmarc.inherited, x.r.mail.dmarc.found_at], ['quarantine', true, '_dmarc.a.com']); assert.equal(x.r.mail.mx_status, 'none');
x = await get({ 's.a.com A': ['1.1.1.1'], '_dmarc.s.a.com TXT': 'ESERVFAIL', '_dmarc.a.com TXT': [['v=DMARC1; p=none']] }, 's.a.com'); assert.equal(x.r.mail.dmarc, null);
x = await get({ 'a.com TXT': [['v=spf1 -all'], ['v=spf1 ~all']], '_dmarc.a.com TXT': [['v=DMARC1; p=none'], ['v=DMARC1; p=reject']], 'a.com MX': [{ priority: 0, exchange: '' }] });
assert.equal(x.r.mail.spf.valid, false); assert.equal(x.r.mail.dmarc.valid, false); assert.equal(x.r.mail.mx_status, 'null_mx');
x = await get({ 'a.com A': Array.from({ length: 101 }, (_, i) => `1.1.1.${i}`) }); assert.equal(x.r.records.A.length, 100); assert.deepEqual(x.r.truncated, ['A']);

x = await get({ 'w.a.com CNAME': ['b.net'], 'w.a.com A': ['1.1.1.1'], 'w.a.com SOA': 'EBADRESP', '_dmarc.w.a.com TXT': 'ENODATA' }, 'w.a.com'); assert.deepEqual([x.r.records.SOA, x.r.complete], [[], true]);

// The 402 through data.js: price, receiver, network. Bad input is a free 400. No facilitator is called.
globalThis.fetch = async (u) => { throw new Error(`unexpected fetch ${u}`); };
const call = async (url) => { const out = { headers: {} }; const res = { setHeader(k, v) { out.headers[k] = v; return res; }, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, end() { return res; } }; await data({ method: 'GET', url, headers: {}, query: {} }, res); return out; };
for (const u of ['/api/dns-lookup', '/api/data?service=dns-lookup', '/api/dns-lookup?domain=example.com,github.com']) {
  const r = await call(u), a = r.json.accepts.find((y) => y.network === 'eip155:8453');
  assert.equal(r.status, 402, u); assert.equal(a.amount, '20000'); assert.equal(a.payTo, '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7');
  assert.ok(r.json.resource.description.length <= 500, String(r.json.resource.description.length)); assert.ok(r.json.resource.tags.length <= 5);
  assert.ok(r.json.extensions.bazaar.info.output.example.results?.length, 'example filled');
}
assert.equal((await call('/api/dns-lookup?domain=10.0.0.1')).status, 400);
console.log('dns-lookup: ok');
