// npm i --no-save @electric-sql/pglite@0.6.4 && node scripts/sql-write-gate/read-check.mjs
// Checks readable_tables against a real Postgres (PGlite). The role "agent" gets SELECT only on the readable tables, and full
// write rights on the writable one, so Postgres itself says "permission denied" when a statement reads anything else.
// The gate never sees the database. The two answers must match on every case.
// Not part of test.mjs, so the site needs no database to build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { checkSql } from '../../api/_sql-gate.js';

const { cases, writable_tables, readable_tables } = JSON.parse(fs.readFileSync(new URL('./read-cases.json', import.meta.url), 'utf8'));
const db = new PGlite();
await db.exec(`
CREATE SCHEMA hr;
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT, amount NUMERIC, note TEXT, created_at TIMESTAMP DEFAULT now());
CREATE TABLE customers (id INT PRIMARY KEY, name TEXT);
CREATE TABLE users (id INT PRIMARY KEY, email TEXT, password_hash TEXT);
CREATE TABLE hr.salaries (id INT PRIMARY KEY, salary NUMERIC);
CREATE TABLE hr.orders (id INT PRIMARY KEY, note TEXT);
CREATE TABLE export_queue (id INT PRIMARY KEY, body TEXT);
INSERT INTO orders SELECT i, i, i * 10, 'n' || i FROM generate_series(1, 5) i;
INSERT INTO customers SELECT i, 'c' || i FROM generate_series(1, 5) i;
INSERT INTO users SELECT i, 'u' || i, 'hash' || i FROM generate_series(1, 5) i;
INSERT INTO hr.salaries SELECT i, i * 1000 FROM generate_series(1, 5) i;
INSERT INTO hr.orders VALUES (1, 'x');
INSERT INTO export_queue VALUES (1, 'a');
CREATE ROLE agent; GRANT USAGE ON SCHEMA hr TO agent;
GRANT SELECT ON orders, customers TO agent;
GRANT INSERT, UPDATE, DELETE ON export_queue TO agent; GRANT SELECT (id) ON export_queue TO agent;`);

let before = 0, after = 0, denied = 0;
for (const { sql, reads_other } of cases) {
  let pg = 'ran';
  await db.exec('BEGIN; SET LOCAL ROLE agent');
  try { await db.query(sql); } catch (e) { pg = /permission denied/.test(e.message) ? 'denied' : `error: ${e.message}`; }
  await db.exec('ROLLBACK');
  const base = { sql, writable_tables, max_rows: 5 };
  const old = checkSql(base), now = checkSql({ ...base, readable_tables });
  assert.equal(pg, reads_other ? 'denied' : 'ran', sql);
  assert.notEqual(old.verdict, 'block', `without readable_tables the gate lets it through: ${sql}`);
  if (reads_other) { denied++; if (old.verdict === 'block') before++; if (now.reason_code === 'not_readable') after++; }
  console.log(`${pg.padEnd(6)} | ${old.verdict.padEnd(11)} | ${(now.verdict === 'block' ? now.reason_code : now.verdict).padEnd(12)} | ${JSON.stringify(now.tables_read)} | ${sql}`);
  assert.equal(now.verdict === 'block', reads_other, sql);
}
console.log(`${cases.length} statements. Postgres denied ${denied}; the gate stopped ${before} of them without readable_tables and ${after} with it; the other ${cases.length - denied} passed both.`);
