// npm i --no-save @electric-sql/pglite@0.6.4 && node scripts/sql-write-gate/batch-check.mjs
// Does an earlier statement in a batch change the row count of a later one? Runs ordered batches on a real Postgres
// (PGlite, synthetic data) and compares, for every statement that needs a count: the count taken before the batch
// starts, the count taken right before the statement, and the rows the statement really changed.
// Not part of test.mjs, so the site needs no database to build.
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { checkBatch } from '../../api/_sql-gate.js';

const MAX = 20;
const SETUP = `
CREATE TABLE users (id INT PRIMARY KEY, status TEXT);
INSERT INTO users SELECT i, CASE WHEN i <= 5 THEN 'closed' ELSE 'active' END FROM generate_series(1, 100) i;
CREATE TABLE orders (id INT PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE, status TEXT);
INSERT INTO orders SELECT i, i % 100 + 1, CASE WHEN i <= 15 THEN 'test' WHEN i <= 30 THEN 'stale' ELSE 'open' END FROM generate_series(1, 1000) i;
CREATE TABLE staging (id INT PRIMARY KEY, status TEXT);
CREATE TABLE audit (id INT PRIMARY KEY, note TEXT); INSERT INTO audit SELECT i, 'old' FROM generate_series(1, 10) i;
CREATE VIEW open_orders AS SELECT * FROM orders WHERE status = 'open';`;
const BATCHES = {
  'relabel, then delete the label': ["UPDATE orders SET status = 'stale' WHERE status = 'test'", "DELETE FROM orders WHERE status = 'stale'"],
  'fill staging, then delete from it': ["INSERT INTO staging SELECT id, status FROM orders WHERE status = 'test'", "DELETE FROM staging WHERE status = 'test'"],
  'insert values, then update them': ["INSERT INTO audit VALUES (11, 'old'), (12, 'old')", "UPDATE audit SET note = 'new' WHERE note = 'old'"],
  'delete, then delete the rest': ["DELETE FROM orders WHERE status = 'test'", "DELETE FROM orders WHERE id <= 30"],
  'cascade into the next table': ["DELETE FROM users WHERE status = 'closed'", 'DELETE FROM orders WHERE user_id = 1 AND id > 100'],
  'read through a view': ["UPDATE orders SET status = 'done' WHERE id BETWEEN 31 AND 40", 'INSERT INTO staging SELECT id, status FROM open_orders WHERE id <= 45'],
  'same table, rows do not overlap': ["DELETE FROM orders WHERE status = 'test'", "DELETE FROM orders WHERE status = 'stale'"],
  'two tables, nothing shared': ["UPDATE audit SET note = 'new' WHERE note = 'old'", "DELETE FROM orders WHERE status = 'test'"],
  'a blocked statement does not run': ['DELETE FROM orders', "DELETE FROM orders WHERE status = 'test'"],
};
const n = async (db, q) => Number(Object.values((await db.query(q)).rows[0])[0]);
const t = { batches: 0, later: 0, upfrontWrong: 0, flagged: 0, missed: 0, capCrossed: 0, needlessFlag: 0 };
for (const [name, statements] of Object.entries(BATCHES)) {
  const db = new PGlite(); await db.exec(SETUP); t.batches++;
  const r = checkBatch({ statements, writable_tables: ['users', 'orders', 'staging', 'audit'], max_rows: MAX });
  const upfront = {};
  for (const s of r.statements) if (s.preflight_sql) upfront[s.index] = await n(db, s.preflight_sql);
  for (const s of r.statements) {
    if (s.verdict === 'block') continue;
    const before = s.preflight_sql ? await n(db, s.preflight_sql) : null;
    const { affectedRows } = await db.query(statements[s.index]);
    if (before === null) continue;
    assert.equal(before, affectedRows, `${name} #${s.index}: a count taken right before the statement is the real one`);
    if (s.index === 0) continue;
    t.later++;
    const wrong = upfront[s.index] !== affectedRows;
    if (wrong) t.upfrontWrong++;
    if (s.count_after) t.flagged++;
    if (wrong && !s.count_after) t.missed++;
    if (!wrong && s.count_after) t.needlessFlag++;
    if (upfront[s.index] <= MAX && affectedRows > MAX) t.capCrossed++;
    console.log(`${name}: counted up front ${upfront[s.index]}, changed ${affectedRows}, count_after ${JSON.stringify(s.count_after ?? null)}`);
  }
  await db.close();
}
assert.equal(t.missed, 0, 'every count that moved was flagged');
console.log(t);
