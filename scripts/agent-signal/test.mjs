// node scripts/agent-signal/test.mjs — paid feed is complete, open copy is a sample, nothing charged for half a feed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import handler from '../../api/agent-feed.js';
import { feedToday, markLookups, latestFile, freshness, resetLatestCache, STALE_HOURS } from '../../api/_agent-signal.js';
import { sampleJson, sampleHtml, ROWS } from './open-sample.mjs';
import { priceNow, usdOf } from '../../api/_x402.js';

const full = JSON.parse(fs.readFileSync('public/agent-signal/feed.json', 'utf8'));
let settles = 0, radarOk = true, daily = null;
globalThis.fetch = async (url) => {
  const j = (o, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => o });
  if (/\/verify$/.test(url)) return j({ isValid: true });
  if (/\/settle$/.test(url)) { settles++; return j({ success: true, transaction: '0xtx' }); }
  if (/agent-signal\/feed\.json$/.test(url)) { if (!daily) throw new Error('offline'); return j(daily); }
  if (/radar\.json$/.test(url)) return j({ data_through: '2026-12-22', items: [{ name: 'Apache Spark', category: 'x', change: 0.1, history: [1] }, { name: 'ChatGPT', category: 'y' }] }, radarOk);
  throw new Error(`unexpected fetch ${url}`);
};
const call = async (headers = {}) => {
  const out = {}; const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.json = b; } };
  await handler({ method: 'GET', url: '/api/agent-feed', headers }, res); return out;
};
const terms = await call();
assert.equal(terms.status, 402);
assert.equal(terms.json.accepts[0].amount, priceNow('5000'));
const pay = { 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: terms.json.accepts[0], payload: {} })).toString('base64') };
const paid = await call(pay);
assert.equal(paid.status, 200);
assert.deepEqual(paid.json.feed.risk, markLookups(full).risk);
assert.ok(paid.json.feed.risk.agent_packages_osv.every((p) => typeof p.lookup_ok === 'boolean'));
assert.deepEqual(paid.json.feed.research, full.research);
assert.equal(paid.json.feed.attention.topics[0].item, 'apache-spark');
assert.equal(paid.json.feed.attention.count, 2);
assert.equal(settles, 1);
radarOk = false;
assert.equal((await call(pay)).status, 503);
assert.equal(settles, 1, 'no settlement when a part is missing');

// The unpaid 402 says what is in today's file, with dates and counts only.
assert.equal(terms.json.today.generated_at, full.generated_at);
assert.equal(terms.json.today.kev.rows, full.risk.kev_recent.length);
assert.ok(!/CVE-|GHSA-|arxiv\.org/.test(JSON.stringify(terms.json.today)));
const old = (extra) => ({ generated_at: 'x', risk: { kev_recent: [
  { date_added: '2026-12-23', due: '2026-12-26' }, { date_added: '2026-12-23', due: '2027-01-02' }, { date_added: '2026-12-22', due: '2026-12-25' }, { date_added: '2026-12-18', due: '2027-01-03' }],
  agent_packages_osv: [{ package: 'mcp', advisory_count: 0, advisory_ids: [] }], ...extra } });
const at = Date.parse('2026-12-26T12:00:00Z');
assert.deepEqual(feedToday(markLookups(old({})), at), { generated_at: 'x', kev: { rows: 4, newest_date_added: '2026-12-23', added_on_that_date: 2, due_in_next_7_days: 2 }, osv: { packages: 1, lookups_ok: 1 }, arxiv: { rows: 0, newest_published: null } });
// 21/12/2026: the generator wrote 0 for every package after a failed query. Sold as null, never as 0.
const failed = markLookups(old({ osv_error: 'IncompleteRead' }));
assert.equal(failed.risk.agent_packages_osv[0].advisory_count, null);
assert.equal(feedToday(failed, at).osv.lookups_ok, 0);
assert.equal(markLookups(old({})).risk.agent_packages_osv[0].advisory_count, 0, 'a real 0 stays 0');
assert.equal(feedToday(null), null);
assert.match(sampleHtml('<li>PyPI/mcp: 0 OSV advisories</li>', true), /lookup failed today/);

const s = sampleJson(full);
assert.equal(s.sample, true);
assert.equal(s.risk.kev_total, full.risk.kev_total);
assert.equal(s.research.hf_own_downloads_total, full.research.hf_own_downloads_total);
assert.equal(s.risk.kev_recent.length, ROWS);
assert.equal(s.full_feed.rows['risk.kev_recent'].full, full.risk.kev_recent.length);
const h = sampleHtml(fs.readFileSync('public/agent-signal.html', 'utf8'));
assert.ok((h.match(/<li>/g) || []).length <= 3 * ROWS);
// 29/12/2026: the daily file comes from the trend-data branch; the deploy copy is the fallback.
const bump = (iso, h) => new Date(Date.parse(iso) + h * 36e5).toISOString();
resetLatestCache();
assert.equal((await latestFile()).source, 'deploy', 'branch offline: deploy copy');
const newer = { ...full, generated_at: bump(full.generated_at, 24), risk: { ...full.risk, kev_total: full.risk.kev_total + 1 } };
daily = newer; resetLatestCache();
const got = await latestFile();
assert.equal(got.source, 'trend-data');
assert.equal(got.file.risk.kev_total, newer.risk.kev_total);
resetLatestCache(); radarOk = true;
assert.equal((await call(pay)).json.feed.generated_at, newer.generated_at, 'paid call sells the branch file');
assert.equal((await call()).json.today.generated_at, newer.generated_at, '402 describes the branch file');
daily = { ...full, generated_at: bump(full.generated_at, -24) }; resetLatestCache();
assert.equal((await latestFile()).source, 'deploy', 'an older branch file never replaces a newer deploy copy');
daily = { generated_at: 'nope' }; resetLatestCache();
assert.equal((await latestFile()).source, 'deploy', 'a broken branch file is ignored');
const t0 = Date.parse(full.generated_at);
assert.equal(freshness(full, t0 + 12 * 36e5).stale, false);
assert.equal(freshness(full, t0 + (STALE_HOURS + 1) * 36e5).stale, true);
assert.equal(freshness(null), null);
console.log('agent-signal: ok');

// The 402 points to buyer clients that exist, and the code shown on /agents is the code of the files.
const page = fs.readFileSync('public/agents/index.html', 'utf8');
for (const [lang, file] of [['python', 'feed_client.py'], ['typescript', 'feed-client.ts']]) {
  assert.equal(terms.json.clients[lang], `https://leandrocaladoferreira.com/agents/${file}`);
  const code = fs.readFileSync(`public/agents/${file}`, 'utf8');
  const shown = page.split(`<code id="${file}">`)[1].split('</code>')[0].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  assert.equal(shown, code.trimEnd(), `${file} differs from /agents`);
  assert.ok(code.includes(`"$${usdOf('5000')}"`), `${file}: price cap is the regular price`);
}
assert.ok(page.includes('id="agent-feed"'), 'docs anchor of the 402');
console.log('feed clients: 402 links and /agents match the files');
