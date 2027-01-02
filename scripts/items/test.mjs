// Every address per pair and per city shows its own 402 without input, and two of them deliver the value they name.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import data from '../../api/data.js';
import { itemPaths, CURRENCIES } from '../../api/_items.js';
import { parsePlaces } from '../../api/_weather.js';

const ask = async (url) => { const o = {}; const res = { setHeader() {}, status(c) { o.status = c; return res; }, json(b) { o.json = b; } }; await data({ method: 'GET', url, headers: {} }, res); return o; };
const paths = itemPaths();
assert.equal(paths.length, 30 * 29 + 300); assert.equal(new Set(paths).size, paths.length);
const seen = new Set();
for (const p of paths) {
  const r = await ask(p), d = r.json.resource.description;
  assert.equal(r.status, 402, p); assert.equal(r.json.resource.url, `https://leandrocaladoferreira.com${p}`); assert.equal(r.json.input_required, undefined);
  assert.equal(r.json.accepts[0].amount, p.includes('weather') ? '1000' : '5000'); assert.ok(d.length <= 500 && r.json.resource.serviceName.length <= 32 && !seen.has(d), p); seen.add(d);
  assert.equal(r.json.extensions.bazaar.info.input.queryParams, undefined);
}
assert.equal((await ask('/api/data?service=exchange-rate&item=usd-eur')).json.resource.url, 'https://leandrocaladoferreira.com/api/exchange-rate/usd-eur');
for (const bad of ['/api/exchange-rate/usd-usd', '/api/exchange-rate/usd-xxx', '/api/weather/nowhere-zz']) assert.equal((await ask(bad)).status, 404, bad);
assert.equal((await ask('/api/exchange-rate')).json.resource.url, 'https://leandrocaladoferreira.com/api/exchange-rate');
assert.equal((await ask('/api/weather?q=Berlin')).status, 402);
assert.ok(parsePlaces('35.6895,139.6917').input); assert.equal(CURRENCIES.length, 30);
// Following the links in the 402s reaches every address of a family, starting from the batch endpoint.
for (const f of ['exchange-rate', 'weather']) {
  const found = new Set(), queue = [`/api/${f}`];
  while (queue.length) for (const u of (await ask(queue.pop())).json.one_value_addresses.try) { const p = new URL(u).pathname; if (!found.has(p)) { found.add(p); queue.push(p); } }
  assert.equal(found.size, paths.filter((p) => p.startsWith(`/api/${f}/`)).length, f);
}
const listed = new Set(JSON.parse(fs.readFileSync('public/.well-known/x402', 'utf8')).resourceUrls);
assert.ok(paths.every((p) => listed.has(`https://leandrocaladoferreira.com${p}`)), 'run scripts/items/apply.mjs');
const openapi = JSON.parse(fs.readFileSync('public/openapi.json', 'utf8')), ids = new Set();
for (const p of paths) {
  const op = openapi.paths[p]?.get; assert.ok(op, `${p}: run scripts/items/apply.mjs`); assert.ok(!ids.has(op.operationId), op.operationId); ids.add(op.operationId);
  assert.equal(Math.round(Number(op['x-payment-info'].price.amount) * 1e6), p.includes('weather') ? 1000 : 5000, p);
  assert.ok(openapi.components.responses[op.responses['200'].$ref.split('/').pop()]);
}
console.log(`items: ok (${paths.length} addresses)`);
