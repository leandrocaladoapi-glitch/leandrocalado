// node scripts/weather/test.mjs
// Real MET Norway answers saved on 2026-12-29 (berlin, new-york, sydney), the clock fixed, facilitator mocked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePlaces, findPlace, forecast } from '../../api/_weather.js';

const saved = { 52.52: 'berlin', 40.71: 'new-york', '-33.87': 'sydney' };
const file = (n) => JSON.parse(fs.readFileSync(new URL(`${n}.json`, import.meta.url)));
const now = Date.parse('2026-12-29T18:50:00Z');
let calls = [], down = false, settled = 0, notModified = false;
const fetcher = async (u, o) => {
  calls.push([u, o]);
  if (down) return { status: 503, headers: new Headers() };
  const j = file(saved[new URL(u).searchParams.get('lat')]);
  return { status: notModified ? 304 : 200, headers: new Headers({ expires: j.cabecalhos.Expires, 'last-modified': j.cabecalhos['Last-Modified'] }), json: async () => j.corpo };
};

// Names
assert.equal(findPlace('sao paulo').name, 'São Paulo');
for (const [q, cc] of [['New York', 'US'], ['Köln', 'DE'], ['Cologne', 'DE'], ['München', 'DE'], ['Bombay', 'IN'], ['London', 'GB'], ['London, CA', 'CA'], ['Paris', 'FR'], ['Paris, US', 'US'], ['Washington, DC', 'US']]) assert.equal(findPlace(q).country, cc, q);
assert.equal(findPlace('Portland').region, 'OR'); assert.equal(findPlace('Portland').other_matches, 2); assert.equal(findPlace('Portland, ME').region, 'ME');
assert.ok(findPlace('Nowhereville').error); assert.ok(findPlace('99,1').error);
assert.ok(parsePlaces('').error); assert.ok(parsePlaces(Array(11).fill('Berlin').join(';')).error); assert.ok(parsePlaces('Nowhereville').error);

// Shape
const { input } = parsePlaces('Berlin; New York; -33.87,151.21; Nowhereville');
const r = await forecast(input, { fetcher, now });
assert.deepEqual([r.delivered, r.body.places_ok, r.body.places_failed], [true, 3, 1]);
const [berlin, , sydney] = r.body.results;
assert.equal(berlin.timezone, 'Europe/Berlin'); assert.equal(sydney.timezone, 'Australia/Sydney');
assert.equal(berlin.now.time, '2026-12-29T18:00:00Z'); assert.equal(berlin.hourly.length, 24);
assert.equal(berlin.daily[0].partial, true); assert.equal(sydney.daily[0].date, '2026-12-30', 'local calendar');
// Rain of one whole local day, added straight from the hourly amounts of the saved file.
const rain = file('berlin').corpo.properties.timeseries.filter((x) => x.time >= '2026-12-29T23:00:00Z' && x.time < '2026-12-30T23:00:00Z');
assert.equal(rain.length, 24);
assert.equal(berlin.daily[1].precip_mm, Math.round(rain.reduce((a, x) => a + x.data.next_1_hours.details.precipitation_amount, 0) * 10) / 10);
assert.equal(berlin.daily[1].max_c, Math.max(...rain.map((x) => x.data.instant.details.air_temperature)));
for (const x of r.body.results.filter((p) => p.ok)) for (const d of x.daily) assert.ok(d.min_c <= d.max_c && d.precip_mm >= 0);

// The source is asked once until Expires, says who we are, is revalidated later, and an outage is stale or free.
assert.equal(calls.length, 3); assert.match(calls[0][1].headers['user-agent'], /leandrocaladoferreira\.com/);
await forecast(input, { fetcher, now }); assert.equal(calls.length, 3);
const later = Date.parse(file('berlin').cabecalhos.Expires) + 60e3, one = parsePlaces('Berlin').input;
notModified = true; assert.equal((await forecast(one, { fetcher, now: later })).delivered, true);
assert.ok(calls.at(-1)[1].headers['if-modified-since']); notModified = false;
down = true;
assert.equal((await forecast(one, { fetcher, now: later + 3600e3 })).body.results[0].stale, true);
assert.equal((await forecast(one, { fetcher, now: later + 9 * 3600e3 })).delivered, false);

// Handler: 402 without payment, 400 for a bad place, no settlement when the source is down.
globalThis.fetch = async (u, o) => {
  if (/\/verify$/.test(u)) return { ok: true, status: 200, json: async () => ({ isValid: true }) };
  if (/\/settle$/.test(u)) { settled++; return { ok: true, status: 200, json: async () => ({ success: true, transaction: '0xtx' }) }; }
  return fetcher(u, o);
};
const { default: handler } = await import('../../api/_weather-svc.js');
const ask = async (q, payment) => { const out = {}; const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.json = b; } }; await handler({ method: 'GET', url: `/api/weather?q=${encodeURIComponent(q)}`, headers: payment ? { 'payment-signature': payment } : {} }, res); return out; };
const due = await ask('Berlin');
assert.equal(due.status, 402); assert.ok(due.json.resource.description.length <= 500 && due.json.resource.tags.length <= 5);
assert.ok((await ask('')).json.input_required); assert.equal((await ask('Nowhereville')).status, 400);
const pay = Buffer.from(JSON.stringify({ x402Version: 2, accepted: due.json.accepts[0], payload: {} })).toString('base64');
assert.equal((await ask('48.85,2.35', pay)).status, 502); assert.equal(settled, 0, 'nothing delivered, nothing charged');
down = false; saved['41'] = 'new-york';
const paid = await ask('41,-74', pay);
assert.equal(paid.status, 200); assert.equal(paid.json.paid, true); assert.equal(settled, 1);

// The example in the 402 is a real answer, cut to one hour and one day, and OpenAPI has every field.
const ex = due.json.extensions.bazaar.info.output.example;
const cut = (x) => ({ ...x, hourly: x.hourly.slice(0, 1), daily: x.daily.slice(1, 2) });
assert.deepEqual(ex.results, [cut(berlin)]);
const schema = JSON.parse(fs.readFileSync(new URL('../../public/openapi.json', import.meta.url))).paths['/api/weather'].get.responses['200'].content['application/json'].schema.properties;
for (const k of Object.keys(paid.json)) assert.ok(schema[k], `openapi: ${k}`);
const rs = schema.results.items.properties;
for (const k of Object.keys(berlin)) assert.ok(rs[k], `openapi: ${k}`);
for (const k of Object.keys(berlin.now)) assert.ok(rs.now.properties[k], k);
for (const k of Object.keys(berlin.daily[0])) assert.ok(rs.daily.items.properties[k], k);
console.log('weather: ok');
