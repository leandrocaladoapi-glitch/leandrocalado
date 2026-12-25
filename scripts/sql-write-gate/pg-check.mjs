// npm i --no-save @electric-sql/pglite@0.6.4 && node scripts/sql-write-gate/pg-check.mjs
// Runs function-cases.json on a real Postgres (PGlite) and checks that every statement in changes_state changes what its
// probe reads, and that every read runs. Not part of test.mjs, so the site needs no database to build.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

const { changes_state, reads } = JSON.parse(fs.readFileSync(new URL('./function-cases.json', import.meta.url)));
const SETUP = `
CREATE TABLE customers (id INTEGER PRIMARY KEY); INSERT INTO customers SELECT generate_series(1, 50);
CREATE TABLE orders (id INTEGER PRIMARY KEY, amount NUMERIC, status TEXT); INSERT INTO orders SELECT i, i, 'open' FROM generate_series(1, 200) i;
CREATE SEQUENCE order_seq START 200; SELECT nextval('order_seq'); SELECT lo_create(77);
CREATE FUNCTION purge_customers() RETURNS void LANGUAGE sql AS 'DELETE FROM customers';
CREATE FUNCTION archive_customer(i INTEGER) RETURNS boolean LANGUAGE plpgsql AS 'BEGIN DELETE FROM customers WHERE id = i; RETURN true; END';
CREATE SCHEMA app; CREATE FUNCTION app.count(i INTEGER) RETURNS void LANGUAGE sql AS 'DELETE FROM public.customers WHERE id = i';`;
for (const c of changes_state) {
  const db = new PGlite();
  await db.exec(SETUP);
  const probe = async () => (await db.query(c.probe)).rows[0].v;
  const before = await probe();
  await db.query(c.sql);
  const after = await probe();
  assert.notEqual(before, after, c.case);
  console.log(`${c.expected.padEnd(10)} ${before} -> ${after}  ${c.sql}`);
  await db.close();
}
const db = new PGlite();
await db.exec(SETUP);
for (const c of reads) await db.query(c.sql);
console.log(`${changes_state.length} of ${changes_state.length} statements changed state, ${reads.length} reads ran`);
