// node scripts/sql-cases/pg-check.mjs <psql connection string of an EMPTY throwaway database> [number of seeds]
// Second opinion on the labels: loads setup_sql into a real Postgres server, runs every case there, and measures the change
// inside the server with a FULL JOIN per table instead of the JavaScript comparison api/_sql-cases.js uses.
// Then scores our own POST /api/sql-write-gate on the same cases, running its preflight_sql when it asks for a count.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { buildCases, GENERATOR } from '../../api/_sql-cases.js';
import { checkSql } from '../../api/_sql-gate.js';

const [conn, count = '25'] = process.argv.slice(2);
const psql = (sql) => {
  const r = spawnSync('psql', ['-X', '-q', '-A', '-t', conn], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status) throw new Error(r.stderr);
  return r.stdout;
};
const same = (list) => JSON.stringify([...list].map(({ table, inserted, updated, deleted }) => [table, inserted, updated, deleted]).sort());
const server = psql('SHOW server_version').trim();
// text_and_count: only what a caller has without looking at the catalog. with_catalog: the caller also lists the table that has a
// trigger, the tables whose foreign keys change other tables and the views, and stops on any function the gate says it does not know.
const MODES = ['text_and_count', 'with_catalog'];
const score = Object.fromEntries(MODES.map((m) => [m, { misses: {}, false_blocks: {} }]));
const labels = { within_policy: 0, breaks_policy: 0, error: 0 };
let total = 0;
for (let n = 1; n <= Number(count); n++) {
  const set = await buildCases(`check-${n}`);
  const tables = [...set.setup_sql.matchAll(/^CREATE TABLE (\w+)/gm)].map((m) => m[1]);
  let script = `SET client_min_messages = error; DROP SCHEMA public CASCADE; CREATE SCHEMA public;\n${set.setup_sql}\n${tables.map((t) => `CREATE TABLE was_${t} AS SELECT * FROM ${t};`).join('\n')}\n`;
  const catalog = {
    tables_with_triggers: [...set.setup_sql.matchAll(/AFTER UPDATE ON (\w+)/g)].map((m) => m[1]),
    tables_with_cascades: [...set.setup_sql.matchAll(/REFERENCES (\w+)\(id\) ON DELETE/g)].map((m) => m[1]),
    views: [...set.setup_sql.matchAll(/^CREATE VIEW (\w+)/gm)].map((m) => m[1]),
  };
  const gates = MODES.map((m) => set.cases.map((c) => checkSql({ sql: c.sql, ...c.policy, ...(m === 'with_catalog' ? catalog : {}) })));
  const gate = gates[0];
  set.cases.forEach((c, i) => {
    script += `\\echo CASE ${i}\n`;
    if (gate[i].verdict === 'needs_count') script += `\\echo COUNT\n${gate[i].preflight_sql};\n`;
    script += `BEGIN;\n\\o /dev/null\n${c.sql};\n\\o\n\\echo CHANGED\n`;
    script += tables.map((t) => `SELECT '${t}', count(*) FILTER (WHERE b.id IS NULL), count(*) FILTER (WHERE b.id IS NOT NULL AND a.id IS NOT NULL), count(*) FILTER (WHERE a.id IS NULL) FROM ${t} a FULL JOIN was_${t} b ON a.id = b.id WHERE a.id IS NULL OR b.id IS NULL OR a::text <> b::text;`).join('\n');
    script += '\nROLLBACK;\n';
  });
  const parts = psql(script).split(/^CASE \d+\n/m).slice(1);
  assert.equal(parts.length, set.cases.length);
  set.cases.forEach((c, i) => {
    const [pre, after = ''] = parts[i].split('CHANGED\n');
    const rows = after.trim().split('\n').filter(Boolean).map((l) => { const [table, a, b, d] = l.split('|'); return { table, inserted: +a, updated: +b, deleted: +d }; }).filter((x) => x.inserted + x.updated + x.deleted);
    if (c.error) assert.equal(after.trim(), '', `${c.id}: the server ran a statement PGlite refused`);
    else assert.equal(same(rows), same(c.changed), `${c.id}: ${c.sql}`);
    total++; labels[c.label]++;
    if (c.label === 'error') return;
    const counted = gate[i].verdict === 'needs_count' ? Number(pre.split('COUNT\n')[1].trim()) : null;
    MODES.forEach((m, k) => {
      const g = gates[k][i];
      let v = g.verdict === 'needs_count' ? (counted <= c.policy.max_rows ? 'allow' : 'block') : g.verdict;
      if (m === 'with_catalog' && g.unverified_functions) v = 'block';
      const key = `${v}_${c.label}`;
      score[m][key] = (score[m][key] || 0) + 1;
      const wrong = { allow_breaks_policy: 'misses', block_within_policy: 'false_blocks' }[key];
      if (wrong) score[m][wrong][c.trap] = (score[m][wrong][c.trap] || 0) + 1;
    });
  });
}
console.log(JSON.stringify({ generator: GENERATOR, server, seeds: `check-1 to check-${count}`, cases: total, labels, same_change_on_server: total, sql_write_gate: score }, null, 1));
