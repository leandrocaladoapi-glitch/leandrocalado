// Shared x402 seller plumbing: facilitators and the public health check. Not a route (Vercel skips api/_*.js).
// Order: Coinbase CDP first when its keys exist (settlements there get indexed in the x402 Bazaar / Agentic.Market),
// then PayAI (account-less, indexes settled payments), then 0xGasless. No private key or seed on the seller side.
import { generateJwt } from '@coinbase/cdp-sdk/auth';

// EIP-55 checksum matters: viem and ethers refuse to sign when the letter case is wrong.
export const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const PAY_TO = process.env.X402_PAY_TO || '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7';

const CDP_HOST = 'api.cdp.coinbase.com';
const CDP_PATH = '/platform/v2/x402';
const CDP_BASE = `https://${CDP_HOST}${CDP_PATH}`;
// Coinbase has used several names for the same two values.
const pick = (...names) => { for (const n of names) if (process.env[n]) return process.env[n]; return ''; };
const CDP_ID = pick('CDP_API_KEY_ID', 'CDP_API_KEY_NAME', 'COINBASE_API_KEY_ID', 'COINBASE_API_KEY_NAME', 'CDP_KEY_ID', 'CDP_API_KEY');
const CDP_SECRET = pick('CDP_API_KEY_SECRET', 'CDP_API_KEY_PRIVATE_KEY', 'COINBASE_API_KEY_SECRET', 'COINBASE_API_PRIVATE_KEY', 'CDP_KEY_SECRET', 'CDP_PRIVATE_KEY', 'CDP_SECRET');
const CDP_ON = Boolean(CDP_ID && CDP_SECRET);
export const FACILITATORS = [
  ...(CDP_ON ? [CDP_BASE] : []),
  ...(process.env.X402_FACILITATOR_URLS || 'https://facilitator.payai.network,https://x402.0xgasless.com').split(',').map((s) => s.trim()).filter(Boolean),
];

async function headersFor(base, method, path) {
  const h = { 'content-type': 'application/json' };
  if (base === CDP_BASE) {
    const jwt = await generateJwt({ apiKeyId: CDP_ID, apiKeySecret: CDP_SECRET.replace(/\\n/g, '\n'), requestMethod: method, requestHost: CDP_HOST, requestPath: CDP_PATH + path, expiresIn: 120 });
    h.authorization = `Bearer ${jwt}`;
  }
  return h;
}

// ok(result) decides whether an answer is final. A decided refusal (HTTP 200 with isValid:false or success:false)
// is not: the signed authorization is portable, so the next facilitator gets a try. `first` is tried before the others
// (settle starts with the facilitator that verified).
async function facilitator(path, payload, reqs, version, ok, first) {
  let last;
  const order = first ? [first, ...FACILITATORS.filter((b) => b !== first)] : FACILITATORS;
  for (const base of order) {
    try {
      const r = await fetch(base + path, { method: 'POST', headers: await headersFor(base, 'POST', path), body: JSON.stringify({ x402Version: version, paymentPayload: payload, paymentRequirements: reqs }), signal: AbortSignal.timeout(8000) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && ok(j)) return { ...j, base };
      last = { ...j, base, status: r.status };
    } catch (e) { last = { base, error: String(e) }; }
  }
  return last || { error: 'no facilitator' };
}
export const verifyPayment = (payload, reqs, version = 2) => facilitator('/verify', payload, reqs, version, (j) => j.isValid === true);
export const settlePayment = (payload, reqs, version = 2, first) => facilitator('/settle', payload, reqs, version, (j) => j.success === true, first);

// Public health check: is the Coinbase facilitator configured, and does it accept our key? Never returns a secret.
export async function health(res, service, extra = {}) {
  let cdpAuthOk = null;
  if (CDP_ON) {
    try {
      const r = await fetch(`${CDP_BASE}/supported`, { headers: await headersFor(CDP_BASE, 'GET', '/supported'), signal: AbortSignal.timeout(8000) });
      cdpAuthOk = r.ok;
    } catch { cdpAuthOk = false; }
  }
  res.status(200).json({ service, payTo: PAY_TO, facilitators: FACILITATORS.map((u) => new URL(u).host), cdpConfigured: CDP_ON, cdpAuthOk, ...extra });
}

// Paid-call instrumentation (23/12/2026, after first US$0.005 settlement arrived unidentified):
// one structured line per settled call in Vercel logs, plus optional webhook POST when
// X402_LOG_WEBHOOK is set. Never logs signatures, keys or full payment payloads.
export function logPaidCall({ endpoint, req, payload, settlement, amount }) {
  try {
    const az = (payload && payload.payload && payload.payload.authorization) || {};
    const entry = {
      event: 'x402_paid_call',
      ts: new Date().toISOString(),
      endpoint,
      amount_atomic: String(amount),
      payer: (settlement && settlement.payer) || az.from || null,
      facilitator: settlement && settlement.base ? new URL(settlement.base).host : null,
      transaction: (settlement && (settlement.transaction || settlement.txHash)) || null,
      network: (settlement && settlement.network) || null,
      x402_version: payload && payload.x402Version === 1 ? 1 : 2,
      user_agent: (req && req.headers && req.headers['user-agent']) || null,
      referer: (req && req.headers && (req.headers.referer || req.headers.referrer)) || null,
    };
    console.log(JSON.stringify(entry));
    const hook = process.env.X402_LOG_WEBHOOK;
    if (hook) fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(entry), signal: AbortSignal.timeout(3000) }).catch(() => {});
    return entry;
  } catch { return null; }
}

// Launch price (order of 28/12/2026): every paid call costs US$0.001 until PROMO.ends, then the regular price comes
// back by itself. Read at request time, so a warm function switches without a deploy. X402_PROMO_ENDS overrides the
// date (tests set it in the past to check regular prices).
export const PROMO = { amount: '1000', usd: '0.001', ends: process.env.X402_PROMO_ENDS || '2027-01-10T23:59:59Z' };
export const promoOn = (now = Date.now()) => now <= Date.parse(PROMO.ends);
export const usdOf = (atomic) => String(Number(atomic) / 1e6);
// Atomic USDC amount to charge now for a service whose regular price is `regular`.
export const priceNow = (regular, now = Date.now()) => (promoOn(now) ? PROMO.amount : regular);
// The description with the price that holds now: "US$0.005 per call" becomes
// "US$0.001 per call until 2027-01-10 (then US$0.005)" during the launch price. Kept under 500 characters (Coinbase limit).
export function pricedText(text, regular, now = Date.now()) {
  if (!promoOn(now)) return text;
  const r = usdOf(regular);
  return text.replace(`US$${r} per call`, `US$${PROMO.usd} per call until ${PROMO.ends.slice(0, 10)} (then US$${r})`);
}
// Extra field for 402 bodies and health: what the promotion is, so a buyer agent sees the regular price and the end date.
export const promoInfo = (regular, now = Date.now()) => (promoOn(now) && regular !== PROMO.amount
  ? { launch_price_usd: PROMO.usd, regular_price_usd: usdOf(regular), ends: PROMO.ends } : null);
