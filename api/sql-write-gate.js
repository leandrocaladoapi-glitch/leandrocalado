// x402 v2 pay-per-call: SQL write gate for AI agents. POST a statement (or up to 6 in one call), the tables the agent may write and a row cap;
// get allow / needs_count / block with the reason. Static check of the text: no database is touched.
// Price: US$0.005 per call (5000 USDC atomic, 6dp). Facilitators and health come from _x402.js.
// Never charged: wrong method (405), POST without payment (402 terms), invalid body (400), ?health=1.
// Privacy: the statement is checked in memory and returned to the caller only. Nothing from the request body is
// logged or stored. Public payTo only; no private key or seed here.
import { PAY_TO, USDC_BASE, verifyPayment, settlePayment, health, logPaidCall, priceNow, pricedText, promoInfo, usdOf, acceptsFor, matchAccepted } from './_x402.js';
import { counted } from './_count.js';
import { checkSql, checkBatch, MAX_STATEMENTS } from './_sql-gate.js';
import { createHash } from 'node:crypto';

const REGULAR = '5000';
const AMOUNT_NOW = () => priceNow(REGULAR);
const RESOURCE = 'https://leandrocaladoferreira.com/api/sql-write-gate';
const DOCS = 'https://leandrocaladoferreira.com/agents';
// Coinbase refuses to verify or settle when this passes 500 characters, and only sales it settles enter the Bazaar.
const DESCRIPTION = 'Check SQL before your AI agent runs it: 1 statement (sql) or up to 6 in order (statements). POST with writable_tables and max_rows; get allow, block or needs_count (with a SELECT count(*) to run first), a reason_code, tables_read and sql_sha256. Send readable_tables to block other reads. Default deny. 27 labeled cases: 21 right from text alone, 26 with the count. DELETE adds a cascade query. No database access. US$0.005 per call in USDC on Base.';
const EXAMPLE_IN = { sql: 'DELETE FROM orders WHERE status = \'test\'', writable_tables: ['orders', 'staging_orders'], max_rows: 20, tables_with_triggers: [] };
const EXAMPLE_OUT = { paid: true, verdict: 'needs_count', reason_code: 'count_required', reason: 'row count depends on the data', kind: 'delete', table: 'orders', tables_read: [], preflight_sql: "SELECT count(*) FROM orders WHERE status = 'test'", cascade_sql: 'Postgres catalog query: one row per foreign key that changes another table', view_sql: 'Postgres catalog query: the tables behind any view named in the statement', sql_sha256: 'hex sha256 of the sql string as sent (UTF-8)' };

const INPUT_REQUIRED = ['sql', 'writable_tables', 'max_rows'];
const PROBE_ERROR = 'Payment Required. Send POST with a JSON body (input_required); a bad body is refused and never charged';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const BATCH_LIMITS = 'Statements were checked in the order sent. Where count_after is present, run preflight_sql after those statements and right before its own, in one transaction: a count taken before the batch can be wrong. max_rows applies to each statement, not to the batch. If you skip or reorder a statement, check again. ';

const LIMITS = { sql: 20000, tables: 200, name: 256 };
const isNameList = (v) => Array.isArray(v) && v.length <= LIMITS.tables && v.every((s) => typeof s === 'string' && s.trim() && s.length <= LIMITS.name);

// Returns { input } or { error }. Runs before any payment is verified, so a bad body is never charged.
export function parseInput(body) {
  let b = body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { return { error: 'body is not valid JSON' }; } }
  if (Buffer.isBuffer?.(b)) { try { b = JSON.parse(b.toString('utf8')); } catch { return { error: 'body is not valid JSON' }; } }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'body must be a JSON object: {sql or statements, writable_tables, max_rows, tables_with_triggers?, tables_with_cascades?, readable_tables?, views?}' };
  const { sql, statements, writable_tables, max_rows, tables_with_triggers = [], tables_with_cascades = [], readable_tables, views = [] } = b;
  const batch = statements !== undefined;
  if (batch && sql !== undefined) return { error: 'send sql or statements, not both' };
  if (batch && (!Array.isArray(statements) || !statements.length || statements.length > MAX_STATEMENTS)) return { error: `statements must be an array of 1 to ${MAX_STATEMENTS} SQL statements` };
  for (const [i, s] of (batch ? statements : [sql]).entries()) {
    const field = batch ? `statements[${i}]` : 'sql';
    if (typeof s !== 'string' || !s.trim()) return { error: `${field} must be a non-empty string` };
    if (s.length > LIMITS.sql) return { error: `${field} is longer than ${LIMITS.sql} characters` };
  }
  if (!isNameList(writable_tables)) return { error: `writable_tables must be an array of 0 to ${LIMITS.tables} table names` };
  if (!Number.isInteger(max_rows) || max_rows < 0 || max_rows > 1e9) return { error: 'max_rows must be an integer from 0 to 1000000000' };
  if (!isNameList(tables_with_triggers)) return { error: 'tables_with_triggers must be an array of table names' };
  if (!isNameList(tables_with_cascades)) return { error: 'tables_with_cascades must be an array of table names' };
  if (readable_tables !== undefined && !isNameList(readable_tables)) return { error: `readable_tables must be an array of 0 to ${LIMITS.tables} table names` };
  if (!isNameList(views)) return { error: 'views must be an array of view names' };
  return { input: { ...(batch ? { statements } : { sql }), writable_tables, max_rows, tables_with_triggers, tables_with_cascades, views, ...(readable_tables ? { readable_tables } : {}) } };
}

const requirement = () => ({ scheme: 'exact', network: 'eip155:8453', asset: USDC_BASE, amount: AMOUNT_NOW(), payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: 'USD Coin', version: '2' } });
async function challenge(res, error = 'Payment Required', inputRequired) {
  const body = {
    x402Version: 2, error, ...(promoInfo(REGULAR) ? { promo: promoInfo(REGULAR) } : {}),
    resource: { url: RESOURCE, description: pricedText(DESCRIPTION, REGULAR), serviceName: 'SQL Write Gate', tags: ['sql', 'guardrails', 'ai-agents', 'data-engineering', 'text-to-sql'], mimeType: 'application/json' },
    accepts: await acceptsFor(AMOUNT_NOW()),
    extensions: { bazaar: {
      info: { input: { type: 'http', method: 'POST', bodyType: 'json', body: EXAMPLE_IN }, output: { type: 'json', example: EXAMPLE_OUT } },
      schema: { type: 'object', properties: {
        input: { type: 'object', properties: { type: { type: 'string' }, method: { type: 'string' }, bodyType: { type: 'string' }, body: { type: 'object', properties: {
          sql: { type: 'string', description: 'One SQL statement, max 20,000 characters. Send sql or statements' },
          statements: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: MAX_STATEMENTS, description: 'Up to 6 SQL statements in the order they will run, instead of sql. One answer per statement, one price' },
          writable_tables: { type: 'array', items: { type: 'string' }, description: 'Tables the agent may write' },
          max_rows: { type: 'integer', description: 'Most rows one statement may change' },
          tables_with_triggers: { type: 'array', items: { type: 'string' }, description: 'Optional: writable tables that have triggers (blocked, since a trigger can change other tables)' },
          tables_with_cascades: { type: 'array', items: { type: 'string' }, description: 'Optional: tables whose foreign keys delete or change rows elsewhere (ON DELETE CASCADE, SET NULL, SET DEFAULT); a DELETE from them is blocked. cascade_sql finds them on Postgres' },
          readable_tables: { type: 'array', items: { type: 'string' }, description: 'Optional: tables the agent may read. When sent, any statement that reads another table (FROM, JOIN, subquery, inside a write too) is blocked, and so is a FROM clause the gate cannot parse. List a writable table here too if it is read' },
          views: { type: 'array', items: { type: 'string' }, description: 'Optional: names that are views. A write into one is blocked, since it changes the table behind it. view_sql finds them on Postgres' },
        }, required: ['writable_tables', 'max_rows'] } }, required: ['type', 'method', 'bodyType', 'body'] },
        output: { type: 'object', properties: { type: { type: 'string' }, example: { type: 'object' } }, required: ['type', 'example'] },
      }, required: ['input', 'output'] },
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
  if (url.searchParams.get('health') === '1') return health(res, 'sql-write-gate');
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
  if (parsed.error) return res.status(400).json({ error: `${parsed.error}; nothing was charged`, example: EXAMPLE_IN, docs: DOCS });
  if (!header) return challenge(res);
  let payload;
  try { payload = JSON.parse(Buffer.from(String(header), 'base64').toString('utf8')); } catch { return challenge(res, 'Invalid payment header encoding'); }
  const reqs = payload?.x402Version === 2 ? matchAccepted(payload.accepted, await acceptsFor(AMOUNT_NOW())) : null;
  const a = payload.accepted || {};
  if (!reqs) return challenge(res, 'Payment terms do not match current requirements');
  // Compute first: the check is pure and cannot fail after payment.
  let result;
  try { result = parsed.input.statements ? checkBatch(parsed.input) : checkSql(parsed.input); } catch { return res.status(500).json({ error: 'gate error; nothing was charged' }); }
  const verify = await verifyPayment(payload, reqs);
  if (!verify.isValid) return challenge(res, verify.invalidReason || verify.errorReason || 'Payment verification failed');
  const settlement = await settlePayment(payload, reqs, 2, verify.base);
  if (settlement.success) logPaidCall({ endpoint: '/api/sql-write-gate', req, payload, settlement, amount: AMOUNT_NOW() });
  if (!settlement.success) return challenge(res, settlement.errorReason || settlement.invalidReason || 'Payment settlement failed');
  res.setHeader('PAYMENT-RESPONSE', Buffer.from(JSON.stringify(settlement)).toString('base64'));
  res.status(200).json({
    paid: true, ...result,
    // Hash of the exact statement checked (UTF-8): the caller compares it with what it runs. Only the hash is returned; nothing is stored.
    ...(parsed.input.statements ? { statements: result.statements.map((s) => ({ ...s, sql_sha256: sha256(parsed.input.statements[s.index]) })) } : { sql_sha256: sha256(parsed.input.sql) }),
    limits: (parsed.input.statements ? BATCH_LIMITS : '') + 'Static check of the SQL text only. needs_count: run preflight_sql on your database and refuse the write if the count is above max_rows. On a DELETE, preflight_sql counts only the target table: run cascade_sql (Postgres) and stop if it returns any row you did not mean to change. Triggers are invisible unless listed in tables_with_triggers. tables_read has the names in the text: it does not see what a function reads, and for views run view_sql (Postgres), which lists the tables behind any view the statement names. Names are compared without case, and null means the FROM clause was not parsed. Functions in unverified_functions can write: on Postgres, run function_sql before the statement and before preflight_sql, and stop on any row with stop_because. It reads what the catalog declares, not the function body. Run the agent on a low-privilege role.',
    benchmark: 'https://huggingface.co/datasets/lcaladoferreira/harness2-data-agent-write-verifier',
    source: 'SQL Write Gate by Leandro Calado, https://leandrocaladoferreira.com/agents',
    settlement: { transaction: settlement.transaction, network: settlement.network, payer: settlement.payer, amount: AMOUNT_NOW(), asset: reqs.asset, payTo: reqs.payTo },
  });
}

export default counted('sql-write-gate', handler);
