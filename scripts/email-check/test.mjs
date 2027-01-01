// node scripts/email-check/test.mjs — email-check with the resolver mocked. Real domains: scripts/email-check/real.mjs.
import assert from 'node:assert/strict';
import { parseEmails, splitAddress, checkEmails } from '../../api/_email-check.js';
import data from '../../api/data.js';

for (const bad of ['', ' , ', 'example.com', 'a b@x.com', 'ok@x.com,tag me@x.com', Array.from({ length: 21 }, (_, i) => `a${i}@x.com`).join()]) assert.ok(parseEmails(bad).error, bad);
assert.match(parseEmails('me tag@x.com').error, /%2B/);
assert.deepEqual(parseEmails('a@x.com, b@x.com,a@x.com').input, ['a@x.com', 'b@x.com']);

for (const [raw, problem] of [['plain', 'no_at_sign'], ['@x.com', 'empty_local_part'], ['a@', 'empty_domain'], ['.a@x.com', 'misplaced_dot_in_local_part'], ['a..b@x.com', 'misplaced_dot_in_local_part'], ['a.@x.com', 'misplaced_dot_in_local_part'],
  [`${'a'.repeat(65)}@x.com`, 'local_part_over_64_bytes'], ['a@b@x.com', 'character_not_allowed_in_local_part'], ['a(b)@x.com', 'character_not_allowed_in_local_part'], ['a@localhost', 'domain_has_no_dot'], ['a@1.2.3.4', 'invalid_domain'], ['a@-x.com', 'invalid_domain'], ['a@x..com', 'invalid_domain'], ['a@x_y.com', 'character_not_allowed_in_domain']]) assert.equal(splitAddress(raw).problem, problem, raw);
for (const ok of ['first.last+tag@x.com', "o'brien@x.com", 'a@xn--mnchen-3ya.de', 'josé@x.com', '1@x.co']) assert.ok(splitAddress(ok).domain, ok);
assert.equal(splitAddress('a@münchen.de').domain, 'xn--mnchen-3ya.de');
assert.ok(splitAddress('"a b"@x.com').skipped); assert.ok(splitAddress('a@[192.0.2.1]').skipped);

const err = (code) => Object.assign(new Error(code), { code });
const io = (zone) => ({ resolve: async (n, t) => { const v = zone[`${n} ${t}`]; if (typeof v === 'string') throw err(v); if (v) return v; throw err(Object.keys(zone).some((k) => k.startsWith(`${n} `)) ? 'ENODATA' : 'ENOTFOUND'); } });
const mx = (...h) => h.map((exchange, i) => ({ priority: i, exchange })), up = { 'm.x.net A': ['8.8.8.8'] };
const one = async (zone, e = 'joe@x.com') => { const r = await checkEmails([e], io(zone), 300); return { ...r.body.results[0], delivered: r.delivered }; };

let r = await one({ ...up, 'x.com MX': mx('m.x.net'), 'x.com TXT': [['v=spf1 -all']], '_dmarc.x.com TXT': [['v=DMARC1; p=reject']] });
assert.deepEqual([r.verdict, r.reasons, r.domain_accepts_mail, r.mail.spf.all, r.mail.dmarc.policy, r.delivered, r.errors], ['domain_ok', [], true, 'fail', 'reject', true, undefined]);
r = await one({}); assert.deepEqual([r.verdict, r.reasons, r.delivered], ['undeliverable', ['domain_does_not_exist'], true]);
r = await one({ 'x.com MX': mx('') }); assert.deepEqual([r.verdict, r.reasons], ['undeliverable', ['domain_says_it_takes_no_mail']]);
r = await one({ 'x.com A': ['8.8.8.8'] }); assert.deepEqual([r.verdict, r.reasons], ['risky', ['no_mx_uses_domain_address']]);
r = await one({ 'x.com TXT': [['hi']] }); assert.deepEqual([r.verdict, r.reasons], ['undeliverable', ['no_mx_and_no_address']]);
r = await one({ 'x.com MX': mx('gone.x.net') }); assert.deepEqual([r.verdict, r.reasons], ['undeliverable', ['mail_servers_have_no_public_address']]);
r = await one({ 'x.com MX': mx('m.x.net'), 'm.x.net A': ['127.0.0.1'] }); assert.equal(r.verdict, 'undeliverable');
r = await one({ 'x.com MX': mx('gone.x.net', 'm.x.net'), ...up }); assert.equal(r.verdict, 'domain_ok');
// A failed lookup is unknown and free, never undeliverable.
for (const z of [{ 'x.com MX': 'ETIMEOUT' }, { 'x.com MX': mx('m.x.net'), 'm.x.net A': 'ESERVFAIL' }, { 'x.com A': 'ETIMEOUT' }]) { r = await one(z); assert.deepEqual([r.verdict, r.domain_accepts_mail, r.delivered], ['unknown', null, false]); assert.ok(r.errors); }
const hang = await checkEmails(['joe@x.com'], { resolve: () => new Promise(() => {}) }, 40); assert.equal(hang.delivered, false); assert.equal(hang.body.results[0].verdict, 'unknown');
// SPF or DMARC failing does not change the verdict, and is not "absent".
r = await one({ ...up, 'x.com MX': mx('m.x.net'), 'x.com TXT': 'ESERVFAIL', '_dmarc.x.com TXT': 'EREFUSED' }); assert.deepEqual([r.verdict, r.mail.spf, r.mail.dmarc, r.errors], ['domain_ok', null, null, { TXT: 'servfail', DMARC: 'refused' }]);
// List, role, free, typo.
r = await one({ ...up, 'mailinator.com MX': mx('m.x.net') }, 'joe@mailinator.com'); assert.deepEqual([r.verdict, r.disposable], ['risky', true]);
r = await one({ ...up, 'a.mailinator.com MX': mx('m.x.net') }, 'joe@a.mailinator.com'); assert.equal(r.disposable, true);
// Second list (mailchecker 6.0.21, filtered by DNS, Tranco and PSL): added domains flag, legit ones it also listed do not.
r = await one({ ...up, 'hexmail.tech MX': mx('m.x.net') }, 'joe@hexmail.tech'); assert.equal(r.disposable, true);
for (const d of ['yandex.net', 'duck.com', 'nus.edu.sg', 'a.msk.ru', 'a.pp.ua', 'simplelogin.co', 'forwardemail.net']) { r = await one({ ...up, [`${d} MX`]: mx('m.x.net') }, `joe@${d}`); assert.equal(r.disposable, false, d); }
r = await one({ ...up, 'gmial.com MX': mx('m.x.net') }, 'joe+x@gmial.com'); assert.deepEqual([r.verdict, r.did_you_mean], ['risky', 'joe+x@gmail.com']);
r = await one({ ...up, 'mail.com MX': mx('m.x.net') }, 'Info+a@mail.com'); assert.deepEqual([r.verdict, r.role_account, r.free_provider, r.disposable, r.did_you_mean], ['domain_ok', true, true, false, undefined]);
const google = await one({ 'x.com MX': mx('aspmx.l.google.com'), 'aspmx.l.google.com A': ['8.8.8.8'] }); assert.equal(google.mail.provider, 'Google');
const evil = await one({ 'x.com MX': mx('google.com.evil.net'), 'google.com.evil.net A': ['8.8.8.8'] }); assert.equal(evil.mail.provider, null);
// One lookup per domain, however many addresses; not-valid addresses are an answer.
let n = 0; const base = io({ ...up, 'x.com MX': mx('m.x.net') }); const many = await checkEmails(['a@x.com', 'b@x.com', 'bad@', '"q q"@x.com'], { resolve: (...a) => { if (a[0] === 'x.com' && a[1] === 'MX') n++; return base.resolve(...a); } }, 300);
assert.equal(n, 1); assert.deepEqual(many.body.summary, { domain_ok: 2, risky: 0, undeliverable: 1, unknown: 1 }); assert.equal(many.delivered, true); assert.equal(many.body.mailbox_checked, false);

// The 402 through data.js. No facilitator is called.
globalThis.fetch = async (u) => { throw new Error(`unexpected fetch ${u}`); };
const call = async (url) => { const out = {}; const res = { setHeader: () => res, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, end: () => res }; await data({ method: 'GET', url, headers: {}, query: {} }, res); return out; };
for (const u of ['/api/email-check', '/api/data?service=email-check', '/api/email-check?email=a%2Bb@example.com,c@example.com']) {
  const x = await call(u), a = x.json.accepts.find((y) => y.network === 'eip155:8453');
  assert.equal(x.status, 402, u); assert.equal(a.amount, '10000'); assert.equal(a.payTo, '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7');
  assert.ok(x.json.resource.description.length <= 500, String(x.json.resource.description.length)); assert.ok(x.json.resource.tags.length <= 5);
  assert.ok(x.json.extensions.bazaar.info.output.example.results?.length);
}
assert.equal((await call('/api/email-check?email=a+b@example.com')).status, 400);
console.log('email-check: ok');
