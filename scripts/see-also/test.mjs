// node scripts/see-also/test.mjs — related services: real addresses, the price the catalog charges, in the 402 body and header.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { seeAlso } from '../../api/_see-also.js';
import data from '../../api/data.js';
import webRead from '../../api/web-read.js';

const catalog = JSON.parse(fs.readFileSync(new URL('../../public/.well-known/x402', import.meta.url))).resources;
let links = 0;
for (const { url } of catalog) {
  const service = url.split('/').pop();
  for (const r of seeAlso(service)) {
    const entry = catalog.find((e) => e.url === r.url.split('?')[0]);
    assert.ok(entry, r.url); assert.notEqual(entry.url, url);
    assert.equal(String(Math.round(Number(r.price_usd) * 1e6)), entry.accepts[0].amount, r.url); links++;
  }
}
assert.ok(links >= 15);
const ask = async (handler, url) => { const o = { h: {} }; const res = { setHeader(k, v) { o.h[k] = v; }, status(c) { o.status = c; return res; }, json(b) { o.json = b; } }; await handler({ method: 'GET', url, headers: {} }, res); return o; };
for (const [h, u, s] of [[webRead, '/api/web-read?url=https://example.com', 'web-read'], [data, '/api/weather?q=Berlin', 'weather']]) {
  const r = await ask(h, u);
  assert.equal(r.status, 402); assert.deepEqual(r.json.see_also, seeAlso(s));
  const head = r.h['PAYMENT-REQUIRED']; assert.deepEqual(JSON.parse(Buffer.from(head, 'base64')), r.json); assert.ok(head.length < 8000, `header ${head.length}`);
}
assert.equal((await ask(data, '/api/token-risk')).json.see_also, undefined);
console.log(`see-also: ok (${links} links)`);
