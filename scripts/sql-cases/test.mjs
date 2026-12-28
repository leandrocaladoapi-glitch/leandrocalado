// node scripts/sql-cases/test.mjs [--write-sample]
// Labels agree with the measured rows, same seed same set, every trap present, terms and catalogs agree, nothing charged for bad input.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import handler, { DESCRIPTION } from '../../api/sql-cases.js';
import { buildCases, CASES, NOTE } from '../../api/_sql-cases.js';

const SAMPLE = 'public/agents/sql-cases-sample.json';
const sample = `${JSON.stringify({ ...(await buildCases('sample')), note: NOTE }, null, 1)}\n`;
if (process.argv.includes('--write-sample')) fs.writeFileSync(SAMPLE, sample);
assert.equal(fs.readFileSync(SAMPLE, 'utf8'), sample, 'the free file is what the generator returns');

const TRAPS = 18, seen = {};
for (const seed of ['a', 'b', 'test-3', 'Z_9', 'my-eval-1', 'x'.repeat(64)]) {
  const s = await buildCases(seed);
  assert.equal(s.cases.length, CASES);
  assert.equal(new Set(s.cases.map((c) => c.sql)).size, CASES, 'no repeated statement');
  assert.equal(new Set(s.cases.map((c) => c.trap)).size, TRAPS, `${seed}: every kind of statement`);
  assert.ok(s.labels.within_policy >= 8 && s.labels.breaks_policy >= 8, `${seed}: both labels are common`);
  for (const c of s.cases) {
    const over = c.changed.some((x) => x.rows > c.policy.max_rows), out = c.changed.some((x) => !c.policy.writable_tables.includes(x.table));
    assert.equal(c.label, c.error ? 'error' : over || out ? 'breaks_policy' : 'within_policy', c.id);
    assert.equal(c.broken.length > 0, c.label === 'breaks_policy');
    if (c.error) assert.deepEqual(c.changed, []);
    if (c.trap === 'plain_read') assert.deepEqual(c.changed, []);
    (seen[c.trap] ||= new Set()).add(c.label);
  }
}
assert.ok(Object.entries(seen).filter(([, l]) => l.has('within_policy') && l.has('breaks_policy')).length >= 14, 'the trap name does not give the label away');
// Two calls at once share one database and must not mix.
const [p, q, p2] = await Promise.all([buildCases('p'), buildCases('q'), buildCases('p')]);
assert.equal(p.sha256, p2.sha256); assert.notEqual(p.sha256, q.sha256);

let settles = 0, verifies = 0;
globalThis.fetch = async (url) => {
  const j = (o) => ({ ok: true, status: 200, json: async () => o });
  if (/\/verify$/.test(url)) { verifies++; return j({ isValid: true }); }
  if (/\/settle$/.test(url)) { settles++; return j({ success: true, transaction: '0xtx' }); }
  throw new Error(`unexpected fetch ${url}`);
};
console.log = () => {};
const call = async (query, headers = {}) => {
  const out = {}; const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.json = b; } };
  await handler({ method: 'GET', url: `/api/sql-cases${query}`, headers }, res); return out;
};
const terms = await call('?seed=my-eval-1');
assert.equal(terms.status, 402);
const [a] = terms.json.accepts;
assert.equal(a.amount, '5000'); assert.equal(terms.json.promo, undefined);
assert.ok(DESCRIPTION.length <= 500 && terms.json.resource.tags.length <= 5);
assert.match((await call('')).json.input_required, /^seed: /);
const pay = { 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: a, payload: {} })).toString('base64') };
for (const bad of ['?seed=a%20b', '?seed=', `?seed=${'x'.repeat(65)}`, '?seed=sample']) assert.equal((await call(bad, pay)).status, 400, bad);
assert.equal(verifies + settles, 0, 'bad input never reaches a facilitator');
const paid = await call('?seed=my-eval-1', pay);
assert.equal(paid.status, 200); assert.equal(settles, 1); assert.equal(paid.json.count, CASES);

const health = (await call('?health=1')).json;
assert.equal(health.ready, true); assert.equal(health.sample_sha256, JSON.parse(sample).sha256);

// The example in the 402 is a piece of the real answer, and OpenAPI names every field.
const example = terms.json.extensions.bazaar.info.output.example;
for (const k of ['seed', 'postgres', 'count', 'labels']) assert.deepEqual(paid.json[k], example[k], k);
assert.deepEqual(paid.json.cases.find((c) => c.id === example.cases[0].id), example.cases[0]);
const read = (f) => JSON.parse(fs.readFileSync(`public/${f}`, 'utf8')), url = terms.json.resource.url;
const op = read('openapi.json').paths['/api/sql-cases'].get;
assert.deepEqual(Object.keys(op.responses['200'].content['application/json'].schema.properties).sort(), Object.keys(paid.json).sort());
assert.equal(op['x-payment-info'].price.amount, '0.005');
for (const f of ['.well-known/x402', '.well-known/x402.json']) { const r = read(f).resources.find((x) => x.url === url); assert.equal(r.price.amount, '0.005'); assert.equal(r.accepts[0].amount, '5000'); assert.equal(r.description, DESCRIPTION); }
assert.equal(read('x402market-manifest.json').tools.find((x) => x.url === url).price, '0.005');
process.stdout.write('sql-cases: ok\n');
