// Launch price: every paid 402 asks US$0.001 until PROMO.ends, says the regular price and the end date, keeps the
// description under 500 characters (Coinbase limit), and the regular price comes back by itself after the date.
import assert from 'node:assert/strict';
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
for (const x of Object.values(now)) {
  assert.ok(x.description.length <= 500, `${x.service}: ${x.description.length} characters`);
  if (on) {
    assert.equal(x.amount, PROMO.amount, x.service);
    assert.ok(x.description.includes(`US$0.001 per call until ${PROMO.ends.slice(0, 10)} (then US$`), x.service);
  } else assert.notEqual(x.amount, PROMO.amount, x.service);
}
console.log(`x402-promo: ok (${on ? 'launch price on' : 'regular prices'}, ${SERVICES.length} services)`);
