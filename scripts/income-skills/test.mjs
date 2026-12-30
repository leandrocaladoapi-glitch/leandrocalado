// INCOME_PACK_KEY=... node scripts/income-skills/test.mjs
// Each product shows its own price on its own address, refuses the other product's payment and receipt, and delivers its file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import handler, { pack, sheet, shop } from '../../api/income-skills.js';
const ask = async (url, headers = {}) => { const o = {}; const res = { setHeader() {}, status(c) { o.status = c; return res; }, json(b) { o.json = b; } }; await handler({ method: 'GET', url, headers }, res); return o; };
const price = async (u) => (await ask(u)).json.accepts[0].amount;
assert.equal(await price('/api/income-skills?pack=income-skills'), '9000000');
assert.equal(await price('/api/income-skills'), '9000000');
for (const u of ['/api/price-sheet', '/api/price-sheet?pack=price-sheet', '/api/income-skills?sku=price-sheet', '/api/price-sheet?sku=price-sheet', '/api/income-skills?pack=price-sheet']) assert.equal(await price(u), '1000000', u);
for (const u of ['/api/file-shop', '/api/file-shop?pack=file-shop', '/api/income-skills?sku=file-shop', '/api/file-shop?sku=file-shop']) assert.equal(await price(u), '5000000', u);
assert.ok((await ask('/api/file-shop')).json.resource.description.length <= 500);
assert.equal((await ask('/api/price-sheet?pack=nope')).status, 400);
const one = (await ask('/api/price-sheet')).json;
assert.equal(one.input_required, undefined);
assert.equal(one.resource.url, 'https://leandrocaladoferreira.com/api/price-sheet');
assert.ok(one.resource.description.length <= 500, String(one.resource.description.length));
// A US$1 payment does not buy the US$9 pack.
const cheap = Buffer.from(JSON.stringify({ x402Version: 2, accepted: one.accepts[0], payload: {} })).toString('base64');
assert.match((await ask('/api/income-skills?pack=income-skills', { 'payment-signature': cheap })).json.error, /terms do not match/);
if (process.env.INCOME_PACK_KEY) {
  const a = pack.receiptFor('test-a'), b = sheet.receiptFor('test-b'), c = shop.receiptFor('test-c');
  assert.equal((await ask(`/api/price-sheet?receipt=${c}`)).status, 404);
  assert.equal((await ask(`/api/file-shop?receipt=${b}`)).status, 404);
  assert.equal((await ask(`/api/price-sheet?sku=price-sheet&receipt=${a}`)).status, 404);
  assert.equal((await ask(`/api/income-skills?receipt=${b}`)).status, 404);
  for (const [u, n] of [[`/api/income-skills?receipt=${a}`, 'income-skills-pack.zip'], [`/api/price-sheet?receipt=${b}`, 'agent-api-price-sheet.zip'], [`/api/file-shop?sku=file-shop&receipt=${c}`, 'usdc-file-shop.zip']]) {
    const { status, json } = await ask(u);
    assert.equal(status, 200); assert.equal(json.filename, n);
    const zip = Buffer.from(json.zip_base64, 'base64');
    assert.equal(createHash('sha256').update(zip).digest('hex'), json.sha256);
    console.log(n, zip.length, json.sha256);
  }
} else console.log('no key: delivery not tested');
console.log('income-skills: ok');
