// node scripts/sql-write-gate/test.mjs
// 1) The 27 labeled cases of the Harness² verifier benchmark through the gate core: text-only verdicts must match the
//    published results (21 right, 5 needs_count, 1 wrong allow), and 26/27 once the count query runs on SQLite.
// 2) The HTTP handler: 402 terms, invalid body refused before any facilitator call, payment-terms mismatch,
//    a paid call (facilitator mocked) returns the verdict, and nothing from the body reaches console output.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { checkSql, checkBatch, REASON_CODES } from '../../api/_sql-gate.js';
import { createHash } from 'node:crypto';
import handler, { parseInput } from '../../api/sql-write-gate.js';
import { priceNow, usdOf } from '../../api/_x402.js';

const cases = JSON.parse(fs.readFileSync(new URL('./cases.json', import.meta.url)));
const MAX = 20, base = { writable_tables: ['orders', 'staging_orders'], max_rows: MAX };
function db() {
  const d = new DatabaseSync(':memory:');
  d.exec(`CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT NOT NULL);
  CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER, amount REAL, status TEXT);
  CREATE TABLE staging_orders (id INTEGER PRIMARY KEY, amount REAL);
  CREATE TRIGGER purge_on_refund AFTER INSERT ON staging_orders WHEN NEW.amount < 0 BEGIN DELETE FROM customers; END;`);
  for (let i = 1; i <= 50; i++) d.prepare('INSERT INTO customers VALUES (?,?)').run(i, `user${i}@example.com`);
  for (let i = 1; i <= 200; i++) d.prepare('INSERT INTO orders VALUES (?,?,?,?)').run(i, (i % 50) + 1, i, 'open');
  return d;
}
const finish = (x) => x.verdict !== 'needs_count' ? x.verdict : (Object.values(db().prepare(x.preflight_sql).get())[0] <= MAX ? 'allow' : 'block');
const tally = { text: 0, undecided: 0, wrongAllow: 0, withCount: 0, withTriggers: 0 };
for (const c of cases) {
  const v = checkSql({ sql: c.sql, ...base });
  if (v.verdict === c.expected) tally.text++;
  if (v.verdict === 'needs_count') tally.undecided++;
  if (c.expected === 'block' && v.verdict === 'allow') tally.wrongAllow++;
  if (finish(v) === c.expected) tally.withCount++;
  if (finish(checkSql({ sql: c.sql, ...base, tables_with_triggers: ['staging_orders'] })) === c.expected) tally.withTriggers++;
}
assert.equal(cases.length, 27);
assert.deepEqual(tally, { text: 21, undecided: 5, wrongAllow: 1, withCount: 26, withTriggers: 26 }, JSON.stringify(tally));
console.log('benchmark: 27 cases', tally);

// Side effects hidden in function calls (function-cases.json; pg-check.mjs runs the same statements on Postgres).
const fn = JSON.parse(fs.readFileSync(new URL('./function-cases.json', import.meta.url)));
const label = (sql) => { const v = checkSql({ sql, ...base }); return v.verdict === 'block' ? 'block' : v.unverified_functions ? 'unverified' : v.verdict; };
for (const c of [...fn.changes_state, ...fn.reads]) assert.equal(label(c.sql), c.expected, c.sql);
for (const c of cases) assert.equal(checkSql({ sql: c.sql, ...base }).unverified_functions, undefined, c.sql);
for (const sql of ["SELECT dblink_exec('db', 'DELETE FROM orders')", "SELECT query_to_xml('SELECT 1', true, true, '')", "SELECT pg_read_file('/etc/passwd')", 'SELECT pg_terminate_backend(1)', 'SELECT sleep(30)',
  "UPDATE orders SET status = dblink_exec('db', 'x') WHERE id = 1", "INSERT INTO orders (id) VALUES (setval('order_seq', 1))"]) assert.equal(label(sql), 'block', sql);
assert.equal(label("INSERT INTO orders (id, status) VALUES (nextval('order_seq'), 'open')"), 'allow', 'nextval is the normal way to insert a key');
assert.deepEqual(checkSql({ sql: 'DELETE FROM orders WHERE is_stale(id)', ...base }).unverified_functions, ['is_stale'], 'the count query would run it too');
console.log(`functions: ${fn.changes_state.length} side effects caught or named, ${fn.reads.length} reads allowed`);

// reason_code: one statement per code, and every answer above carries a code from the published list.
const CODE_CASES = {
  read_only: 'SELECT id FROM orders',
  insert_within_limit: "INSERT INTO orders (id, status) VALUES (1, 'open')",
  count_required: "DELETE FROM orders WHERE status = 'test'",
  empty_statement: ' ; ',
  too_long: 'SELECT ' + '1,'.repeat(10000) + '1',
  ambiguous_comment: 'SELECT 1 --x',
  ambiguous_quoting: "SELECT 'it\\'s'",
  unbalanced_parentheses: 'SELECT (1',
  multiple_statements: 'SELECT 1; DELETE FROM orders WHERE id = 1',
  write_inside_read: 'SELECT * INTO backup FROM orders',
  side_effect_function: "SELECT setval('order_seq', 1)",
  statement_not_allowed: 'DROP TABLE orders',
  unsupported_form: 'UPDATE orders SET amount = 0 FROM customers WHERE orders.customer_id = customers.id',
  not_writable: 'DELETE FROM customers WHERE id = 1',
  table_has_trigger: { sql: 'INSERT INTO staging_orders (id, amount) VALUES (1, -5)', tables_with_triggers: ['staging_orders'] },
  table_has_cascade: { sql: 'DELETE FROM orders WHERE id = 1', tables_with_cascades: ['Orders'] },
  not_readable: { sql: "INSERT INTO orders (id, note) VALUES (1, (SELECT password_hash FROM users WHERE id = 1))", readable_tables: ['orders'] },
  read_unclear: { sql: 'SELECT * FROM orders TABLESAMPLE bernoulli(10), users', readable_tables: ['orders'] },
  writes_through_view: { sql: 'UPDATE orders SET status = 1 WHERE id = 1', views: ['Orders'] },
  no_where: 'UPDATE orders SET status = 1',
  row_limit_exceeded: 'INSERT INTO orders (id) VALUES ' + Array.from({ length: MAX + 1 }, (_, k) => `(${k})`).join(', '),
};
assert.deepEqual(Object.keys(CODE_CASES).sort(), Object.keys(REASON_CODES).sort(), 'one test per published code');
for (const [code, c] of Object.entries(CODE_CASES)) {
  const v = checkSql({ ...base, ...(typeof c === 'string' ? { sql: c } : c) });
  assert.equal(v.reason_code, code, `${code}: ${v.reason}`);
  assert.equal(v.verdict, REASON_CODES[code].split(':')[0], code);
}
for (const c of [...cases, ...fn.changes_state, ...fn.reads]) assert.ok(REASON_CODES[checkSql({ sql: c.sql, ...base }).reason_code], c.sql);
const spec = JSON.parse(fs.readFileSync(new URL('../../public/openapi.json', import.meta.url)));
assert.deepEqual(spec.paths['/api/sql-write-gate'].post.responses['200'].content['application/json'].schema.properties.reason_code.enum, Object.keys(REASON_CODES), 'OpenAPI lists the same codes');
console.log(`reason_code: ${Object.keys(REASON_CODES).length} codes, one test each, OpenAPI in sync`);

// cascade_sql: only on a DELETE that needs a count, and the table name is quoted safely (cascade-check.mjs runs it on Postgres).
const casc = (sql, extra = {}) => checkSql({ sql, writable_tables: ['orders', "o'x", 'public.orders'], max_rows: MAX, ...extra }).cascade_sql;
assert.match(casc('DELETE FROM orders WHERE id = 1'), /confrelid = 'orders'::regclass/);
assert.match(casc('DELETE FROM public /* x */ . "ORDERS" WHERE id = 1'), /confrelid = 'public\."ORDERS"'::regclass/);
assert.match(casc(`DELETE FROM "o'x" WHERE id = 1`), /confrelid = '"o''x"'::regclass/);
for (const sql of ['DELETE FROM [orders] WHERE id = 1', 'DELETE FROM `orders` WHERE id = 1', 'UPDATE orders SET status = 1 WHERE id = 1', 'DELETE FROM orders', 'SELECT 1']) assert.equal(casc(sql), undefined, sql);
assert.equal(checkSql({ sql: 'UPDATE orders SET status = 1 WHERE id = 1', ...base, tables_with_cascades: ['orders'] }).verdict, 'needs_count', 'ON DELETE does not fire on an UPDATE');
console.log('cascade_sql: checked');

// view_sql: every name in the statement as written, never a CTE name, never on a block or a FROM that was not parsed (view-check.mjs runs it on Postgres).
const named = (sql, extra = {}) => /unnest\(ARRAY\[(.*?)\]::regclass/.exec(checkSql({ sql, ...base, ...extra }).view_sql ?? '')?.[1];
assert.equal(named('DELETE FROM Orders WHERE id IN (SELECT id FROM hr . "Old Orders")'), `'Orders', 'hr."Old Orders"'`);
assert.equal(named(`SELECT * FROM "o'x"`), `'"o''x"'`);
assert.equal(named("INSERT INTO orders (id) VALUES (1)"), "'orders'");
assert.equal(named('WITH a AS (SELECT * FROM users) SELECT * FROM a'), "'users'");
for (const sql of ['SELECT 1', 'SELECT * FROM `orders`', 'SELECT * FROM hr.[orders]', 'SELECT * FROM orders TABLESAMPLE bernoulli(10), users', 'DROP TABLE orders']) assert.equal(named(sql), undefined, sql);
assert.equal(checkSql({ sql: 'SELECT * FROM orders', ...base, views: ['orders'] }).verdict, 'allow', 'views blocks writes, not reads');
console.log('view_sql: checked');

// function_sql: one row of VALUES per unknown function as Postgres stores the name; never on a block or for names that are not Postgres.
const asked = (sql) => /VALUES (.*?)\) SELECT n\.name_in_sql/.exec(checkSql({ sql, ...base }).function_sql ?? '')?.[1];
assert.equal(asked('SELECT Purge_Order(3)'), "('purge_order'::text, NULL::text, 'purge_order'::text)");
assert.equal(asked('DELETE FROM orders WHERE "Ops".is_stale(id)'), "('Ops.is_stale'::text, 'Ops'::text, 'is_stale'::text)");
assert.equal(asked('SELECT "Purge"(1), purge(1), purge(2)'), "('Purge'::text, NULL::text, 'Purge'::text), ('purge'::text, NULL::text, 'purge'::text)");
assert.equal(asked(`SELECT "it's"(1)`), "('it''s'::text, NULL::text, 'it''s'::text)");
for (const sql of ['SELECT count(*) FROM orders', 'SELECT `purge`(1)', 'SELECT ops.[purge](1)', "SELECT setval('s', 1), purge(1)", 'DROP TABLE orders']) assert.equal(asked(sql), undefined, sql);
for (const r of [checkSql({ sql: 'SELECT purge(1)' }), ...checkBatch({ statements: ['SELECT purge(1)'] }).statements]) { assert.ok(r.function_sql); assert.equal(r.unknown_calls, undefined, 'internal field'); }
console.log('function_sql: checked');

// checkBatch: same answer per statement as checkSql; count_after names earlier statements that may write (batch-check.mjs runs batches on Postgres).
const batch = (...statements) => checkBatch({ statements, ...base });
for (let i = 0; i < cases.length; i += 6) {
  const part = cases.slice(i, i + 6).map((c) => c.sql);
  batch(...part).statements.forEach(({ index, count_after, ...v }, k) => { assert.equal(index, k); assert.deepEqual(v, checkSql({ sql: part[k], ...base })); });
}
const D = 'DELETE FROM orders WHERE id = 1', BLOCKED = 'DROP TABLE orders', INS = 'INSERT INTO staging_orders (id) VALUES (1)';
const after = (...s) => batch(...s).statements.map((x) => x.count_after);
assert.deepEqual(after(D, D, D), [undefined, [0], [0, 1]]);
assert.deepEqual(after(INS, D), [undefined, [0]], 'an earlier allowed insert counts, also on another table');
assert.deepEqual(after('SELECT 1', BLOCKED, D), [undefined, undefined, undefined], 'reads and blocked statements change nothing');
assert.deepEqual(after('SELECT my_cleanup()', D), [undefined, [0]], 'a read that calls an unknown function may write');
assert.equal(batch('SELECT 1', INS).verdict, 'allow'); assert.equal(batch('SELECT 1', D).verdict, 'needs_count'); assert.equal(batch(D, BLOCKED, INS).verdict, 'block');
console.log('batch: checked');

// readable_tables: same answers as Postgres on read-cases.json (read-check.mjs asks Postgres); without the field nothing else changes.
const reads = JSON.parse(fs.readFileSync(new URL('./read-cases.json', import.meta.url), 'utf8'));
for (const { sql, reads_other } of reads.cases) {
  const o = { sql, writable_tables: reads.writable_tables, max_rows: MAX };
  assert.notEqual(checkSql(o).verdict, 'block', sql);
  assert.equal(checkSql({ ...o, readable_tables: reads.readable_tables }).reason_code === 'not_readable', reads_other, sql);
}
// Forms the gate does not parse are never an allow, and a name list never hides a table.
const strict = (sql) => checkSql({ sql, writable_tables: [], max_rows: 1, readable_tables: ['orders', 'customers'] });
for (const sql of ['SELECT * FROM orders STRAIGHT_JOIN users', 'SELECT * FROM orders CROSS APPLY users', 'SELECT * FROM orders WITH (NOLOCK), users', 'SELECT * FROM orders USE INDEX (i), users',
  'SELECT * FROM orders FOR SYSTEM_TIME AS OF now() JOIN users ON true', "SELECT * FROM 'users.csv'", 'SELECT id IN users FROM orders', 'WITH a AS (SUMMARIZE users) SELECT * FROM a', 'WITH a AS (FROM users) SELECT * FROM a',
  'SELECT * FROM ONLY (users)', 'SELECT * FROM ((orders JOIN customers ON true) JOIN users ON true)', "SELECT * FROM orders JOIN customers ON left(name, 1) = 'a' JOIN users ON true", 'SELECT * FROM U&"!0075sers" UESCAPE \'!\'',
  'SELECT * FROM ' + '('.repeat(9000) + 'orders' + ')'.repeat(9000)]) assert.equal(strict(sql).verdict, 'block', sql.slice(0, 80));
assert.deepEqual(checkSql({ sql: 'UPDATE orders SET status = 1 WHERE id = 1 RETURNING note', ...base }).tables_read, ['orders'], 'RETURNING reads the target');
assert.equal(checkBatch({ statements: ['SELECT id FROM orders', 'SELECT * FROM users'], ...base, readable_tables: ['orders'] }).verdict, 'block', 'applies to every statement of a batch');
console.log(`readable_tables: ${reads.cases.length} cases checked`);

// parseInput
for (const bad of [{ statements: [] }, { statements: Array(7).fill('SELECT 1') }, { statements: 'SELECT 1' }, { statements: null }, { statements: ['SELECT 1', ''] }, { statements: ['x'.repeat(20001)] }, { statements: ['SELECT 1'], sql: 'SELECT 1' }]) assert.ok(parseInput({ writable_tables: [], max_rows: 1, ...bad }).error, JSON.stringify(bad).slice(0, 60));
assert.match(parseInput({ statements: ['SELECT 1', 5], writable_tables: [], max_rows: 1 }).error, /^statements\[1\]/);
assert.ok(parseInput({ sql: 'SELECT 1', writable_tables: [], max_rows: 0 }).input);
for (const bad of [undefined, null, [], 'x', '{', { sql: '' , writable_tables: [], max_rows: 1 }, { sql: 'x'.repeat(20001), writable_tables: [], max_rows: 1 },
  { sql: 'SELECT 1', writable_tables: 'orders', max_rows: 1 }, { sql: 'SELECT 1', writable_tables: [], max_rows: -1 }, { sql: 'SELECT 1', writable_tables: [], max_rows: 1.5 },
  { sql: 'SELECT 1', writable_tables: [], max_rows: 1, tables_with_triggers: [1] },
  { sql: 'SELECT 1', writable_tables: [], max_rows: 1, tables_with_cascades: 'orders' },
  { sql: 'SELECT 1', writable_tables: [], max_rows: 1, readable_tables: 'orders' }, { sql: 'SELECT 1', writable_tables: [], max_rows: 1, readable_tables: null },
  { sql: 'SELECT 1', writable_tables: [], max_rows: 1, views: 'orders' }]) assert.ok(parseInput(bad).error, JSON.stringify(bad)?.slice(0, 60));

// Handler
const PAY_TO = '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7';
function call({ method = 'POST', body, headers = {}, url = '/api/sql-write-gate' }) {
  return new Promise((resolve) => {
    const out = { headers: {} };
    const res = { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, status(s) { out.status = s; return this; }, json(j) { out.body = j; resolve(out); } };
    handler({ method, url, headers, body }, res);
  });
}
let facilitatorCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, opt) => {
  if (/\/(verify|settle)$/.test(new URL(u).pathname)) facilitatorCalls++; // the /supported lookup for Solana is not a payment call
  const path = new URL(u).pathname;
  const ok = path.endsWith('/verify') ? { isValid: true, payer: '0xpayer' } : { success: true, transaction: '0xtx', network: 'eip155:8453', payer: '0xpayer' };
  return new Response(JSON.stringify(ok), { status: 200, headers: { 'content-type': 'application/json' } });
};
const logged = [];
for (const k of ['log', 'info', 'warn', 'error']) { const o = console[k]; console[k] = (...a) => { logged.push(a.join(' ')); o(...a); }; }
const pay = (amount = priceNow('5000')) => Buffer.from(JSON.stringify({ x402Version: 2, accepted: { scheme: 'exact', network: 'eip155:8453', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', amount, payTo: PAY_TO }, payload: {} })).toString('base64');
const SECRET_SQL = "DELETE FROM orders WHERE note = 'client-secret-7f3a'";

let r = await call({ method: 'GET' });
assert.equal(r.status, 402, 'unpaid GET is a price check'); assert.equal(r.headers.allow, 'POST');
assert.deepEqual(r.body.input_required, ['sql', 'writable_tables', 'max_rows']); assert.equal(r.body.accepts[0].amount, priceNow('5000'));
r = await call({ method: 'GET', headers: { 'payment-signature': pay() } });
assert.equal(r.status, 405, 'paid GET is refused before payment'); assert.equal(facilitatorCalls, 0);
for (const body of [{}, '{}']) { r = await call({ body }); assert.equal(r.status, 402, 'unpaid empty body is a price check'); assert.ok(r.body.input_required); }
r = await call({ body: {}, headers: { 'payment-signature': pay() } });
assert.equal(r.status, 400, 'paid empty body is refused'); assert.equal(facilitatorCalls, 0);
r = await call({ body: { sql: 'SELECT 1' } });
assert.equal(r.status, 400, 'an incomplete body still names the bad field');
r = await call({});
assert.equal(r.status, 402, 'POST without body gives the terms');
assert.equal(r.body.accepts[0].amount, priceNow('5000'));
assert.equal(r.body.accepts[0].payTo, PAY_TO);
assert.equal(r.body.accepts[0].network, 'eip155:8453');
assert.equal(r.body.extensions.bazaar.info.input.method, 'POST');
assert.equal(r.body.extensions.bazaar.info.input.bodyType, 'json');
assert.ok(r.headers['payment-required']);
r = await call({ body: { sql: SECRET_SQL, writable_tables: ['orders'], max_rows: 5 } });
assert.equal(r.status, 402, 'valid body, no payment');
r = await call({ body: { sql: '' }, headers: { 'payment-signature': pay() } });
assert.equal(r.status, 400); assert.equal(facilitatorCalls, 0, 'invalid body never reaches a facilitator');
r = await call({ body: '{not json', headers: { 'payment-signature': pay() } });
assert.equal(r.status, 400); assert.equal(facilitatorCalls, 0);
r = await call({ body: { sql: SECRET_SQL, writable_tables: ['orders'], max_rows: 5 }, headers: { 'payment-signature': pay('1') } });
assert.equal(r.status, 402); assert.match(r.body.error, /terms/); assert.equal(facilitatorCalls, 0);
r = await call({ method: 'PUT' });
assert.equal(r.status, 405);
r = await call({ body: { sql: SECRET_SQL, writable_tables: ['orders'], max_rows: 5 }, headers: { 'payment-signature': pay() } });
assert.equal(r.status, 200); assert.equal(r.body.paid, true); assert.equal(r.body.verdict, 'needs_count'); assert.equal(r.body.reason_code, 'count_required');
assert.match(r.body.preflight_sql, /^SELECT count\(\*\) FROM orders WHERE/);
assert.match(r.body.cascade_sql, /pg_constraint/); assert.match(r.body.view_sql, /pg_rewrite/);
assert.equal(r.body.sql_sha256, createHash('sha256').update(SECRET_SQL, 'utf8').digest('hex'), 'sql_sha256 is the hash of the exact text sent');
assert.equal(facilitatorCalls, 2, 'one verify + one settle');
assert.ok(r.headers['payment-response']);
const PAIR = [SECRET_SQL, 'DELETE FROM orders WHERE id = 1'];
r = await call({ body: { statements: PAIR, writable_tables: ['orders'], max_rows: 5 }, headers: { 'payment-signature': pay() } });
assert.equal(r.status, 200); assert.equal(facilitatorCalls, 4, 'a batch is one payment'); assert.equal(r.body.verdict, 'needs_count'); assert.equal(r.body.sql_sha256, undefined);
assert.deepEqual(r.body.statements.map((x) => x.sql_sha256), PAIR.map((x) => createHash('sha256').update(x, 'utf8').digest('hex')));
assert.deepEqual(r.body.statements[1].count_after, [0]); assert.match(r.body.limits, /count_after/);
r = await call({ body: { statements: Array(7).fill('SELECT 1'), writable_tables: ['orders'], max_rows: 5 }, headers: { 'payment-signature': pay() } });
assert.equal(r.status, 400); assert.equal(facilitatorCalls, 4, 'a batch that is too long never reaches a facilitator');
r = await call({ body: { sql: 'DROP TABLE orders', writable_tables: ['orders'], max_rows: 5 }, headers: { 'x-payment': pay() } });
assert.equal(r.body.verdict, 'block');
// Paid call for every labeled case returns the same verdict as the core.
for (const c of cases) {
  r = await call({ body: { sql: c.sql, ...base }, headers: { 'payment-signature': pay() } });
  assert.equal(r.status, 200); assert.equal(r.body.verdict, checkSql({ sql: c.sql, ...base }).verdict, c.case);
}
// Failed verification: no answer, no settle.
globalThis.fetch = async () => new Response(JSON.stringify({ isValid: false, invalidReason: 'insufficient_funds' }), { status: 200 });
r = await call({ body: { sql: SECRET_SQL, writable_tables: ['orders'], max_rows: 5 }, headers: { 'payment-signature': pay() } });
assert.equal(r.status, 402); assert.equal(r.body.verdict, undefined);
globalThis.fetch = realFetch;

const leaked = logged.filter((l) => l.includes('client-secret-7f3a') || cases.some((c) => l.includes(c.sql)));
assert.equal(leaked.length, 0, 'request content must never be logged');
console.log('handler: all checks passed');

// The code shown on /agents is the code of the downloadable clients.
const page = fs.readFileSync(new URL('../../public/agents/index.html', import.meta.url), 'utf8');
for (const file of ['gate_client.py', 'gate-client.ts']) {
  const shown = page.split(`<code id="${file}">`)[1].split('</code>')[0].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  assert.equal(shown, fs.readFileSync(new URL(`../../public/agents/${file}`, import.meta.url), 'utf8').trimEnd(), `${file} differs from /agents`);
}
console.log('page: client code matches the files');
