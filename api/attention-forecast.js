// x402 v2 pay-per-call: 28-day public-attention forecast for one topic (AI tools, data tools, coins, stocks, apps, games, gadgets).
// Source: Trend Radar (Wikipedia pageviews + Google TimesFM 2.5), refreshed daily. Price: US$0.01 per call (10000 USDC atomic, 6dp).
// Free: GET ?list=1 returns the topic slugs. Paid: GET ?item=<slug>.
// Facilitators: Coinbase CDP first when its keys exist (Bazaar / Agentic.Market indexing), then PayAI, then 0xGasless.
// Settle always goes to the facilitator that verified. Public payTo only; no private key or seed here.
import { generateJwt } from '@coinbase/cdp-sdk/auth';

const PAY_TO = process.env.X402_PAY_TO || '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7';
const USDC_BASE = '0x833589fCD6eDb6E08f4c7c32d4f71b54bdA02913';
const AMOUNT = '10000';
const RESOURCE = 'https://leandrocaladoferreira.com/api/attention-forecast';
const DATA = 'https://raw.githubusercontent.com/leandrocaladoapi-glitch/leandrocalado/trend-data/radar.json';
const pick = (...n) => { for (const k of n) if (process.env[k]) return process.env[k]; return ''; };
const CDP_ID = pick('CDP_API_KEY_ID', 'CDP_API_KEY_NAME', 'COINBASE_API_KEY_ID');
const CDP_SECRET = pick('CDP_API_KEY_SECRET', 'CDP_API_KEY_PRIVATE_KEY', 'COINBASE_API_KEY_SECRET');
const CDP_HOST = 'api.cdp.coinbase.com';
const CDP_BASE = `https://${CDP_HOST}/platform/v2/x402`;
const FACILITATORS = [...(CDP_ID && CDP_SECRET ? [CDP_BASE] : []), 'https://facilitator.payai.network', 'https://x402.0xgasless.com'];
const DESCRIPTION = 'Daily 28-day public-attention forecast for one topic: AI tools, data/AI engineering tools, crypto coins, stocks, apps, games and gadgets. Returns the last 28 days of Wikipedia pageviews, a TimesFM 2.5 forecast with a 10-90% band, expected change, rising/falling signal and the public backtest error. Attention, not price: not financial advice. US$0.01 per call in USDC on Base. Free topic list: ?list=1.';

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let cache = { at: 0, data: null };
async function radar() {
  if (cache.data && Date.now() - cache.at < 15 * 60 * 1000) return cache.data;
  const r = await fetch(DATA);
  if (!r.ok) throw new Error('radar unavailable');
  cache = { at: Date.now(), data: await r.json() };
  return cache.data;
}

const requirement = () => ({ scheme: 'exact', network: 'eip155:8453', asset: USDC_BASE, amount: AMOUNT, payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: 'USD Coin', version: '2' } });
function challenge(res, item, error = 'Payment Required') {
  const body = {
    x402Version: 2, error,
    resource: { url: item ? `${RESOURCE}?item=${encodeURIComponent(item)}` : RESOURCE, description: DESCRIPTION, serviceName: 'Attention Forecast API', tags: ['data', 'forecast', 'trends', 'ai-tools', 'crypto', 'stocks', 'time-series', 'timesfm'], mimeType: 'application/json' },
    accepts: [requirement()],
    extensions: { bazaar: {
      info: { input: { type: 'http', method: 'GET', queryParams: { item: 'chatgpt' } },
              output: { type: 'json', example: { paid: true, item: 'chatgpt', category: 'AI tools', views_last28: 1000000, views_next28: 1050000, change: 0.05, change_low: -0.08, change_high: 0.19, signal: 'flat', backtest: { median_error_model_pct: 9.9, direction_hit_rate_pct: 86.7 } } } },
      schema: { type: 'object', properties: { input: { type: 'object', properties: { type: { type: 'string' }, method: { type: 'string' }, queryParams: { type: 'object', properties: { item: { type: 'string', description: 'Topic slug from ?list=1' } }, required: ['item'] } }, required: ['type', 'method'] }, output: { type: 'object', properties: { type: { type: 'string' }, example: { type: 'object' } }, required: ['type', 'example'] } }, required: ['input', 'output'] },
    } },
    list: `${RESOURCE}?list=1`,
  };
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}
async function headersFor(base, path) {
  const h = { 'content-type': 'application/json' };
  if (base === CDP_BASE) {
    const jwt = await generateJwt({ apiKeyId: CDP_ID, apiKeySecret: CDP_SECRET.replace(/\\n/g, '\n'), requestMethod: 'POST', requestHost: CDP_HOST, requestPath: `/platform/v2/x402${path}`, expiresIn: 120 });
    h.authorization = `Bearer ${jwt}`;
  }
  return h;
}
async function facilitator(path, payload, reqs, only) {
  let last;
  for (const base of (only ? [only] : FACILITATORS)) {
    try {
      const r = await fetch(base + path, { method: 'POST', headers: await headersFor(base, path), body: JSON.stringify({ x402Version: 2, paymentPayload: payload, paymentRequirements: reqs }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return { base, ...j };
      last = { base, status: r.status, ...j };
    } catch (e) { last = { base, error: String(e) }; }
  }
  return last || { error: 'no facilitator' };
}

export default async function handler(req, res) {
  const url = new URL(req.url || '/', 'https://leandrocaladoferreira.com');
  let data;
  try { data = await radar(); } catch { return res.status(503).json({ error: 'forecast data temporarily unavailable; nothing was charged' }); }
  const items = data.items || [];
  if (url.searchParams.get('list') === '1') {
    return res.status(200).json({ free: true, data_through: data.data_through, count: items.length, price_per_item_usd: '0.01', items: items.map((i) => ({ item: slug(i.name), name: i.name, category: i.category })) });
  }
  const want = slug(url.searchParams.get('item') || '');
  const hit = items.find((i) => slug(i.name) === want);
  if (!want || !hit) {
    // Unknown or missing item: answer the 402 terms so agents can discover the price, plus the free list link. Nothing is charged.
    if (!req.headers['payment-signature'] && !req.headers['x-payment']) return challenge(res, want || undefined, want ? 'Unknown item; see list' : 'Payment Required');
    return res.status(404).json({ error: 'unknown item; nothing was charged', list: `${RESOURCE}?list=1` });
  }
  const header = req.headers['payment-signature'] || req.headers['x-payment'];
  if (!header) return challenge(res, want);
  let payload;
  try { payload = JSON.parse(Buffer.from(String(header), 'base64').toString('utf8')); } catch { return challenge(res, want, 'Invalid payment header encoding'); }
  const reqs = requirement();
  const a = payload.accepted || {};
  if (payload.x402Version !== 2 || a.scheme !== 'exact' || a.network !== reqs.network || String(a.asset).toLowerCase() !== USDC_BASE.toLowerCase() || String(a.amount) !== AMOUNT || String(a.payTo).toLowerCase() !== PAY_TO.toLowerCase()) return challenge(res, want, 'Payment terms do not match current requirements');
  const verify = await facilitator('/verify', payload, reqs);
  if (!verify.isValid) return challenge(res, want, verify.invalidReason || verify.errorReason || 'Payment verification failed');
  const settlement = await facilitator('/settle', payload, reqs, verify.base);
  if (!settlement.success) return challenge(res, want, settlement.errorReason || settlement.invalidReason || 'Payment settlement failed');
  res.setHeader('PAYMENT-RESPONSE', Buffer.from(JSON.stringify(settlement)).toString('base64'));
  const { history, ...rest } = hit;
  res.status(200).json({
    paid: true, item: want, ...rest, history_last28: (history || []).slice(-28),
    generated_at: data.generated_at, data_through: data.data_through, horizon_days: data.horizon_days, model: data.model,
    metric: data.metric, backtest: data.backtest, disclaimer: 'Public attention (Wikipedia pageviews), not price or sales. Not financial advice.',
    source: 'Trend Radar by Leandro Calado, https://leandrocaladoferreira.com/trend-radar',
    settlement: { transaction: settlement.transaction, network: settlement.network, payer: settlement.payer, amount: AMOUNT, asset: USDC_BASE, payTo: PAY_TO },
  });
}
