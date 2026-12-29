// node scripts/x402-solana/test.mjs — the 402 offers USDC on Solana next to Base, a Solana payment goes only to the
// facilitator whose fee payer is in the offer, and Base keeps working when no facilitator offers Solana.
import assert from 'node:assert/strict';
import { acceptsFor, matchAccepted, resetSolanaCache, SOLANA_NETWORK, USDC_SOLANA, SOLANA_PAY_TO, USDC_BASE, PAY_TO } from '../../api/_x402.js';
import gate from '../../api/sql-write-gate.js';
import webRead from '../../api/web-read.js';

const FEE = 'FeePayer1111111111111111111111111111111111';
let supported = true, ata = true; const calls = [];
globalThis.fetch = async (u, opt = {}) => {
  const url = String(u); calls.push(url);
  const j = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (url.endsWith('/supported')) return supported && url.includes('payai') ? j({ kinds: [{ x402Version: 2, scheme: 'exact', network: SOLANA_NETWORK, extra: { feePayer: FEE } }, { x402Version: 2, scheme: 'exact', network: 'eip155:8453' }] }) : j({}, 404);
  if (url.includes('solana.com')) return j({ jsonrpc: '2.0', id: 1, result: { value: ata ? [{ pubkey: 'Ata' }] : [] } });
  if (url.endsWith('/verify')) return j({ isValid: true, payer: 'Buyer' });
  if (url.endsWith('/settle')) { const b = JSON.parse(opt.body); return j({ success: true, transaction: 'sig', network: b.paymentRequirements.network, payer: 'Buyer' }); }
  throw new Error(`unexpected fetch ${url}`);
};
const call = async (handler, { method = 'POST', body, headers = {}, url = '/api/sql-write-gate' } = {}) => {
  const out = { headers: {} }; const res = { setHeader(k, v) { out.headers[k.toLowerCase()] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; }, end() { return res; } };
  await handler({ method, url, headers, body, query: Object.fromEntries(new URL(url, 'https://x').searchParams) }, res); return out;
};

assert.equal(SOLANA_PAY_TO, 'F5jwNNmAHj1yAjk5jMbJ7iAVwprbxrPxj2Wq1jRZnKtX');
resetSolanaCache();
const offer = await acceptsFor('1000');
assert.equal(offer.length, 2);
assert.deepEqual(offer[1], { scheme: 'exact', network: SOLANA_NETWORK, asset: USDC_SOLANA, amount: '1000', payTo: SOLANA_PAY_TO, maxTimeoutSeconds: 300, extra: { feePayer: FEE } });
assert.equal(offer[0].payTo, PAY_TO);

// Matching: Solana addresses keep their case; a wrong fee payer, amount or receiver is refused.
assert.equal(matchAccepted({ ...offer[1] }, offer), offer[1]);
assert.equal(matchAccepted({ ...offer[1], payTo: SOLANA_PAY_TO.toLowerCase() }, offer), null);
assert.equal(matchAccepted({ ...offer[1], extra: { feePayer: 'Other' } }, offer), null);
assert.equal(matchAccepted({ ...offer[1], amount: '999' }, offer), null);
assert.equal(matchAccepted({ ...offer[0], payTo: PAY_TO.toUpperCase().replace('0X', '0x') }, offer), offer[0], 'EVM ignores case');

// 402 of a custom handler and of a paidGet service both list the two networks.
const body = { sql: "DELETE FROM orders WHERE id = 1", writable_tables: ['orders'], max_rows: 5 };
let r = await call(gate, { body });
assert.equal(r.status, 402); assert.deepEqual(r.body.accepts.map((a) => a.network), ['eip155:8453', SOLANA_NETWORK]);
r = await call(webRead, { method: 'GET', url: '/api/web-read' });
assert.equal(r.status, 402); assert.deepEqual(r.body.accepts.map((a) => a.network), ['eip155:8453', SOLANA_NETWORK]);

// A Solana payment is verified and settled only at the facilitator that owns the fee payer (PayAI here).
const pay = (accepted) => ({ 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted, payload: { transaction: 'base64tx' } })).toString('base64') });
calls.length = 0;
r = await call(gate, { body, headers: pay(offer[1]) });
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.equal(r.body.settlement.network, SOLANA_NETWORK); assert.equal(r.body.settlement.asset, USDC_SOLANA); assert.equal(r.body.settlement.payTo, SOLANA_PAY_TO);
const pay_calls = calls.filter((u) => /\/(verify|settle)$/.test(u));
assert.ok(pay_calls.length === 2 && pay_calls.every((u) => u.includes('facilitator.payai.network')), pay_calls.join(' '));
// Base still pays as before, with the Base receipt.
r = await call(gate, { body, headers: pay(offer[0]) });
assert.equal(r.status, 200); assert.equal(r.body.settlement.asset, USDC_BASE); assert.equal(r.body.settlement.payTo, PAY_TO);
// Solana terms with a fee payer nobody offered are refused before any facilitator call.
calls.length = 0;
r = await call(gate, { body, headers: pay({ ...offer[1], extra: { feePayer: 'Other' } }) });
assert.equal(r.status, 402); assert.equal(calls.filter((u) => /\/(verify|settle)$/.test(u)).length, 0);

// The receiving wallet has no USDC account yet: Base only (a Solana payment would fail at the facilitator).
ata = false; resetSolanaCache();
assert.deepEqual((await acceptsFor('1000')).map((a) => a.network), ['eip155:8453']);
ata = true; resetSolanaCache();
// No facilitator offers Solana: Base only, nothing breaks.
supported = false; resetSolanaCache();
assert.deepEqual((await acceptsFor('1000')).map((a) => a.network), ['eip155:8453']);
r = await call(gate, { body });
assert.equal(r.body.accepts.length, 1);
console.log('x402-solana: ok');
