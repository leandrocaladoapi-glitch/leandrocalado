// x402 v2 pay-per-call: 28-day public-attention forecast for one topic (AI tools, data tools, coins, stocks, apps, games, gadgets).
// Source: Trend Radar (Wikipedia pageviews + Google TimesFM 2.5), refreshed daily. Price: US$0.01 per call (10000 USDC atomic, 6dp).
// Free: GET ?list=1 returns the topic slugs. Paid: GET ?item=<slug>.
// Facilitators: Coinbase CDP first when its keys exist (Bazaar / Agentic.Market indexing), then PayAI, then 0xGasless.
// Settle starts with the facilitator that verified (see _x402.js). Public payTo only; no private key or seed here.
import { PAY_TO, USDC_BASE, verifyPayment, settlePayment, logPaidCall, priceNow, pricedText, promoInfo, usdOf } from './_x402.js';
import { counted } from './_count.js';

const REGULAR = '10000';
const AMOUNT_NOW = () => priceNow(REGULAR);
const RESOURCE = 'https://leandrocaladoferreira.com/api/attention-forecast';
const DATA = 'https://raw.githubusercontent.com/leandrocaladoapi-glitch/leandrocalado/trend-data/radar.json';
const DESCRIPTION = 'Daily 28-day public-attention forecast for one topic: AI tools, data/AI engineering tools, crypto coins, stocks, apps, games and gadgets. Returns the last 28 days of Wikipedia pageviews, a TimesFM 2.5 forecast with a 10-90% band, expected change, a rising, steady or cooling signal and the public backtest error. Attention, not price: not financial advice. US$0.01 per call in USDC on Base. Free topic list: ?list=1.';

// A real answer (27/12/2026 file), shortened: the paid one adds history_last28, forecast_low and forecast_high (28 values each).
const EXAMPLE_OUT = {"paid": true, "item": "chatgpt", "name": "ChatGPT", "category": "AI tools", "views_last28": 35782, "views_next28": 32521, "change": -0.0911, "change_low": -0.4018, "change_high": 0.5616, "signal": "steady", "confident": false, "spike_7d": -0.5009, "forecast": [21493, 33387, 34410, 34122, 33772, 27160, 18468, 20947, 34853, 37783, 37859, 37916, 30721, 20805, 22408, 36821, 39996, 40369, 40265, 32325, 22834, 24703, 38700, 42079, 43104, 42288, 35379, 25628], "forecast_from": "2026-12-27", "forecast_to": "2027-01-23", "data_through": "2026-12-26", "backtest": {"window": "2026-11-29 to 2026-12-26", "median_error_model_pct": 10.0, "median_error_naive_pct": 14.8, "direction_hit_rate_pct": 79.8}};

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let cache = { at: 0, data: null };
async function radar() {
  if (cache.data && Date.now() - cache.at < 15 * 60 * 1000) return cache.data;
  const r = await fetch(DATA);
  if (!r.ok) throw new Error('radar unavailable');
  cache = { at: Date.now(), data: await r.json() };
  return cache.data;
}

// Free in the 402: how new the file is, which days it covers and how the model did against "next month = last month".
// A returning agent compares data_through with its last copy and skips the payment when nothing changed.
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const covers = (data) => (/^\d{4}-\d\d-\d\d$/.test(data?.data_through || '') && data.horizon_days
  ? { forecast_from: addDays(data.data_through, 1), forecast_to: addDays(data.data_through, data.horizon_days) } : {});
export function forecastToday(data, hit) {
  if (!data?.data_through) return null;
  const b = data.backtest;
  return {
    data_through: data.data_through, generated_at: data.generated_at, ...covers(data), topics: (data.items || []).length,
    ...(b ? { backtest: { window: b.window, median_error_model_pct: b.median_error_model_pct, median_error_naive_pct: b.median_error_naive_pct } } : {}),
    ...(hit ? { item: { item: slug(hit.name), name: hit.name, category: hit.category } } : {}),
  };
}

const requirement = () => ({ scheme: 'exact', network: 'eip155:8453', asset: USDC_BASE, amount: AMOUNT_NOW(), payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: 'USD Coin', version: '2' } });
function challenge(res, item, error = 'Payment Required', data = cache.data) {
  const today = forecastToday(data, item && (data?.items || []).find((i) => slug(i.name) === item));
  const body = {
    x402Version: 2, error, ...(promoInfo(REGULAR) ? { promo: promoInfo(REGULAR) } : {}),
    resource: { url: item ? `${RESOURCE}?item=${encodeURIComponent(item)}` : RESOURCE, description: pricedText(DESCRIPTION, REGULAR), serviceName: 'Attention Forecast API', tags: ['forecast', 'trends', 'time-series', 'ai-tools', 'crypto'], mimeType: 'application/json' },
    accepts: [requirement()],
    extensions: { bazaar: {
      info: { input: { type: 'http', method: 'GET', queryParams: { item: 'chatgpt' } },
              output: { type: 'json', example: EXAMPLE_OUT } },
      schema: { type: 'object', properties: { input: { type: 'object', properties: { type: { type: 'string' }, method: { type: 'string' }, queryParams: { type: 'object', properties: { item: { type: 'string', description: 'Topic slug from ?list=1' } }, required: ['item'] } }, required: ['type', 'method'] }, output: { type: 'object', properties: { type: { type: 'string' }, example: { type: 'object' } }, required: ['type', 'example'] } }, required: ['input', 'output'] },
    } },
    list: `${RESOURCE}?list=1`,
    ...(item ? {} : { input_required: ['item'] }),
    ...(today ? { today } : {}),
  };
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}
async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed. Use GET ?item=<slug> (free list: ?list=1); nothing was charged.', list: `${RESOURCE}?list=1` });
  }
  const url = new URL(req.url || '/', 'https://leandrocaladoferreira.com');
  let data;
  try { data = await radar(); } catch { return res.status(503).json({ error: 'forecast data temporarily unavailable; nothing was charged' }); }
  const items = data.items || [];
  if (url.searchParams.get('list') === '1') {
    return res.status(200).json({ free: true, data_through: data.data_through, count: items.length, price_per_item_usd: '0.01', items: items.map((i) => ({ item: slug(i.name), name: i.name, category: i.category })) });
  }
  const want = slug(url.searchParams.get('item') || '');
  const hit = items.find((i) => slug(i.name) === want);
  if (want && !hit) {
    // Unknown item is refused before the paywall: free 404, never a 402, even with a payment header.
    return res.status(404).json({ error: 'unknown item; nothing was charged', charged: false, item: want, list: `${RESOURCE}?list=1` });
  }
  if (!want) {
    // No item at all: answer the 402 terms so agents can discover the price, plus the free list link. Nothing is charged.
    return challenge(res, undefined, 'Payment Required — add ?item=<slug> from the free list');
  }
  const header = req.headers['payment-signature'] || req.headers['x-payment'];
  if (!header) return challenge(res, want);
  let payload;
  try { payload = JSON.parse(Buffer.from(String(header), 'base64').toString('utf8')); } catch { return challenge(res, want, 'Invalid payment header encoding'); }
  const reqs = requirement();
  const a = payload.accepted || {};
  if (payload.x402Version !== 2 || a.scheme !== 'exact' || a.network !== reqs.network || String(a.asset).toLowerCase() !== USDC_BASE.toLowerCase() || String(a.amount) !== AMOUNT_NOW() || String(a.payTo).toLowerCase() !== PAY_TO.toLowerCase()) return challenge(res, want, 'Payment terms do not match current requirements');
  const verify = await verifyPayment(payload, reqs);
  if (!verify.isValid) return challenge(res, want, verify.invalidReason || verify.errorReason || 'Payment verification failed');
  const settlement = await settlePayment(payload, reqs, 2, verify.base);
    if (settlement.success) logPaidCall({ endpoint: '/api/attention-forecast', req, payload, settlement, amount: AMOUNT_NOW() });
  if (!settlement.success) return challenge(res, want, settlement.errorReason || settlement.invalidReason || 'Payment settlement failed');
  res.setHeader('PAYMENT-RESPONSE', Buffer.from(JSON.stringify(settlement)).toString('base64'));
  const { history, ...rest } = hit;
  res.status(200).json({
    paid: true, item: want, ...rest, history_last28: (history || []).slice(-28),
    generated_at: data.generated_at, data_through: data.data_through, horizon_days: data.horizon_days, ...covers(data), model: data.model,
    metric: data.metric, backtest: data.backtest, disclaimer: 'Public attention (Wikipedia pageviews), not price or sales. Not financial advice.',
    source: 'Trend Radar by Leandro Calado, https://leandrocaladoferreira.com/trend-radar',
    settlement: { transaction: settlement.transaction, network: settlement.network, payer: settlement.payer, amount: AMOUNT_NOW(), asset: USDC_BASE, payTo: PAY_TO },
  });
}

export default counted('attention-forecast', handler);
