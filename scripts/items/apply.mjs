// Lists every address per pair and per city in resourceUrls of /.well-known/x402. Run after changing api/_items.js:
//   node scripts/items/apply.mjs
// "resources" keeps one entry per service on purpose: our registration job reads it, and one directory entry per city would be spam.
import fs from 'node:fs';
import { itemPaths } from '../../api/_items.js';

const file = 'public/.well-known/x402', j = JSON.parse(fs.readFileSync(file, 'utf8'));
const isItem = (u) => /\/api\/(weather|exchange-rate)\/./.test(u);
j.resourceUrls = [...j.resourceUrls.filter((u) => !isItem(u)), ...itemPaths().map((p) => `https://leandrocaladoferreira.com${p}`)];
fs.writeFileSync(file, `${JSON.stringify(j, null, 1)}\n`);
console.log(`${j.resourceUrls.length} addresses listed`);

// OpenAPI: one path per address as well. x402scan, the directory most buyers' tools read, registers a site from the paths of
// /openapi.json and cannot expand {pair} or {city}. The 200 answer of each family is written once, in components.
const api = 'public/openapi.json', o = JSON.parse(fs.readFileSync(api, 'utf8'));
for (const p of Object.keys(o.paths)) if (isItem(p) && !p.includes('{')) delete o.paths[p];
const title = (s) => s.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
for (const p of itemPaths()) {
  const [, , family, slug] = p.split('/'), rate = family === 'exchange-rate', batch = o.paths[rate ? '/api/exchange-rate/{pair}' : '/api/weather/{city}'].get;
  const ref = rate ? 'RatePaid' : 'WeatherPaid';
  o.components.responses[ref] = { description: 'Paid answer (JSON)', content: batch.responses['200'].content };
  const [from, to] = slug.toUpperCase().split('-');
  o.paths[p] = { get: {
    operationId: `get_${family}_${slug}`.replace(/-/g, '_'),
    summary: rate ? `${from} to ${to} exchange rate: official daily rate, inverse and date` : `Weather in ${title(slug.slice(0, -3))}, ${slug.slice(-2).toUpperCase()}: now, next 24 hours and daily forecast`,
    responses: { 200: { $ref: `#/components/responses/${ref}` }, 402: { $ref: '#/components/responses/PaymentRequired' } },
    'x-payment-info': { price: { mode: 'fixed', currency: 'USD', amount: rate ? '0.005' : '0.001' }, protocols: [{ x402: {} }] },
  } };
}
fs.writeFileSync(api, `${JSON.stringify(o, null, 1)}\n`);
console.log(`${Object.keys(o.paths).length} paths in OpenAPI`);
