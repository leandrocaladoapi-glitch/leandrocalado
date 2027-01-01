// Anonymous call counter for the paid x402 endpoints. Not a route (Vercel skips api/_*.js).
// One public counter per service, outcome and day (Brasilia), e.g. x402-agent-feed-due-2026-12-25, on the same
// account-less counter the site already uses for page views. The counter gets that label and nothing else: no request
// body, query, IP, wallet or user agent. It runs after the answer (waitUntil), in production only, and never throws.
// The counter is open to anyone, so "paid" is a hint; the blockchain is the record of money received.
import { waitUntil } from '@vercel/functions';

const BASE = 'https://abacus.jasoncameron.dev/hit/leandrocaladoferreira-com/';
const TEAM = /caixa-bot|time-marketing|leandrocaladoferreira/i;
const BOT = /bot\b|crawl|spider|monitor|uptime|health|probe|scanner/i;

// due: price shown, no payment sent (bot: same, caller names itself as a crawler or monitor) | paid
// probe: price shown to a call with no usable input (bare GET, empty body, search without q), named crawler or not
// garbled: payment header that is not base64 JSON (a probe, or a broken client)
// terms / funds / down / other: readable payment refused (down: no facilitator gave a reason, so it may be our fault)
// badpaid: 400 with a payment attached (a buyer sent wrong input; refused, never charged) | bad: other 400, 404 or 405 | err: 5xx | team: our own checks, any outcome | null: free answers, not counted
export function outcome({ status, body, paymentSent, userAgent = '' }) {
  let o = null;
  const why = String(body?.error || '');
  if (status === 402 && !paymentSent) o = body?.input_required ? 'probe' : BOT.test(userAgent) ? 'bot' : 'due';
  else if (status === 402) {
    if (/^Invalid payment header/.test(why)) o = 'garbled';
    else if (/^Payment terms do not match/.test(why)) o = 'terms';
    else if (/insufficient/i.test(why)) o = 'funds';
    else if (/^(Payment (verification|settlement) failed$|no facilitator|\w*Error\b)/.test(why)) o = 'down';
    else o = 'other';
  } else if (status === 200 && body?.paid === true) o = 'paid';
  else if (status === 400 || status === 404 || status === 405) o = status === 400 && paymentSent ? 'badpaid' : 'bad';
  else if (status >= 500) o = 'err';
  return o && TEAM.test(userAgent) ? 'team' : o;
}

const day = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
export function count(service, o) {
  if (!o || process.env.VERCEL_ENV !== 'production') return;
  try {
    waitUntil(fetch(`${BASE}x402-${service}-${o}-${day()}`, { signal: AbortSignal.timeout(4000) }).catch(() => {}));
  } catch { /* counting never breaks a sale */ }
}

// Browser agents and wallets ask permission (OPTIONS) before sending PAYMENT-SIGNATURE. The CORS headers come from
// vercel.json; without a 2xx here the browser never sends the paid call. Nothing is charged or counted.
export const preflight = (res) => res.status(204).end();

// Wraps a handler and counts the answer it gives. req.x402Channel (set by the MCP server) counts it there too;
// req.x402Item (set by api/data.js) does the same for the addresses per currency pair and per city.
export const counted = (service, handler) => async (req, res) => {
  if (req.method === 'OPTIONS') return preflight(res);
  let status = 200, body;
  const { status: setStatus, json } = res;
  res.status = (c) => { status = c; return setStatus.call(res, c); };
  res.json = (j) => { body = j; return json.call(res, j); };
  const tally = () => {
    const h = req.headers || {};
    const o = outcome({ status, body, paymentSent: Boolean(h['payment-signature'] || h['x-payment']), userAgent: String(h['user-agent'] || '') });
    count(service, o);
    if (req.x402Channel) count(req.x402Channel, o);
    if (req.x402Item) count(`${service}-item`, o); // one address per pair or city (api/_items.js): the family, never which one
  };
  try { await handler(req, res); } catch (e) { status = 500; tally(); throw e; }
  tally();
};
