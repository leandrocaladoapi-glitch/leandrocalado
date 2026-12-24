// node scripts/agent-signal/test.mjs — paid feed is complete, open copy is a sample, nothing charged for half a feed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import handler from '../../api/agent-feed.js';
import { sampleJson, sampleHtml, ROWS } from './open-sample.mjs';

const full = JSON.parse(fs.readFileSync('public/agent-signal/feed.json', 'utf8'));
let settles = 0, radarOk = true;
globalThis.fetch = async (url) => {
  const j = (o, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => o });
  if (/\/verify$/.test(url)) return j({ isValid: true });
  if (/\/settle$/.test(url)) { settles++; return j({ success: true, transaction: '0xtx' }); }
  if (/radar\.json$/.test(url)) return j({ data_through: '2026-12-22', items: [{ name: 'Apache Spark', category: 'x', change: 0.1, history: [1] }, { name: 'ChatGPT', category: 'y' }] }, radarOk);
  throw new Error(`unexpected fetch ${url}`);
};
const call = async (headers = {}) => {
  const out = {}; const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.json = b; } };
  await handler({ method: 'GET', url: '/api/agent-feed', headers }, res); return out;
};
const terms = await call();
assert.equal(terms.status, 402);
assert.equal(terms.json.accepts[0].amount, '5000');
const pay = { 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: terms.json.accepts[0], payload: {} })).toString('base64') };
const paid = await call(pay);
assert.equal(paid.status, 200);
assert.deepEqual(paid.json.feed.risk, full.risk);
assert.deepEqual(paid.json.feed.research, full.research);
assert.equal(paid.json.feed.attention.topics[0].item, 'apache-spark');
assert.equal(paid.json.feed.attention.count, 2);
assert.equal(settles, 1);
radarOk = false;
assert.equal((await call(pay)).status, 503);
assert.equal(settles, 1, 'no settlement when a part is missing');

const s = sampleJson(full);
assert.equal(s.sample, true);
assert.equal(s.risk.kev_total, full.risk.kev_total);
assert.equal(s.research.hf_own_downloads_total, full.research.hf_own_downloads_total);
assert.equal(s.risk.kev_recent.length, ROWS);
assert.equal(s.full_feed.rows['risk.kev_recent'].full, full.risk.kev_recent.length);
const h = sampleHtml(fs.readFileSync('public/agent-signal.html', 'utf8'));
assert.ok((h.match(/<li>/g) || []).length <= 3 * ROWS);
console.log('agent-signal: ok');
