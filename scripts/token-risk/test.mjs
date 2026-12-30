// node scripts/token-risk/test.mjs — Token Risk with the network replaced by real answers recorded on 2026-12-30
// (base.blockscout.com and mainnet.base.org, fixtures.json) and the facilitator mocked. No request leaves the machine.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseToken, parseChain, tokenRisk, functionsOf, pct, NOTE } from '../../api/_token-risk.js';
import data from '../../api/data.js';

const fx = JSON.parse(fs.readFileSync(new URL('fixtures.json', import.meta.url)));
const A = fx.names, now = Date.parse('2026-12-30T12:29:41Z');
let down = new Set(), rpcDown = false, seen = [];
const io = {
  get: async (u) => { seen.push(u); if ([...down].some((d) => u.includes(d))) throw new Error('ECONNRESET'); return fx.responses[u] || { status: 404, json: null }; },
  rpc: async (url, body) => { if (rpcDown) return { status: 503, json: null }; return { status: 200, json: fx.rpc[body[0].params[0].to] }; },
};
const risk = (n) => tokenRisk(A[n] || n, io, now);
const codes = (r) => r.body.flag_codes;

// Input: refused before payment.
for (const bad of ['', '0x12', 'USDC', '833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA0291Z', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913,0x4200000000000000000000000000000000000006', '0x0000000000000000000000000000000000000000']) assert.ok(parseToken(bad).error, bad);
assert.equal(parseToken(' 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 ').input, A.usdc);
for (const c of [null, '', 'base', 'BASE', '8453', 'eip155:8453']) assert.equal(parseChain(c).input, 'base', String(c));
for (const c of ['ethereum', '1', 'solana']) assert.ok(parseChain(c).error, c);
assert.equal(pct('1', '3'), 33.3333); assert.equal(pct('5', '0'), null); assert.equal(pct('x', '10'), null);
assert.deepEqual(functionsOf([{ type: 'function', name: 'mint', stateMutability: 'nonpayable' }, { type: 'function', name: 'owner', stateMutability: 'view' }, { type: 'event', name: 'Paused' }]).mint, ['mint']);

// WETH: no owner, no proxy, no privileged function. Only the holder concentration (pools and bridges) is flagged.
const weth = await risk('weth');
assert.equal(weth.delivered, true);
assert.deepEqual(codes(weth), ['top10_over_50pct']);
assert.equal(weth.body.contract.owner_state, 'no_owner_function'); assert.equal(weth.body.contract.proxy, null);
assert.deepEqual([weth.body.symbol, weth.body.decimals, weth.body.contract.verified], ['WETH', 18, true]);
assert.ok(Object.values(weth.body.functions).every((l) => l.length === 0));
assert.equal(weth.body.holders.top10_contracts, 10); assert.equal(weth.body.contract.age_days, null, 'predeploy: no creation transaction');
assert.equal(weth.body.note, NOTE); assert.equal(NOTE, 'Facts read from public on-chain data. Not financial advice.');

// USDC: upgradeable proxy, the implementation ABI is read, an owner, mint, pause and blacklist.
const usdc = await risk('usdc');
assert.deepEqual(codes(usdc), ['upgradeable_proxy', 'owner_active', 'owner_can_mint', 'pause_function', 'blacklist_function']);
assert.equal(usdc.body.contract.proxy.implementation, '0x2ce6311ddae708829bc0784c967b7d77d19fd779');
assert.equal(usdc.body.contract.proxy.implementation_verified, true);
assert.equal(usdc.body.contract.owner, '0x3abd6f64a422225e61e435bae41db12096106df7');
assert.ok(usdc.body.functions.blacklist.includes('blacklist') && usdc.body.functions.upgrade.includes('upgradeTo'));
assert.equal(usdc.body.contract.created_at, '2023-08-18T18:36:29.000000Z'); assert.equal(usdc.body.contract.age_days, 1229);
assert.ok(usdc.body.holders.top10_pct > 20 && usdc.body.holders.top10_pct < 30);

// DEGEN: plain contract with a live owner that can mint and pause.
const degen = await risk('degen');
assert.deepEqual(codes(degen), ['owner_active', 'owner_can_mint', 'pause_function', 'top10_over_50pct']);
assert.match(degen.body.flags[1].evidence, /^mint in the verified ABI; owner 0x704ec5c12ca20a293c2c0b72b22619a4231f3c0d$/);

// AERO: a minter, no owner() at all (the call reverts), so the flag is mint_function, not owner_can_mint.
const aero = await risk('aero');
assert.equal(aero.body.contract.owner_state, 'no_owner_function');
assert.deepEqual(codes(aero), ['mint_function', 'top10_over_50pct']);

// BRETT: fee, limit and trading functions stay in the ABI after the owner renounced; the evidence says so.
const brett = await risk('brett');
assert.equal(brett.body.contract.owner_state, 'renounced');
assert.deepEqual(codes(brett), ['fee_function', 'transfer_limit_function', 'trading_switch_function']);
assert.ok(brett.body.functions.fee.includes('setBuyFees') && brett.body.functions.fee.includes('setSellFees'));
assert.match(brett.body.flags[0].evidence, /owner\(\) is the zero address/);
assert.ok(!codes(brett).includes('owner_active'));

// Unverified source: no ABI, so no function groups and no function flags.
const unv = await risk('unverified1');
assert.equal(unv.delivered, true);
assert.equal(unv.body.contract.verified, false); assert.equal(unv.body.functions, null);
assert.equal(codes(unv)[0], 'unverified_source'); assert.ok(!codes(unv).some((c) => c.endsWith('_function')));

// Facts only: no score, no advice words anywhere in any answer.
for (const r of [weth, usdc, degen, aero, brett, unv]) {
  const s = JSON.stringify(r.body).toLowerCase();
  for (const w of [/"score"/, /safe to/, /\bbuy\b/, /\bsell\b/, /\brug/, /honeypot/, /\binvest/, /recommend/]) assert.ok(!w.test(s), `${r.body.symbol}: ${w}`);
  assert.ok(r.body.flags.every((f) => /^[a-z0-9_]+$/.test(f.code) && f.evidence.length > 5));
}

// Partial and failed reads.
down = new Set(['/holders']);
const noHolders = await risk('degen'); assert.equal(noHolders.delivered, true); assert.deepEqual(noHolders.body.unavailable, ['holders']); assert.equal(noHolders.body.holders, null);
down = new Set(); rpcDown = true;
const noRpc = await risk('usdc'); assert.equal(noRpc.body.contract.owner_state, 'unknown'); assert.ok(noRpc.body.unavailable.includes('owner_and_admin_rpc')); assert.ok(codes(noRpc).includes('mint_function'));
rpcDown = false; down = new Set(['base.blockscout.com']);
const off = await risk('usdc'); assert.equal(off.delivered, false); assert.equal(off.body.reason, 'source_unavailable');
down = new Set();
const missing = await risk('0x1111111111111111111111111111111111111111'); assert.equal(missing.delivered, false); assert.equal(missing.body.reason, 'not_found');

// HTTP through the shared function data.js: 402 terms at full price, free 400s, 502 without settlement, paid answer.
let settled = 0, blockscoutDown = false;
globalThis.fetch = async (u, o = {}) => {
  u = String(u);
  if (/\/verify$/.test(u)) return { ok: true, status: 200, json: async () => ({ isValid: true }) };
  if (/\/settle$/.test(u)) { settled++; return { ok: true, status: 200, json: async () => ({ success: true, transaction: '0xtx', payer: '0xbuyer' }) }; }
  if (u === 'https://mainnet.base.org') { const b = JSON.parse(o.body); return { ok: true, status: 200, json: async () => fx.rpc[b[0].params[0].to] }; }
  if (u.startsWith('https://base.blockscout.com/')) {
    if (blockscoutDown) throw new Error('ECONNREFUSED');
    const r = fx.responses[u] || { status: 404, json: null };
    return { ok: r.status === 200, status: r.status, json: async () => r.json };
  }
  throw new Error(`unexpected fetch ${u}`);
};
const ask = async (url, payment) => { const out = {}; const res = { setHeader(k, v) { (out.h ||= {})[k.toLowerCase()] = v; }, status(c) { out.status = c; return res; }, json(b) { out.json = b; } }; await data({ method: 'GET', url, headers: payment ? { 'payment-signature': payment } : {} }, res); return out; };
const due = await ask('/api/token-risk');
assert.equal(due.status, 402); assert.equal(due.json.accepts[0].amount, '20000'); assert.equal(due.json.promo, undefined, 'full price, outside the launch offer');
assert.equal(due.json.accepts[0].payTo.toLowerCase(), '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7'); assert.equal(due.json.accepts[0].network, 'eip155:8453');
assert.equal(due.json.resource.url, 'https://leandrocaladoferreira.com/api/token-risk'); assert.ok(due.json.input_required);
assert.ok(due.json.resource.description.length <= 500 && due.json.resource.tags.length <= 5 && due.json.resource.serviceName.length <= 32);
assert.equal((await ask('/api/data?service=token-risk')).status, 402);
const pay = Buffer.from(JSON.stringify({ x402Version: 2, accepted: due.json.accepts[0], payload: {} })).toString('base64');
for (const url of ['/api/token-risk?token=0x12', '/api/token-risk?token=USDC', `/api/token-risk?token=${A.usdc}&chain=ethereum`]) {
  for (const p of [undefined, pay]) { const r = await ask(url, p); assert.equal(r.status, 400, url); assert.equal(r.json.charged, false); }
}
assert.equal(settled, 0);
assert.equal((await ask(`/api/token-risk?token=${A.usdc}`)).status, 402, 'valid address without payment: terms');
blockscoutDown = true;
const fail = await ask(`/api/token-risk?token=${A.usdc}`, pay); assert.equal(fail.status, 502); assert.equal(fail.json.charged, false); assert.equal(settled, 0, 'source down: nothing charged');
blockscoutDown = false;
const gone = await ask('/api/token-risk?token=0x1111111111111111111111111111111111111111', pay); assert.equal(gone.status, 502); assert.equal(settled, 0, 'unknown token: nothing charged');
const paid = await ask(`/api/token-risk?token=${A.degen.toUpperCase().replace('0X', '0x')}&chain=base`, pay);
assert.equal(paid.status, 200); assert.equal(settled, 1); assert.equal(paid.json.paid, true); assert.equal(paid.json.symbol, 'DEGEN');
assert.ok(paid.json.flag_codes.includes('owner_can_mint')); assert.equal(paid.json.note, NOTE); assert.ok(paid.h['payment-response']);

// The example in the 402 is today's answer for USDC (top 10 cut to 2), and every field is in OpenAPI and the catalogs.
const ex = due.json.extensions.bazaar.info.output.example, fresh = { paid: true, ...usdc.body };
fresh.holders = { ...fresh.holders, top10: fresh.holders.top10.slice(0, 2) };
assert.deepEqual(ex, JSON.parse(JSON.stringify(fresh)));
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../../public/${p}`, import.meta.url)));
const op = read('openapi.json').paths['/api/token-risk'].get, url = due.json.resource.url;
const fields = op.responses['200'].content['application/json'].schema.properties;
for (const k of Object.keys(ex)) assert.ok(fields[k], `openapi: ${k}`);
assert.equal(op['x-payment-info'].price.amount, '0.02');
for (const f of ['.well-known/x402', '.well-known/x402.json']) {
  const c = read(f), e = c.resources.find((r) => r.url === url);
  assert.equal(e.accepts[0].amount, '20000'); assert.equal(e.price.amount, '0.02'); assert.equal(e.description, due.json.resource.description);
  assert.ok(c.endpoints.find((r) => r.url === url));
}
assert.equal(read('x402market-manifest.json').tools.find((t) => t.url === url).price, '0.02');
assert.equal(read('.well-known/x402-service.json').services.find((s) => s.id === 'token-risk').pricing.base, '0.02');
assert.ok(read('.well-known/ai-catalog.json').resources.find((r) => r.url === url));
assert.ok(read('.well-known/agent-card.json').skills.find((s) => s.id === 'token-risk'));
assert.ok(fs.readFileSync(new URL('../../public/llms.txt', import.meta.url), 'utf8').includes(url));
assert.ok(fs.readFileSync(new URL('../../public/agents/index.html', import.meta.url), 'utf8').includes('id="token-risk"'));
const rewrites = JSON.parse(fs.readFileSync(new URL('../../vercel.json', import.meta.url))).rewrites;
assert.ok(rewrites.findIndex((r) => r.source === '/api/token-risk' && r.destination === '/api/data?service=token-risk') < rewrites.findIndex((r) => r.source === '/(.*)'));
console.log('token-risk: ok');
