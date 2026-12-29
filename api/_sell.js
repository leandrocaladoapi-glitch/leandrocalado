// One paid GET endpoint, start to finish. Not a route (Vercel skips api/_*.js).
// No input: 402 with the price. Bad input: 400. Paid: verify, do the work, settle only if the work delivered something.
import { PAY_TO, USDC_BASE, verifyPayment, settlePayment, health, logPaidCall, priceNow, pricedText, promoInfo } from './_x402.js';
import { counted } from './_count.js';

const SITE = 'https://leandrocaladoferreira.com';
const T = { type: 'string' };

// parse(value) returns { input } or { error }. run(input) returns { delivered, body }; delivered:false is never charged.
// ready() is optional: extra fields for ?health=1 that prove the paid work can run on this server, without the work itself.
// launchPrice: true only for the per-call services in the US$0.001 launch offer; anything else always charges its own price.
export function paidGet({ service, name, amount: regular, launchPrice = false, description: text, tags, param, paramSchema, example, exampleOut, parse, run, ready, docs = `${SITE}/agents#${service}` }) {
  const price = () => (launchPrice ? priceNow(regular) : regular);
  const path = `/api/${service}`, resource = SITE + path;
  const requirement = (amount = price()) => ({ scheme: 'exact', network: 'eip155:8453', asset: USDC_BASE, amount, payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: 'USD Coin', version: '2' } });
  const usage = `GET ${path}?${param}=${example}`;
  const challenge = (res, error = 'Payment Required', inputRequired) => {
    const description = launchPrice ? pricedText(text, regular) : text, promo = launchPrice ? promoInfo(regular) : null;
    const body = {
      x402Version: 2, error,
      resource: { url: resource, description, serviceName: name, tags, mimeType: 'application/json' },
      accepts: [requirement()],
      extensions: { bazaar: {
        info: { input: { type: 'http', method: 'GET', queryParams: { [param]: example } }, output: { type: 'json', example: exampleOut } },
        schema: { type: 'object', properties: {
          input: { type: 'object', properties: { type: T, method: T, queryParams: { type: 'object', properties: { [param]: paramSchema }, required: [param] } }, required: ['type', 'method', 'queryParams'] },
          output: { type: 'object', properties: { type: T, example: { type: 'object' } }, required: ['type', 'example'] },
        }, required: ['input', 'output'] },
      } },
      docs, ...(promo ? { promo } : {}), ...(inputRequired ? { input_required: inputRequired } : {}),
    };
    res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
    res.status(402).json(body);
  };
  const free = (res, status, error, extra = {}) => res.status(status).json({ error: `${error}; nothing was charged`, charged: false, usage, docs, ...extra });

  async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const q = new URL(req.url || '/', SITE).searchParams;
    if (q.get('health') === '1') return health(res, service, ready ? await ready() : {});
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return free(res, 405, 'Method not allowed, use GET'); }
    const header = req.headers['payment-signature'] || req.headers['x-payment'];
    const value = String(q.get(param) || '').trim();
    if (!value && !header && !req.x402Channel) return challenge(res, 'Payment Required', parse('').error && `${param}: ${paramSchema.description}`);
    const parsed = parse(value);
    if (parsed.error) return free(res, 400, parsed.error);
    if (!header) return challenge(res);
    let payload;
    try { payload = JSON.parse(Buffer.from(String(header), 'base64').toString('utf8')); } catch { return challenge(res, 'Invalid payment header encoding'); }
    const amount = price(), reqs = requirement(amount), a = payload?.accepted || {};
    if (payload?.x402Version !== 2 || a.scheme !== 'exact' || a.network !== reqs.network || String(a.asset).toLowerCase() !== USDC_BASE.toLowerCase() || String(a.amount) !== amount || String(a.payTo).toLowerCase() !== PAY_TO.toLowerCase()) return challenge(res, 'Payment terms do not match current requirements');
    const verify = await verifyPayment(payload, reqs);
    if (!verify.isValid) return challenge(res, verify.invalidReason || verify.errorReason || 'Payment verification failed');
    let out;
    try { out = await run(parsed.input); } catch { return free(res, 502, 'The work failed'); }
    if (!out.delivered) return free(res, 502, 'Nothing could be delivered', out.body);
    const settlement = await settlePayment(payload, reqs, 2, verify.base);
    if (!settlement.success) return challenge(res, settlement.errorReason || settlement.invalidReason || 'Payment settlement failed');
    logPaidCall({ endpoint: path, req, payload, settlement, amount });
    const receipt = { success: true, transaction: settlement.transaction || null, network: settlement.network || reqs.network, payer: settlement.payer || null, amount, asset: USDC_BASE, payTo: PAY_TO };
    res.setHeader('PAYMENT-RESPONSE', Buffer.from(JSON.stringify(receipt)).toString('base64'));
    res.status(200).json({ paid: true, ...out.body, settlement: receipt });
  }
  return counted(service, handler);
}
