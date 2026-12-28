// node scripts/attention-forecast/test.mjs [radar.json]
// The 402 of /api/attention-forecast promises what the paid answer has: same fields, a signal that exists, right dates.
// With a real radar.json (branch trend-data) the same checks run on every topic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import handler from '../../api/attention-forecast.js';
import { outcome } from '../../api/_count.js';
import { priceNow, usdOf } from '../../api/_x402.js';

const row = { name: 'ChatGPT', title: 'ChatGPT', category: 'AI tools', url: 'https://en.wikipedia.org/wiki/ChatGPT', views_last28: 100, views_next28: 91, change: -0.09, change_low: -0.4, change_high: 0.5, signal: 'steady', confident: false, spike_7d: 0.1, history: Array(120).fill(100), forecast: Array(28).fill(91), forecast_low: Array(28).fill(60), forecast_high: Array(28).fill(150) };
const radar = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : { generated_at: '2026-12-27T16:40:50+00:00', data_through: '2026-12-26', horizon_days: 28, model: 'm', metric: 'views', backtest: { window: 'w', series: 1, median_error_model_pct: 10, median_error_naive_pct: 14.8, direction_hit_rate_pct: 79.8 }, items: [row] };
console.log = () => {};
globalThis.fetch = async (url) => {
  const j = (o) => ({ ok: true, status: 200, json: async () => o });
  if (/radar\.json$/.test(url)) return j(radar);
  if (/\/verify$/.test(url)) return j({ isValid: true, payer: '0xabc' });
  if (/\/settle$/.test(url)) return j({ success: true, transaction: '0xtx', network: 'eip155:8453', payer: '0xabc' });
  throw new Error(`unexpected fetch ${url}`);
};
async function get(url, headers = {}) {
  const out = { status: 200, headers: {} };
  const res = { setHeader(k, v) { out.headers[k] = v; return res; }, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; } };
  await handler({ method: 'GET', url, headers }, res);
  return out;
}

const bare = await get('/api/attention-forecast');
assert.equal(bare.status, 402);
assert.deepEqual(bare.json.input_required, ['item']);
assert.equal(outcome({ status: 402, body: bare.json, paymentSent: false }), 'probe');
assert.equal(bare.json.today.item, undefined);

const openapi = JSON.parse(fs.readFileSync(new URL('../../public/openapi.json', import.meta.url), 'utf8')).paths['/api/attention-forecast'].get.responses['200'].content['application/json'];
const signals = openapi.schema.properties.signal.enum;
const { items } = (await get('/api/attention-forecast?list=1')).json;
let biggest = 0;
for (const { item } of items) {
  const due = await get(`/api/attention-forecast?item=${item}`);
  assert.equal(due.status, 402);
  assert.equal(due.json.input_required, undefined);
  assert.equal(due.json.accepts[0].amount, priceNow('10000'));
  assert.equal(due.json.today.item.item, item);
  assert.equal(due.json.today.data_through, radar.data_through);
  assert.ok(due.json.today.forecast_from > radar.data_through);
  assert.equal((Date.parse(due.json.today.forecast_to) - Date.parse(due.json.today.forecast_from)) / 864e5 + 1, 28);
  // The free block never carries the forecast itself.
  assert.ok(!/views_|change|signal|"forecast"/.test(JSON.stringify(due.json.today)));
  assert.ok(due.json.resource.description.length <= 500);
  assert.equal(Buffer.from(due.headers['PAYMENT-REQUIRED'], 'base64').toString('utf8'), JSON.stringify(due.json));
  biggest = Math.max(biggest, due.headers['PAYMENT-REQUIRED'].length);
  const paid = await get(`/api/attention-forecast?item=${item}`, { 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: due.json.accepts[0], payload: {} })).toString('base64') });
  assert.equal(paid.status, 200);
  const example = due.json.extensions.bazaar.info.output.example;
  for (const k of Object.keys(example)) assert.ok(k in paid.json, `example promises ${k}`);
  for (const k of Object.keys(openapi.schema.properties)) assert.ok(k in paid.json, `OpenAPI promises ${k}`);
  assert.deepEqual(example, openapi.example);
  assert.ok(signals.includes(paid.json.signal) && signals.includes(example.signal));
  assert.equal(paid.json.forecast.length, 28);
  assert.equal(paid.json.forecast_from, due.json.today.forecast_from);
}
assert.ok(biggest < 8000, `402 header has ${biggest} characters`);
process.stdout.write(`attention-forecast: ok (${items.length} topics, 402 header up to ${biggest} characters)\n`);
