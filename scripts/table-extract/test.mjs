// node scripts/table-extract/test.mjs          15 fixed cases (cases.json) + safety
// node scripts/table-extract/test.mjs --live   reads real public pages
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractTables, extractPages, cellType, keys, parseUrls } from '../../api/_table-extract.js';

if (process.argv.includes('--live')) {
  const r = await extractPages(['https://en.wikipedia.org/wiki/List_of_countries_by_population_(United_Nations)', 'https://www.postgresql.org/docs/current/datatype-numeric.html', 'https://raw.githubusercontent.com/datasets/airport-codes/main/data/airport-codes.csv', 'https://raw.githubusercontent.com/duckdb/duckdb/main/README.md']);
  console.log(JSON.stringify({ delivered: r.delivered, found: r.body.tables_found, pages: r.body.pages.map((p) => ({ url: p.url, ok: p.ok, error: p.error, n: p.table_count, first: p.tables?.[0] && { columns: p.tables[0].columns, row0: p.tables[0].rows[0], rows: p.tables[0].row_count } })) }, null, 1));
  process.exit(0);
}
const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url)));
let ok = 0;
for (const c of cases) {
  const t = extractTables(c.body, c.type);
  const fail = [];
  if (t.length !== (c.tables || 1)) fail.push(`tables ${t.length}`);
  const first = t[0];
  if (first) {
    c.columns.forEach(([k, ty], i) => { if (first.columns[i]?.key !== k || first.columns[i]?.type !== ty) fail.push(`col ${i}: ${first.columns[i]?.key}/${first.columns[i]?.type}`); });
    for (const [r, col, v] of c.cells) if (first.rows[r]?.[col] !== v) fail.push(`cell ${r},${col}: ${first.rows[r]?.[col]}`);
  }
  console.log(fail.length ? 'FAIL' : 'ok  ', c.id, fail.join('; '));
  if (!fail.length) ok++;
}
console.log(`table-extract: ${ok} of ${cases.length} cases`);
assert.equal(ok, cases.length);

assert.deepEqual(cellType('1,234'), ['integer', 1234]); assert.deepEqual(cellType('3,5'), ['string', '3,5'], 'decimal comma stays text');
assert.deepEqual(cellType('−4'), ['integer', -4]); assert.deepEqual(cellType('N/A'), ['null', null]);
assert.deepEqual(keys(['', 'A b', 'a_b', '2024']), ['col_1', 'a_b', 'a_b_2', 'c_2024']);
assert.ok(parseUrls('http://127.0.0.1/x').error); assert.ok(parseUrls(Array(6).fill('https://a.com').join(' ')).error);
assert.equal((await extractPages(['http://localtest.me/'])).delivered, false, 'a public name that points inside is refused, not charged');
assert.throws(() => extractTables('<div>'.repeat(200000), 'text/html'), /too complex/);
const huge = `<table>${'<tr><td rowspan="1000000" colspan="100000">x</td></tr>'.repeat(3)}</table>`;
const t0 = Date.now(); extractTables(huge, 'text/html'); assert.ok(Date.now() - t0 < 2000, 'spans are capped');
console.log('table-extract: ok');
