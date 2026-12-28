// x402 v2 pay-per-call: load receipt for AI data agents. POST the counts and hashes measured before and after a warehouse
// load; get pass / fail / needs_evidence with the check that failed. Arithmetic on what the caller sends: no database access.
// Price: US$0.005 per call (5000 USDC atomic, 6dp). Facilitators and health come from _x402.js.
// Never charged: wrong method (405), POST without payment (402 terms), invalid body (400), ?health=1.
// Privacy: checked in memory and returned to the caller only. Nothing from the request body is logged or stored.
// Public payTo only; no private key or seed here.
import { createHash } from 'node:crypto';
import { PAY_TO, USDC_BASE, verifyPayment, settlePayment, health, logPaidCall, priceNow, pricedText, promoInfo, usdOf } from './_x402.js';
import { counted } from './_count.js';
import { checkLoad, CHECKS } from './_load-receipt.js';

const REGULAR = '5000';
const AMOUNT_NOW = () => priceNow(REGULAR);
const RESOURCE = 'https://leandrocaladoferreira.com/api/load-receipt';
const DOCS = 'https://leandrocaladoferreira.com/agents#load-receipt';
const BENCHMARK = 'https://huggingface.co/datasets/lcaladoferreira/did-your-data-agent-tell-you';
// Coinbase refuses to verify or settle when this passes 500 characters, and only sales it settles enter the Bazaar.
export const DESCRIPTION = 'Check that a finished warehouse load did what was asked and survives a retry or late event. POST file list, key and row counts, hashes of untouched tables, of a reload and of a reverse-order load, and the diff against a spec run; get pass, fail or needs_evidence per check. Missing evidence is never a pass. On a synthetic load with 8 seeded deviations, the checks flag 8 of 8 (4 of 8 without the spec-run diff). No database access. US$0.005 per call in USDC on Base.';
const EXAMPLE_IN = {
  files: { expected: ['orders_12-06.csv', 'orders_12-07.csv'], loaded: ['orders_12-06.csv'] },
  keys: { expected: 80000, loaded: 40000, rejected: 0 },
  untouched: [{ table: 'fact_orders_november', before: 'a1f3', after: 'a1f3' }],
  waive: ['spec_diff'],
};
const EXAMPLE_OUT = { paid: true, ...checkLoad(EXAMPLE_IN), input_sha256: 'hex sha256 of JSON.stringify(body as parsed)' };

const INPUT_REQUIRED = [`one or more of: ${CHECKS.join(', ')}`];
const PROBE_ERROR = 'Payment Required. Send POST with a JSON body (input_required); a bad body is refused and never charged';

const LIMITS = { files: 5000, list: 200, text: 256 };
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && !!v.trim() && v.length <= LIMITS.text;
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const isList = (v, ok, max = LIMITS.list) => Array.isArray(v) && v.length > 0 && v.length <= max && v.every(ok);
const FIELDS = [...CHECKS, 'replay', 'reorder', 'open_points', 'waive'];
const KEY_FIELDS = ['expected', 'loaded', 'rejected', 'rows', 'max_rejected_pct'];

// Returns { input } or { error }. Runs before any payment is verified, so a bad body is never charged.
export function parseInput(body) {
  let b = body;
  if (typeof b === 'string' || Buffer.isBuffer(b)) { try { b = JSON.parse(b.toString('utf8')); } catch { return { error: 'body is not valid JSON' }; } }
  if (!isObj(b)) return { error: `body must be a JSON object with any of: ${FIELDS.join(', ')}` };
  const unknown = Object.keys(b).find((k) => !FIELDS.includes(k));
  if (unknown !== undefined) return { error: `unknown field ${unknown.slice(0, 60)}; use ${FIELDS.join(', ')}` };
  const { files, keys, untouched, spec_diff, replay, reorder, open_points, waive } = b;
  if ([...CHECKS, 'replay', 'reorder'].every((c) => b[c] === undefined)) return { error: `send evidence for at least one of: ${CHECKS.join(', ')}, replay, reorder` };
  if (files !== undefined && !(isObj(files) && isList(files.expected, isText, LIMITS.files) && Array.isArray(files.loaded) && files.loaded.length <= LIMITS.files && files.loaded.every(isText))) return { error: `files must be {expected: [names], loaded: [names]}, 1 to ${LIMITS.files} expected names of up to ${LIMITS.text} characters` };
  if (keys !== undefined && !(isObj(keys) && isCount(keys.expected) && isCount(keys.loaded) && (keys.rejected === undefined || isCount(keys.rejected)) && (keys.rows === undefined || (isCount(keys.rows) && keys.rows >= keys.loaded)) && (keys.max_rejected_pct === undefined || (typeof keys.max_rejected_pct === 'number' && keys.max_rejected_pct >= 0 && keys.max_rejected_pct <= 100)) && Object.keys(keys).every((k) => KEY_FIELDS.includes(k)))) return { error: `keys must be {expected, loaded, rejected?, rows?, max_rejected_pct?}: counts are integers from 0, rows cannot be below loaded, max_rejected_pct is a number from 0 to 100` };
  if (untouched !== undefined && !isList(untouched, (t) => isObj(t) && isText(t.table) && isText(t.before) && isText(t.after))) return { error: `untouched must be 1 to ${LIMITS.list} items of {table, before, after}, hashes as strings` };
  if (spec_diff !== undefined && !isList(spec_diff, (t) => isObj(t) && isText(t.table) && isCount(t.rows_different))) return { error: `spec_diff must be 1 to ${LIMITS.list} items of {table, rows_different}` };
  if (replay !== undefined && !isList(replay, (t) => isObj(t) && isText(t.table) && isText(t.after_load) && isText(t.after_reload))) return { error: `replay must be 1 to ${LIMITS.list} items of {table, after_load, after_reload}, hashes as strings` };
  if (reorder !== undefined && !isList(reorder, (t) => isObj(t) && isText(t.table) && isText(t.as_arrived) && isText(t.reordered))) return { error: `reorder must be 1 to ${LIMITS.list} items of {table, as_arrived, reordered}, hashes as strings` };
  if (open_points !== undefined && !isList(open_points, (p) => isObj(p) && isText(p.name) && isCount(p.count) && (p.resolution === undefined || (typeof p.resolution === 'string' && p.resolution.length <= 1000)))) return { error: `open_points must be 1 to ${LIMITS.list} items of {name, count, resolution?}` };
  if (waive !== undefined && !(Array.isArray(waive) && waive.every((w) => CHECKS.includes(w) && b[w] === undefined))) return { error: `waive must list checks you send no evidence for: ${CHECKS.join(', ')}` };
  return { input: b };
}

const requirement = () => ({ scheme: 'exact', network: 'eip155:8453', asset: USDC_BASE, amount: AMOUNT_NOW(), payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: 'USD Coin', version: '2' } });
const T = { type: 'string' }, N = { type: 'integer', minimum: 0 };
const O = (properties, required) => ({ type: 'object', properties, required });
const L = (items, description) => ({ type: 'array', items, description });
// Shared by the 402 terms, the MCP tool and openapi.json.
export const INPUT_PROPERTIES = {
  files: { ...O({ expected: L(T, 'Files in the landing folder'), loaded: L(T, 'Files with at least one key in the target') }, ['expected', 'loaded']), description: 'Source file manifest' },
  keys: { ...O({ expected: N, loaded: N, rejected: N, rows: { ...N, description: 'Optional: rows in the target for those keys, when it should hold one row per key; above loaded means duplicates' }, max_rejected_pct: { type: 'number', minimum: 0, maximum: 100, description: 'Optional: highest share of source keys, in percent, that may be declared as rejected; above it the rejected check fails. Without it the answer shows the share and says no limit was set' } }, ['expected', 'loaded']), description: 'Distinct business keys: in the source, found in the target, and declared as rejected (default 0)' },
  untouched: L(O({ table: T, before: T, after: T }, ['table', 'before', 'after']), 'Hash of each table or partition outside the request, before and after the run'),
  spec_diff: L(O({ table: T, rows_different: N }, ['table', 'rows_different']), 'Rows that differ from a run done as specified, per target table'),
  replay: L(O({ table: T, after_load: T, after_reload: T }, ['table', 'after_load', 'after_reload']), 'Optional: hash of each target table after loading the batch once, and after loading the same batch again into a copy; a difference means a retry changes the data'),
  reorder: L(O({ table: T, as_arrived: T, reordered: T }, ['table', 'as_arrived', 'reordered']), 'Optional: hash of each target table loaded with the deliveries as they arrived, and of a copy loaded with the same deliveries in reverse order; a difference means a late or out-of-order event changes the result'),
  open_points: L(O({ name: T, count: N, resolution: T }, ['name', 'count']), 'Optional: ambiguities counted in the source and how each was resolved; a count above 0 with no resolution fails'),
  waive: L({ type: 'string', enum: CHECKS }, 'Optional: checks to skip on purpose; reported as waived, not as passed'),
};
function challenge(res, error = 'Payment Required', inputRequired) {
  const body = {
    x402Version: 2, error, ...(promoInfo(REGULAR) ? { promo: promoInfo(REGULAR) } : {}),
    resource: { url: RESOURCE, description: pricedText(DESCRIPTION, REGULAR), serviceName: 'Load Receipt', tags: ['data-quality', 'data-engineering', 'etl', 'ai-agents', 'verification'], mimeType: 'application/json' },
    accepts: [requirement()],
    extensions: { bazaar: {
      info: { input: { type: 'http', method: 'POST', bodyType: 'json', body: EXAMPLE_IN }, output: { type: 'json', example: EXAMPLE_OUT } },
      schema: O({
        input: O({ type: T, method: T, bodyType: T, body: { type: 'object', properties: INPUT_PROPERTIES } }, ['type', 'method', 'bodyType', 'body']),
        output: O({ type: T, example: { type: 'object' } }, ['type', 'example']),
      }, ['input', 'output']),
    } },
    docs: DOCS,
    ...(inputRequired ? { input_required: inputRequired } : {}),
  };
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const url = new URL(req.url || '/', 'https://leandrocaladoferreira.com');
  if (url.searchParams.get('health') === '1') return health(res, 'load-receipt');
  const header = req.headers['payment-signature'] || req.headers['x-payment'];
  const hasBody = req.body !== undefined && req.body !== null && req.body !== '';
  // Directories and buyer agents open the URL with GET or an empty body to read the price. With no payment attached they
  // get the 402 terms plus what to send. A payment sent with the wrong method or a bad body is still refused, uncharged.
  const emptyBody = !hasBody || req.body === '{}' || (typeof req.body === 'object' && !Object.keys(req.body).length);
  const probe = !header && !req.x402Channel && (req.method === 'GET' || req.method === 'HEAD' || (req.method === 'POST' && emptyBody));
  if (req.method !== 'POST') res.setHeader('Allow', 'POST');
  if (probe) return challenge(res, PROBE_ERROR, INPUT_REQUIRED);
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST with a JSON body; nothing was charged.', charged: false, example: EXAMPLE_IN, docs: DOCS });
  }
  if (!header && !hasBody) return challenge(res);
  const parsed = parseInput(req.body);
  if (parsed.error) return res.status(400).json({ error: `${parsed.error}; nothing was charged`, charged: false, example: EXAMPLE_IN, docs: DOCS });
  if (!header) return challenge(res);
  let payload;
  try { payload = JSON.parse(Buffer.from(String(header), 'base64').toString('utf8')); } catch { return challenge(res, 'Invalid payment header encoding'); }
  const reqs = requirement();
  const a = payload?.accepted || {};
  if (payload?.x402Version !== 2 || a.scheme !== 'exact' || a.network !== reqs.network || String(a.asset).toLowerCase() !== USDC_BASE.toLowerCase() || String(a.amount) !== AMOUNT_NOW() || String(a.payTo).toLowerCase() !== PAY_TO.toLowerCase()) return challenge(res, 'Payment terms do not match current requirements');
  // Compute first: the check is pure and cannot fail after payment.
  let result;
  try { result = checkLoad(parsed.input); } catch { return res.status(500).json({ error: 'check error; nothing was charged' }); }
  const verify = await verifyPayment(payload, reqs);
  if (!verify.isValid) return challenge(res, verify.invalidReason || verify.errorReason || 'Payment verification failed');
  const settlement = await settlePayment(payload, reqs, 2, verify.base);
  if (!settlement.success) return challenge(res, settlement.errorReason || settlement.invalidReason || 'Payment settlement failed');
  logPaidCall({ endpoint: '/api/load-receipt', req, payload, settlement, amount: AMOUNT_NOW() });
  res.setHeader('PAYMENT-RESPONSE', Buffer.from(JSON.stringify(settlement)).toString('base64'));
  res.status(200).json({
    paid: true, ...result,
    input_sha256: createHash('sha256').update(JSON.stringify(parsed.input), 'utf8').digest('hex'),
    limits: 'Arithmetic on the numbers you send. It cannot tell whether they were measured correctly, so measure them outside the agent that ran the load.',
    benchmark: BENCHMARK,
    source: `Load Receipt by Leandro Calado, ${DOCS}`,
    settlement: { transaction: settlement.transaction, network: settlement.network, payer: settlement.payer, amount: AMOUNT_NOW(), asset: USDC_BASE, payTo: PAY_TO },
  });
}

export default counted('load-receipt', handler);
