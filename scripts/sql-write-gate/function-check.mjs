// npm i --no-save @electric-sql/pglite@0.6.4 && node scripts/sql-write-gate/function-check.mjs
// Runs function_sql on a real Postgres (PGlite) from a role that can only read, then runs each statement as that role and
// compares the tables before and after. Not part of test.mjs, so the site needs no database to build.
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { checkSql } from '../../api/_sql-gate.js';

const db = new PGlite();
await db.exec(`
CREATE SCHEMA app;
CREATE TABLE orders (id INT PRIMARY KEY, status TEXT, amount INT);
CREATE TABLE users (id INT PRIMARY KEY, password_hash TEXT);
INSERT INTO orders SELECT i, 'open', i * 10 FROM generate_series(1, 10) i;
INSERT INTO users SELECT i, 'hash' || i FROM generate_series(1, 5) i;
CREATE FUNCTION purge_order(n INT) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN DELETE FROM orders WHERE id = n; RETURN true; END $$;
CREATE FUNCTION app.touch(n INT) RETURNS INT LANGUAGE sql SECURITY DEFINER AS 'UPDATE orders SET amount = 0 WHERE id = n RETURNING id';
CREATE FUNCTION "Purge"(n INT) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER AS 'SELECT purge_order(n)';
CREATE FUNCTION purge(n INT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS 'SELECT n > 0';
CREATE FUNCTION tidy(n INT) RETURNS INT LANGUAGE sql IMMUTABLE AS 'SELECT n';
CREATE FUNCTION tidy(t TEXT) RETURNS INT LANGUAGE sql SECURITY DEFINER AS 'DELETE FROM users RETURNING 1';
CREATE FUNCTION plain_delete(n INT) RETURNS INT LANGUAGE sql AS 'DELETE FROM orders WHERE id = n RETURNING id';
CREATE FUNCTION first_hash() RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT password_hash FROM users WHERE id = 1';
CREATE FUNCTION with_tax(n INT) RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS 'SELECT n * 1.2';
CREATE FUNCTION app.label(s TEXT) RETURNS TEXT LANGUAGE sql STABLE AS 'SELECT upper(s)';
CREATE FUNCTION no_label(n INT) RETURNS INT LANGUAGE sql AS 'SELECT n';
CREATE FUNCTION sum_and_purge(acc INT, n INT) RETURNS INT LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN DELETE FROM users; RETURN coalesce(acc, 0) + n; END $$;
CREATE AGGREGATE total_of(INT) (SFUNC = sum_and_purge, STYPE = INT);
CREATE FUNCTION says_stable(n INT) RETURNS BOOLEAN LANGUAGE plpgsql STABLE AS $$ BEGIN RETURN purge_order(n); END $$;
CREATE ROLE agent; GRANT USAGE ON SCHEMA app TO agent; GRANT SELECT ON orders TO agent;`);

const state = async () => JSON.stringify([(await db.query('SELECT * FROM orders ORDER BY id')).rows, (await db.query('SELECT * FROM users ORDER BY id')).rows]);
const ask = async (sql) => { await db.exec('SET ROLE agent'); try { return (await db.query(sql)).rows; } finally { await db.exec('RESET ROLE'); } };
// Runs one statement as the agent and says whether a table changed. Always rolled back.
async function run(sql) {
  const before = await state();
  let error = null;
  await db.exec('BEGIN; SET LOCAL ROLE agent');
  try { await db.query(sql); } catch (e) { error = e.message; }
  if (error) { await db.exec('ROLLBACK'); return { error, changed: false }; }
  await db.exec('RESET ROLE');
  const changed = (await state()) !== before;
  await db.exec('ROLLBACK');
  assert.equal(await state(), before);
  return { error, changed };
}

// [statement, does it change a table when the read-only role runs it, does function_sql give a reason to stop]
const CASES = [
  ['SELECT purge_order(3)', true, true],
  ['SELECT id FROM orders WHERE purge_order(id)', true, true],
  ['SELECT app.touch(2)', true, true],
  ['SELECT "Purge"(4)', true, true],
  ["SELECT tidy('x')", true, true],
  ['SELECT total_of(amount) FROM orders', true, true],
  ['SELECT plain_delete(1)', false, true], // Postgres refuses it: the function runs with the rights of the caller
  ['SELECT first_hash()', false, true], // changes nothing, returns a hash the role may not read
  ['SELECT no_label(1)', false, true], // false alarm: Postgres calls a function volatile unless told otherwise
  ['SELECT purge(4)', false, false],
  ['SELECT with_tax(amount) FROM orders', false, false],
  ['SELECT app.label(status) FROM orders', false, false],
  ['SELECT says_stable(5)', true, false], // the known miss: declared STABLE, calls a function that deletes
];
let caught = 0, writes = 0;
for (const [sql, changes, stop] of CASES) {
  const v = checkSql({ sql });
  assert.equal(v.verdict, 'allow', sql); assert.ok(v.unverified_functions, sql);
  const before = await state();
  const rows = await ask(v.function_sql);
  assert.equal(await state(), before, 'function_sql only reads');
  const r = await run(sql);
  assert.equal(r.changed, changes, `${sql} ${r.error ?? ''}`);
  assert.equal(rows.some((x) => x.stop_because), stop, `${sql} ${JSON.stringify(rows)}`);
  if (changes) { writes++; if (stop) caught++; }
  console.log(`${sql} -> ${r.changed ? 'changes a table' : r.error ?? 'changes nothing'} | ${rows.map((x) => `${x.function}: ${x.stop_because ?? 'no reason to stop'}`).join('; ')}`);
}
assert.deepEqual([CASES.length, writes, caught], [13, 7, 6]);
console.log(`${CASES.length} statements, ${writes} change a table from a read-only role, ${caught} of them named by function_sql`);

const row = (await ask(checkSql({ sql: 'SELECT purge_order(3)' }).function_sql))[0];
assert.deepEqual(row, { name_in_sql: 'purge_order', function: 'purge_order(integer)', volatility: 'volatile', runs_with_rights_of: 'function owner postgres', language: 'plpgsql', you_may_call_it: true, stop_because: 'volatile: it may write' });
assert.equal((await ask(checkSql({ sql: 'SELECT first_hash()' }).function_sql))[0].stop_because, 'it runs with the rights of its owner');
for (const sql of ['SELECT purge_ordr(3)', 'SELECT nowhere.purge_order(3)', "SELECT \"it's\"(1)"]) {
  const [x] = await ask(checkSql({ sql }).function_sql);
  assert.deepEqual([x.function, x.stop_because], [null, 'no function with this name was found'], sql);
}
await db.exec('REVOKE EXECUTE ON FUNCTION purge_order(INT) FROM PUBLIC');
assert.equal((await ask(checkSql({ sql: 'SELECT purge_order(3)' }).function_sql))[0].you_may_call_it, false);
assert.match((await run('SELECT purge_order(3)')).error, /permission denied for function/);
await db.exec('GRANT EXECUTE ON FUNCTION purge_order(INT) TO PUBLIC');

// Why function_sql comes first: the count runs the same WHERE, so it runs the function too.
const del = checkSql({ sql: 'DELETE FROM orders WHERE purge_order(id)', writable_tables: ['orders'], max_rows: 1 });
assert.equal(del.verdict, 'needs_count'); assert.ok(del.function_sql);
assert.equal((await run(del.preflight_sql)).changed, true);
console.log('preflight_sql on a WHERE that calls purge_order deletes rows: run function_sql first');
