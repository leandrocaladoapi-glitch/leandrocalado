// node scripts/x402-count/test.mjs
// The 402 counter: right label per outcome, nothing from the caller in the counter URL, never in the way of an answer.
import assert from 'node:assert/strict';
import gate from '../../api/sql-write-gate.js';
import feed from '../../api/agent-feed.js';
import search from '../../api/agent-search.js';
import forecast from '../../api/attention-forecast.js';
import receipt from '../../api/load-receipt.js';
import mcp from '../../api/mcp.js';
import { outcome } from '../../api/_count.js';
import data from '../../api/data.js';

let hits = [], mode = 'ok', counterDown = false;
console.log = () => {};
globalThis.fetch = async (url) => {
  const j = (o) => ({ ok: true, status: 200, json: async () => o });
  if (String(url).includes('/hit/')) { hits.push(String(url)); if (counterDown) throw new Error('counter down'); return j({ value: 1 }); }
  if (mode === 'down' && /\/(verify|settle)$/.test(url)) throw new TypeError('fetch failed');
  if (/\/verify$/.test(url)) return j(mode === 'funds' ? { isValid: false, invalidReason: 'insufficient_funds' } : { isValid: true, payer: '0xabc' });
  if (/\/settle$/.test(url)) return j({ success: true, transaction: '0xtx', network: 'eip155:8453', payer: '0xabc' });
  if (/radar\.json$/.test(url)) return j({ items: [{ name: 'ChatGPT', category: 'AI tools', history: [1] }] });
  if (/list=1$/.test(url)) return j({ items: [{ item: 'chatgpt', name: 'ChatGPT', category: 'AI tools' }] });
  if (/feed\.json$/.test(url)) return j({ feed: 'x', risk: {} });
  throw new Error(`unexpected fetch ${url}`);
};
async function send(h, { method = 'GET', url = '/', query = {}, headers = {}, body } = {}) {
  hits = [];
  const out = { status: 200 };
  const res = { setHeader() { return res; }, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, end() { return res; } };
  await h({ method, url, query, headers, body }, res);
  out.labels = hits.map((u) => { const m = u.match(/^https:\/\/abacus\.jasoncameron\.dev\/hit\/leandrocaladoferreira-com\/x402-([a-z-]+)-\d{4}-\d\d-\d\d$/); assert.ok(m, u); assert.ok(u.split('/').pop().length <= 64); return m[1]; });
  return out;
}
const SECRET = 'very_private_table';
const body = { sql: `DELETE FROM ${SECRET} WHERE id = 1`, writable_tables: [SECRET], max_rows: 1 };
const sign = (terms) => ({ 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: terms, payload: {} })).toString('base64') });

// Outside production nothing is counted.
assert.deepEqual((await send(gate, { method: 'POST', body })).labels, []);
process.env.VERCEL_ENV = 'production';

const due = await send(gate, { method: 'POST', body });
assert.equal(due.status, 402); assert.deepEqual(due.labels, ['sql-write-gate-due']);
assert.ok(!hits.join().includes(SECRET));
const pay = sign(due.json.accepts[0]);
const post = (o = {}) => send(gate, { method: 'POST', body, ...o });
assert.deepEqual((await post({ headers: pay })).labels, ['sql-write-gate-paid']);
mode = 'funds'; assert.deepEqual((await post({ headers: pay })).labels, ['sql-write-gate-funds']);
mode = 'down'; assert.deepEqual((await post({ headers: pay })).labels, ['sql-write-gate-down']);
const feedTerms = (await send(feed)).json.accepts[0];
assert.deepEqual((await send(feed, { headers: sign(feedTerms) })).labels, ['agent-feed-down']);
mode = 'ok';
assert.deepEqual((await post({ headers: sign({ ...due.json.accepts[0], amount: '1' }) })).labels, ['sql-write-gate-terms']);
assert.deepEqual((await post({ headers: { 'x-payment': '%%%' } })).labels, ['sql-write-gate-garbled']);
assert.deepEqual((await post({ body: {} })).labels, ['sql-write-gate-probe']);
assert.deepEqual((await post({ body: {}, headers: { 'user-agent': 'SomeBot/2.0' } })).labels, ['sql-write-gate-probe']);
assert.deepEqual((await post({ body: {}, headers: pay })).labels, ['sql-write-gate-badpaid']);
assert.deepEqual((await post({ body: { sql: 1 } })).labels, ['sql-write-gate-bad']);
assert.deepEqual((await post({ headers: { 'user-agent': 'Mozilla/5.0 (compatible; caixa-bot/1.0; +https://leandrocaladoferreira.com)' } })).labels, ['sql-write-gate-team']);
assert.deepEqual((await post({ headers: { 'user-agent': 'SomeBot/2.0' } })).labels, ['sql-write-gate-bot']);
// An address per pair or city counts for its service and once more for the family, without saying which pair or city.
assert.deepEqual((await send(data, { url: '/api/exchange-rate/usd-eur' })).labels, ['exchange-rate-due', 'exchange-rate-item-due']);
assert.deepEqual((await send(data, { url: '/api/weather/tokyo-jp', headers: { 'user-agent': 'SomeBot/2.0' } })).labels, ['weather-bot', 'weather-item-bot']);
assert.deepEqual((await send(data, { url: '/api/exchange-rate' })).labels, ['exchange-rate-probe']);
assert.ok(!hits.join().includes('usd'));
assert.deepEqual((await post({ headers: { 'user-agent': 'python-httpx/0.28' } })).labels, ['sql-write-gate-due']);
assert.equal(outcome({ status: 402, body: { error: 'invalid_nonce' }, paymentSent: true }), 'other');

assert.deepEqual((await send(feed)).labels, ['agent-feed-due']);
assert.deepEqual((await send(search, { query: { q: 'chatgpt' } })).labels, ['agent-search-due']);
assert.deepEqual((await send(forecast, { url: '/?item=chatgpt' })).labels, ['attention-forecast-due']);
assert.deepEqual((await send(receipt, { method: 'POST' })).labels, ['load-receipt-probe']);
const bare = await send(search);
assert.equal(bare.status, 402); assert.deepEqual(bare.json.input_required, ['q']); assert.deepEqual(bare.labels, ['agent-search-probe']);
const paidBare = await send(search, { headers: sign(bare.json.accepts[0]) });
assert.equal(paidBare.status, 400); assert.deepEqual(paidBare.labels, ['agent-search-badpaid']);
// A browser asks permission before the paid call: 204, not counted.
const pre = await send(search, { method: 'OPTIONS' });
assert.equal(pre.status, 204); assert.deepEqual(pre.labels, []);
// Free answers are not counted.
assert.deepEqual((await send(forecast, { url: '/?list=1' })).labels, []);
assert.deepEqual((await send(gate, { url: '/?health=1' })).labels, []);
// MCP: counted for the service and for the channel, with the caller's user agent.
const rpc = (payment, headers = {}) => send(mcp, { method: 'POST', headers, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sql_write_gate', arguments: body, ...(payment ? { _meta: { 'x402/payment': payment } } : {}) } } });
assert.deepEqual((await rpc()).labels, ['sql-write-gate-due', 'mcp-due']);
assert.deepEqual((await rpc({ x402Version: 2, accepted: due.json.accepts[0], payload: {} })).labels, ['sql-write-gate-paid', 'mcp-paid']);
assert.deepEqual((await rpc(null, { 'user-agent': 'caixa-bot/1.0' })).labels, ['sql-write-gate-team', 'mcp-team']);
// A dead counter never touches the answer.
counterDown = true;
assert.equal((await post({ headers: pay })).json.paid, true);
process.stdout.write('x402-count: ok\n');
