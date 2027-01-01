// Launch price: every paid 402 asks US$0.001 until PROMO.ends, says the regular price and the end date, keeps the
// description under 500 characters (Coinbase limit), and the regular price comes back by itself after the date.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PROMO, priceNow, pricedText, promoInfo } from '../../api/_x402.js';
import { mcpPriced } from '../../api/mcp.js';
import { live, SERVICES } from './apply.mjs';

const end = Date.parse(PROMO.ends);
assert.equal(priceNow('5000', end - 1), '1000');
assert.equal(priceNow('5000', end + 1000), '5000');
assert.equal(pricedText('x US$0.005 per call.', '5000', end + 1000), 'x US$0.005 per call.');
assert.equal(pricedText('x US$0.005 per call.', '5000', end - 1), `x US$0.001 per call until ${PROMO.ends.slice(0, 10)} (then US$0.005).`);
assert.equal(promoInfo('5000', end + 1000), null);
assert.equal(mcpPriced('Costs US$0.01 per call x', end - 1), `Costs US$0.001 per call until ${PROMO.ends.slice(0, 10)} (then US$0.01) x`);
assert.equal(mcpPriced('Costs US$0.01 per call x', end + 1000), 'Costs US$0.01 per call x');

const now = await live();
assert.equal(Object.keys(now).length, SERVICES.length);
const on = Date.now() <= end;
// Five services charge US$0.001 for good: the price the Coinbase catalog has listed for them since the launch offer.
const REGULAR = { 'package-check': '1000', 'web-read': '1000', 'table-extract': '1000', weather: '1000', 'load-receipt': '1000', 'sql-write-gate': '5000', 'agent-search': '5000', 'agent-feed': '5000', 'attention-forecast': '10000' };
for (const x of Object.values(now)) {
  assert.ok(x.description.length <= 500, `${x.service}: ${x.description.length} characters`);
  if (on) {
    assert.equal(x.amount, PROMO.amount, x.service);
    assert.ok(x.description.includes(`US$0.001 per call until ${PROMO.ends.slice(0, 10)} (then US$`), x.service);
  } else assert.equal(x.amount, REGULAR[x.service], x.service);
}
// Every offer file an agent can build a payment from asks what the live 402 asks. An old amount there is refused as
// "Payment terms do not match". Fails after the launch price ends until apply.mjs runs again.
const amounts = (o, ctx, out = []) => {
  if (Array.isArray(o)) o.forEach((x) => amounts(x, ctx, out));
  else if (o && typeof o === 'object') {
    if (o.pricing?.base) out.push([String(o.endpoint), String(Math.round(Number(o.pricing.base) * 1e6))]);
    const url = String(typeof o.url === 'string' ? o.url : typeof o.endpoint === 'string' ? o.endpoint : ctx).replace(/^(GET|POST) /, '').split('?')[0];
    for (const [k, v] of Object.entries(o)) {
      if (/^(amount_atomic|maxAmountRequired)$/.test(k) || (k === 'amount' && /^\d+$/.test(v))) out.push([url, String(v)]);
      else if (/^price(Usdc|_usd)?(_per_(request|call))?$/.test(k) && ['string', 'number'].includes(typeof v)) out.push([url, String(Math.round(Number(String(v).replace('$', '')) * 1e6))]);
      else amounts(v, url, out);
    }
  }
  return out;
};
// SQL Cases is outside the launch price: always US$0.005 in every file.
const expected = { ...now, 'https://leandrocaladoferreira.com/api/sql-cases': { amount: '5000' } };
let seen = 0;
for (const f of ['.well-known/x402', '.well-known/x402.json', 'x402market-manifest.json', 'licensing/agent-pricing.json', 'agents/signal.json', 'agents/sql-write-gate.json', '.well-known/x402-service.json']) {
  for (const [url, amount] of amounts(JSON.parse(fs.readFileSync(`public/${f}`, 'utf8')), '')) if (expected[url]) { seen++; assert.equal(amount, expected[url].amount, `${f}: ${url}`); }
}
assert.ok(seen >= 40, `only ${seen} amounts compared`);
// The US$9 pack is not one of the launch-price services: always US$9, no promo field, and a US$0.001 payment is refused.
const pack = (await import('../../api/income-skills.js')).default;
const ask = async (headers = {}) => { const out = {}; const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.json = b; } }; await pack({ method: 'GET', url: '/api/income-skills?pack=income-skills', headers }, res); return out; };
const nine = await ask();
assert.equal(nine.status, 402);
assert.equal(nine.json.accepts[0].amount, '9000000');
assert.equal(nine.json.promo, undefined);
const cheap = Buffer.from(JSON.stringify({ x402Version: 2, accepted: { ...nine.json.accepts[0], amount: PROMO.amount }, payload: {} })).toString('base64');
assert.match((await ask({ 'payment-signature': cheap })).json.error, /terms do not match/);
console.log(`x402-promo: ok (${on ? 'launch price on' : 'regular prices'}, ${SERVICES.length} services)`);
