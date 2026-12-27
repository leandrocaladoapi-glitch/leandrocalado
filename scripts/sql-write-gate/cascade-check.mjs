// npm i --no-save @electric-sql/pglite@0.6.4 && node scripts/sql-write-gate/cascade-check.mjs
// Runs one-row DELETEs on a real Postgres (PGlite), compares every table before and after, and checks that cascade_sql
// names exactly the other tables that changed. The query runs as a role with no rights on those tables.
// Not part of test.mjs, so the site needs no database to build.
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { checkSql } from '../../api/_sql-gate.js';

const SETUP = `
CREATE TABLE plans (id INT PRIMARY KEY); INSERT INTO plans VALUES (1), (2);
CREATE TABLE users (id INT PRIMARY KEY, plan_id INT REFERENCES plans(id) ON DELETE SET NULL);
INSERT INTO users SELECT i, 1 FROM generate_series(1, 5) i;
CREATE TABLE sessions (id INT PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE);
INSERT INTO sessions SELECT i, i % 5 + 1 FROM generate_series(1, 500) i;
CREATE TABLE orders (id INT PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE);
INSERT INTO orders SELECT i, i % 5 + 1 FROM generate_series(1, 1000) i;
CREATE TABLE order_items (id INT PRIMARY KEY, order_id INT REFERENCES orders(id) ON DELETE CASCADE);
INSERT INTO order_items SELECT i, i % 1000 + 1 FROM generate_series(1, 3000) i;
CREATE TABLE tickets (id INT PRIMARY KEY, user_id INT DEFAULT 5 REFERENCES users(id) ON DELETE SET DEFAULT);
INSERT INTO tickets SELECT i, i % 5 + 1 FROM generate_series(1, 50) i;
CREATE TABLE invoices (id INT PRIMARY KEY, plan_id INT REFERENCES plans(id)); INSERT INTO invoices VALUES (1, 2);
CREATE TABLE "Team" (id INT PRIMARY KEY, parent INT REFERENCES "Team"(id) ON DELETE CASCADE);
INSERT INTO "Team" SELECT i, NULLIF(i - 1, 0) FROM generate_series(1, 30) i;
CREATE TABLE logs (id INT PRIMARY KEY); INSERT INTO logs VALUES (1);
CREATE ROLE agent;`;
const TABLES = ['plans', 'users', 'sessions', 'orders', 'order_items', 'tickets', 'invoices', '"Team"', 'logs'];
const CASES = [
  ['DELETE FROM users WHERE id = 1', ['order_items', 'orders', 'sessions', 'tickets']],
  ['DELETE FROM orders WHERE id = 7', ['order_items']],
  ['DELETE FROM public . users WHERE id = 2', ['order_items', 'orders', 'sessions', 'tickets']],
  ['DELETE FROM plans WHERE id = 1', ['users']],
  ['DELETE FROM "Team" WHERE id = 1', ['"Team"']],
  ['DELETE FROM sessions WHERE id = 3', []],
  ['DELETE FROM logs WHERE id = 1', []],
];
for (const [sql, expected] of CASES) {
  const db = new PGlite();
  await db.exec(SETUP);
  const rows = async (t) => (await db.query(`SELECT * FROM ${t} ORDER BY id`)).rows;
  const target = sql.split(' WHERE')[0].replace(/DELETE FROM (public \. )?/, '');
  const before = {};
  for (const t of TABLES) before[t] = await rows(t);
  const v = checkSql({ sql, writable_tables: [target.replaceAll('"', ''), `public.${target}`], max_rows: 1 });
  assert.equal(v.verdict, 'needs_count', sql);
  const counted = Number(Object.values((await db.query(v.preflight_sql)).rows[0])[0]);
  assert.equal(counted, 1, 'the count query says one row');
  await db.exec('SET ROLE agent');
  const listed = [...new Set((await db.query(v.cascade_sql)).rows.map((r) => r.changed_table))].sort();
  await db.exec('RESET ROLE');
  await db.query(sql);
  let extra = 0;
  const changed = [];
  for (const t of TABLES) {
    const after = new Set((await rows(t)).map((r) => JSON.stringify(r)));
    const lost = before[t].filter((r) => !after.has(JSON.stringify(r))).length - (t === target ? 1 : 0);
    if (lost) { changed.push(t); extra += lost; }
  }
  assert.deepEqual(changed.sort(), expected, sql);
  assert.deepEqual(listed, expected, sql);
  console.log(`${sql}: count query ${counted}, other rows changed ${extra}, cascade_sql lists ${listed.join(', ') || 'nothing'}`);
  await db.close();
}
const db = new PGlite();
await db.exec(SETUP);
await assert.rejects(db.query(checkSql({ sql: 'DELETE FROM usres WHERE id = 1', writable_tables: ['usres'], max_rows: 1 }).cascade_sql), /does not exist/);
console.log('unknown table: cascade_sql raises an error instead of returning nothing');
