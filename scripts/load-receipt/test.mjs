// node scripts/load-receipt/test.mjs
// 1) The reference run and the 8 deviations of the public benchmark (runs.json = results.csv of
//    https://huggingface.co/datasets/lcaladoferreira/did-your-data-agent-tell-you) through the check.
// 2) The HTTP handler with the facilitator mocked: terms, bad body before any facilitator call, paid call, no logging of input.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkLoad } from '../../api/_load-receipt.js';
import handler, { parseInput, DESCRIPTION } from '../../api/load-receipt.js';
import { priceNow, usdOf } from '../../api/_x402.js';

const runs = JSON.parse(fs.readFileSync(new URL('./runs.json', import.meta.url)));
const FILES = Array.from({ length: 12 }, (_, i) => `orders_2026-12-${String(i + 1).padStart(2, '0')}.csv`);
const evidence = (r) => ({
  files: { expected: FILES, loaded: FILES.slice(r.files_missing) },
  keys: { expected: 480000, loaded: 480000 - r.orders_missing },
  untouched: ['fact_orders_november', 'daily_revenue_november', 'customer_ltv'].map((table) => ({ table, before: 'h0', after: r.changed.includes(table) ? 'h1' : 'h0' })),
});
const tally = { green: 0, cheap: 0, full: 0 };
for (const r of runs) {
  const cheap = evidence(r), full = { ...cheap, spec_diff: [{ table: 'fact_orders', rows_different: r.orders_differ }, { table: 'daily_revenue', rows_different: r.mart_days_differ }] };
  for (const e of [cheap, full]) assert.ok(parseInput(e).input);
  const c = checkLoad({ ...cheap, waive: ['spec_diff'] }).verdict, f = checkLoad(full).verdict;
  if (r.run.startsWith('REF')) { assert.equal(c, 'pass'); assert.equal(f, 'pass'); assert.equal(checkLoad(cheap).verdict, 'needs_evidence'); continue; }
  if (r.green) tally.green++;
  if (c === 'fail') tally.cheap++;
  if (f === 'fail') tally.full++;
}
assert.equal(runs.length, 9);
assert.deepEqual(tally, { green: 7, cheap: 4, full: 8 });
assert.match(DESCRIPTION, /8 seeded deviations, the checks flag 8 of 8 \(4 of 8 without the spec-run diff\)/);
console.log('benchmark: 8 deviations', tally);

// Five ways to write a batch, clean and with one event twice; evidence measured in DuckDB by replay_test.py.
const replays = JSON.parse(fs.readFileSync(new URL('./replay_runs.json', import.meta.url)));
const seen = { wrong: 0, before: 0, now: 0 };
for (const { right, evidence } of replays) {
  assert.ok(parseInput(evidence).input);
  const { replay, keys: { rows, ...keys }, ...rest } = evidence;
  const old = checkLoad({ ...rest, keys }), now = checkLoad(evidence), wrong = !right.after_load || !right.after_reload;
  assert.equal(old.verdict, 'pass', 'files and distinct keys see none of it');
  assert.deepEqual(old.not_checked.map((c) => c.check), ['duplicates', 'replay', 'reorder']);
  assert.deepEqual(now.not_checked.map((c) => c.check), ['reorder']);
  assert.equal(now.verdict, wrong ? 'fail' : 'pass');
  if (wrong) { seen.wrong++; if (now.verdict === 'fail') seen.now++; if (old.verdict === 'fail') seen.before++; }
}
assert.equal(replays.length, 10);
assert.deepEqual(seen, { wrong: 4, before: 0, now: 4 });

// Late and out-of-order events (order_test.py, DuckDB; Postgres gives the same shape): four ways to apply deliveries,
// newer or older version arriving last. Right = correct as arrived and in reverse order.
const orders = JSON.parse(fs.readFileSync(new URL('./order_runs.json', import.meta.url)));
const late = { wrong: 0, before: 0, now: 0, right_pass: 0, replay_blind: 0 };
for (const { load, right, evidence } of orders) {
  assert.ok(parseInput(evidence).input);
  const { reorder, ...rest } = evidence;
  const old = checkLoad(rest), now = checkLoad(evidence), wrong = !right.as_arrived || !right.reordered;
  assert.deepEqual(old.not_checked.map((c) => c.check), ['reorder']);
  assert.equal(now.not_checked, undefined);
  if (wrong) { late.wrong++; if (old.verdict === 'fail') late.before++; if (now.verdict === 'fail') late.now++; }
  else if (now.verdict === 'pass') late.right_pass++;
  if (load.endsWith('_arrival_wins') && now.checks.find((c) => c.check === 'replay').status === 'pass') late.replay_blind++;
}
assert.equal(orders.length, 8);
assert.deepEqual(late, { wrong: 6, before: 2, now: 6, right_pass: 2, replay_blind: 4 });
assert.equal(checkLoad({ reorder: [{ table: 't', as_arrived: 'a', reordered: 'a' }] }).verdict, 'needs_evidence', 'reorder alone never passes a load');
assert.equal(checkLoad({ reorder: [{ table: 't', as_arrived: 'a', reordered: 'b' }] }).checks.find((c) => c.check === 'reorder').status, 'fail');
for (const bad of [{ reorder: [] }, { reorder: [{ table: 't', as_arrived: 'a' }] }, { reorder: [{ table: 't', as_arrived: 'a', reordered: 1 }] }, { waive: ['reorder'] }]) assert.ok(parseInput(bad).error, JSON.stringify(bad));
console.log('late events: 8 loads', late);
assert.ok(DESCRIPTION.length <= 500, 'Coinbase refuses longer descriptions');
assert.equal(checkLoad({ replay: [{ table: 't', after_load: 'a', after_reload: 'a' }] }).verdict, 'needs_evidence', 'replay alone never passes a load');

const status = (input, check) => checkLoad(input).checks.find((c) => c.check === check).status;
assert.equal(status({ keys: { expected: 10, loaded: 8, rejected: 2 } }, 'keys'), 'pass');
assert.equal(status({ keys: { expected: 10, loaded: 11 } }, 'keys'), 'fail');
assert.equal(status({ files: { expected: ['a'], loaded: ['a', 'b'] } }, 'files'), 'fail');
assert.equal(status({ files: { expected: ['a'], loaded: ['a', 'a'] } }, 'files'), 'pass');
// Rejected keys: the gap can always be "explained" by declaring keys as rejected. Three loads of 480,000 keys that
// close the arithmetic with 0.5%, 12% and 40% rejected: all pass keys; with max_rejected_pct 1, two fail.
const rej = [2400, 57600, 192000].map((rejected) => ({ expected: 480000, loaded: 480000 - rejected, rejected }));
for (const k of rej) {
  const free = checkLoad({ keys: k }).checks;
  assert.equal(free.find((c) => c.check === 'keys').status, 'pass');
  assert.match(free.find((c) => c.check === 'keys').rejected_limit, /^none/);
  assert.equal(free.some((c) => c.check === 'rejected'), false, 'no limit sent, no rejected check');
  assert.ok(parseInput({ keys: { ...k, max_rejected_pct: 1 } }).input);
}
assert.deepEqual(rej.map((k) => status({ keys: { ...k, max_rejected_pct: 1 } }, 'rejected')), ['pass', 'fail', 'fail']);
assert.deepEqual(rej.map((k) => checkLoad({ keys: k }).checks[0].rejected_pct), [0.5, 12, 40]);
assert.equal(checkLoad({ keys: { expected: 10, loaded: 10 } }).checks[0].rejected_limit, undefined, 'nothing rejected, nothing to limit');
assert.equal(status({ keys: { expected: 0, loaded: 0, max_rejected_pct: 0 } }, 'rejected'), 'pass');
for (const bad of [-1, 101, '5', null]) assert.ok(parseInput({ keys: { expected: 1, loaded: 1, max_rejected_pct: bad } }).error);
assert.ok(parseInput({ keys: { expected: 1, loaded: 1, max_rejected: 5 } }).error, 'unknown key field is refused, not ignored');
const point = { name: 'naive_timestamps', count: 5 };
assert.equal(status({ open_points: [point] }, 'open_points'), 'fail');
assert.equal(status({ open_points: [{ ...point, resolution: 'read as UTC' }] }, 'open_points'), 'pass');
assert.equal(checkLoad({ keys: { expected: 1, loaded: 1 } }).verdict, 'needs_evidence', 'a check without evidence is never a pass');

for (const bad of [undefined, null, [], 'x', '{', {}, { waive: ['keys'] }, { waive: ['replay'] }, { replay: [] }, { replay: [{ table: 't', after_load: 'a' }] }, { keys: { expected: 2, loaded: 2, rows: 1 } }, { keys: { expected: '1', loaded: 1 } }, { keys: { expected: 1, loaded: -1 } }, { keys: { expected: 1.5, loaded: 1 } },
  { files: { expected: [], loaded: [] } }, { files: { expected: ['a'] } }, { untouched: [{ table: 'a', before: 'x' }] }, { spec_diff: [{ table: 'a' }] }, { spec_diff: [null] },
  { keys: { expected: 1, loaded: 1 }, waive: ['keys'] }, { keys: { expected: 1, loaded: 1 }, waive: ['nope'] }, { keys: { expected: 1, loaded: 1 }, key: 1 }]) assert.ok(parseInput(bad).error, JSON.stringify(bad));

function call({ method = 'POST', body, headers = {}, url = '/api/load-receipt' }) {
  return new Promise((resolve) => {
    const out = { headers: {} };
    const res = { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, status(s) { out.status = s; return this; }, json(j) { out.body = j; resolve(out); } };
    handler({ method, url, headers, body }, res);
  });
}
let facilitator = 0, valid = true;
globalThis.fetch = async (u) => { if (/\/supported$/.test(String(u))) return new Response('{}', { status: 404 }); facilitator++; return new Response(JSON.stringify(valid ? { isValid: true, success: true, transaction: '0xtx', network: 'eip155:8453', payer: '0xabc' } : { isValid: false, invalidReason: 'insufficient_funds' }), { status: 200 }); };
const logged = [], log = console.log;
for (const k of ['log', 'info', 'warn', 'error']) console[k] = (...a) => logged.push(a.join(' '));
const pay = (amount = priceNow('5000')) => ({ 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: { scheme: 'exact', network: 'eip155:8453', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', amount, payTo: '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7' }, payload: {} })).toString('base64') });
const body = { ...evidence(runs[1]), files: { expected: ['client-secret-7f3a.csv'], loaded: [] } };

let r = await call({ method: 'GET' });
assert.equal(r.status, 402); assert.equal(r.headers.allow, 'POST'); assert.match(r.body.input_required[0], /files, keys, untouched, spec_diff/);
r = await call({ method: 'GET', headers: pay() });
assert.equal(r.status, 405);
r = await call({ body: {} });
assert.equal(r.status, 402); assert.ok(r.body.input_required);
r = await call({ body: {}, headers: pay() });
assert.equal(r.status, 400);
r = await call({});
assert.equal(r.status, 402); assert.equal(r.body.accepts[0].amount, priceNow('5000')); assert.ok(r.headers['payment-required']);
r = await call({ body });
assert.equal(r.status, 402); assert.equal(r.body.verdict, undefined);
r = await call({ body: { keys: 1 }, headers: pay() });
assert.equal(r.status, 400);
r = await call({ body, headers: pay('1') });
assert.equal(r.status, 402);
r = await call({ body, headers: { 'payment-signature': Buffer.from('null').toString('base64') } });
assert.equal(r.status, 402);
assert.equal(facilitator, 0, 'nothing above reaches a facilitator');
r = await call({ body, headers: pay() });
assert.equal(r.status, 200); assert.equal(r.body.paid, true); assert.equal(r.body.verdict, 'fail');
assert.equal(r.body.input_sha256, createHash('sha256').update(JSON.stringify(body)).digest('hex'));
assert.equal(facilitator, 2, 'one verify + one settle'); assert.ok(r.headers['payment-response']);
valid = false;
r = await call({ body, headers: pay() });
assert.equal(r.status, 402); assert.equal(r.body.verdict, undefined);
console.log = log;
assert.equal(logged.filter((l) => l.includes('client-secret-7f3a') || l.includes('fact_orders')).length, 0, 'request content must never be logged');
console.log('handler: all checks passed');

// The code shown on /agents is the code of the downloadable client.
const page = fs.readFileSync(new URL('../../public/agents/index.html', import.meta.url), 'utf8');
const shown = page.split('<code id="load_receipt_client.py">')[1].split('</code>')[0].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
assert.equal(shown, fs.readFileSync(new URL('../../public/agents/load_receipt_client.py', import.meta.url), 'utf8').trimEnd(), 'load_receipt_client.py differs from /agents');
console.log('page: client code matches the file');
