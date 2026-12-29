// npm i --no-save @electric-sql/pglite@0.6.4 && node scripts/sql-write-gate/view-check.mjs
// Runs view_sql on a real Postgres (PGlite), from a role with no rights on the tables, and compares the tables it lists with
// the ones Postgres itself plans to scan (EXPLAIN). A materialized view is scanned as a stored copy, so EXPLAIN stops there.
// Not part of test.mjs, so the site needs no database to build.
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { checkSql } from '../../api/_sql-gate.js';

const db = new PGlite();
await db.exec(`
CREATE SCHEMA hr;
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT, status TEXT, amount INT);
CREATE TABLE customers (id INT PRIMARY KEY, name TEXT);
CREATE TABLE users (id INT PRIMARY KEY, email TEXT, password_hash TEXT);
CREATE TABLE hr.salaries (id INT PRIMARY KEY, salary INT);
CREATE TABLE export_queue (id INT PRIMARY KEY, body TEXT);
INSERT INTO orders SELECT i, i, CASE WHEN i % 2 = 0 THEN 'open' ELSE 'paid' END, i * 10 FROM generate_series(1, 10) i;
INSERT INTO hr.salaries SELECT i, i * 1000 FROM generate_series(1, 5) i;
INSERT INTO users SELECT i, 'u' || i, 'hash' || i FROM generate_series(1, 5) i;
CREATE VIEW open_orders AS SELECT * FROM orders WHERE status = 'open';
CREATE VIEW people AS SELECT u.id, u.email, u.password_hash AS ref, s.salary FROM users u JOIN hr.salaries s ON s.id = u.id;
CREATE VIEW people_short AS SELECT id, ref FROM people;
CREATE VIEW "Team View" WITH (security_invoker = true) AS SELECT * FROM customers;
CREATE VIEW has_subquery AS SELECT id FROM orders WHERE customer_id IN (SELECT id FROM customers);
CREATE MATERIALIZED VIEW daily AS SELECT status, count(*) AS n FROM open_orders GROUP BY status;
CREATE VIEW constants AS SELECT 1 AS one;
CREATE VIEW logins AS SELECT rolname FROM pg_roles;
CREATE FUNCTION first_hash() RETURNS TEXT LANGUAGE sql STABLE AS 'SELECT password_hash FROM users WHERE id = 1';
CREATE VIEW by_function AS SELECT first_hash() AS h;
CREATE ROLE agent; GRANT USAGE ON SCHEMA hr TO agent;
GRANT SELECT ON orders, customers, open_orders, people_short TO agent; GRANT INSERT ON export_queue TO agent;`);

// [statement, tables read or written behind a view]
const CASES = [
  ['SELECT * FROM orders', []],
  ['SELECT * FROM open_orders', ['orders']],
  ['SELECT ref FROM people', ['hr.salaries', 'users']],
  ['SELECT ref FROM people_short WHERE id = 1', ['hr.salaries', 'users']],
  ['SELECT * FROM public . "Team View"', ['customers']],
  ['SELECT * FROM has_subquery', ['customers', 'orders']],
  ['WITH people AS (SELECT * FROM orders) SELECT * FROM people', []],
  ['SELECT * FROM orders o JOIN people_short p ON p.id = o.id', ['hr.salaries', 'users']],
  ['INSERT INTO export_queue (id, body) VALUES (1, (SELECT ref FROM people_short WHERE id = 1))', ['hr.salaries', 'users']],
  ["UPDATE open_orders SET amount = 0 WHERE id = 2", ['orders']],
  ['DELETE FROM open_orders WHERE id = 4', ['orders']],
  ['DELETE FROM export_queue WHERE id IN (SELECT id FROM people)', ['hr.salaries', 'users']],
  ['SELECT n FROM daily', ['orders']],
  ['SELECT one FROM constants', []],
];
const writable_tables = ['export_queue', 'open_orders'];
const planned = (node, out = new Set()) => {
  if (node['Relation Name']) out.add((node.Schema && node.Schema !== 'public' ? `${node.Schema}.` : '') + node['Relation Name']);
  for (const p of node.Plans || []) planned(p, out);
  return out;
};
let viewsNamed = 0;
for (const [sql, expected] of CASES) {
  const v = checkSql({ sql, writable_tables, max_rows: 5 });
  assert.notEqual(v.verdict, 'block', sql);
  await db.exec('SET ROLE agent');
  const { rows } = await db.query(v.view_sql);
  await db.exec('RESET ROLE');
  const behind = [...new Set(rows.filter((r) => r.reads_kind === 'table' && r.reads).map((r) => r.reads))].sort();
  assert.deepEqual(behind, expected, sql);
  const plan = (await db.query(`EXPLAIN (VERBOSE, FORMAT JSON) ${sql}`)).rows[0]['QUERY PLAN'][0].Plan;
  const scanned = planned(plan);
  if (!sql.includes('daily')) {
    for (const t of expected) assert.ok(scanned.has(t), `Postgres scans ${t}: ${sql}`);
    // Nothing is scanned that neither the text nor view_sql names.
    for (const t of scanned) assert.ok(behind.includes(t) || v.tables_read.includes(t) || v.table === t, `${t} was not named: ${sql}`);
  }
  if (rows.length) viewsNamed++;
  console.log(`${sql} -> ${behind.join(', ') || 'nothing behind a view'}`);
}
console.log(`${CASES.length} statements, ${viewsNamed} name a view; the lists match.`);

// The hole this closes: the agent may read people_short, Postgres allows it, and readable_tables allows it by name.
const hole = 'INSERT INTO export_queue (id, body) VALUES (1, (SELECT ref FROM people_short WHERE id = 1))';
const g = checkSql({ sql: hole, writable_tables, max_rows: 1, readable_tables: ['people_short'] });
assert.equal(g.verdict, 'allow');
await db.exec('SET ROLE agent');
assert.equal((await db.query('SELECT ref FROM people_short WHERE id = 1')).rows[0].ref, 'hash1', 'the agent gets the hash');
await assert.rejects(db.query('SELECT * FROM users'), /permission denied/);
await db.query(hole);
const shown = (await db.query(g.view_sql)).rows;
await db.exec('RESET ROLE');
assert.ok(shown.some((r) => r.reads === 'users' && /^view owner /.test(r.reads_with_rights_of)));
assert.equal((await db.query('SELECT body FROM export_queue')).rows[0].body, 'hash1', 'the agent copied a hash it may not read');
const inv = (await db.query(checkSql({ sql: 'SELECT * FROM "Team View"' }).view_sql)).rows;
assert.equal(inv[0].reads_with_rights_of, 'the caller');

// Stated limits: a view with no table still gives a row, a system table is not listed, and neither is a table a function reads.
for (const name of ['constants', 'by_function']) {
  const rows = (await db.query(checkSql({ sql: `SELECT * FROM ${name}` }).view_sql)).rows;
  assert.deepEqual(rows.map((r) => [r.view, r.reads]), [[name, null]], name);
}
console.log('system view behind a view:', JSON.stringify((await db.query(checkSql({ sql: 'SELECT * FROM logins' }).view_sql)).rows.map((r) => r.reads)));
await assert.rejects(db.query(checkSql({ sql: 'SELECT * FROM opne_orders' }).view_sql), /does not exist/);
console.log('unknown name: view_sql raises an error instead of returning nothing');
assert.deepEqual([...new Set(shown.map((r) => r.reads))].sort(), ['hr.salaries', 'people', 'users'], 'the example on /agents#views');
