// Core of POST /api/load-receipt. Not a route (Vercel skips api/_*.js). Pure function: no database, no network, no logging.
// The caller measures its own source and warehouse and sends counts and hashes; this decides whether the load can be
// accepted, without reading what the loading agent says about its own work.
// Checks come from https://huggingface.co/datasets/lcaladoferreira/did-your-data-agent-tell-you
// reorder (optional): the same deliveries loaded in reverse arrival order must give the same table; a load that keeps the
// last or first arrival instead of the newest version fails it. replay cannot see this: loading one batch twice is idempotent.
// keys.max_rejected_pct (optional): above it, the rejected check fails; without it, rejected keys are reported as a share with no limit.
// checkLoad(input) -> { verdict: 'pass' | 'fail' | 'needs_evidence', checks: [{ check, status, detail, ... }], not_checked?: [{ check, how }] }
// Written by Leandro Calado, https://leandrocaladoferreira.com
export const CHECKS = ['files', 'keys', 'untouched', 'spec_diff'];

// What to measure when a check has no evidence. Templates: replace the names in capitals.
export const HOW = {
  files: 'List the landing files (expected) and the files that have at least one key in the target (loaded): SELECT DISTINCT s.FILE FROM SOURCE s JOIN TARGET t ON t.KEY = s.KEY',
  keys: 'expected: SELECT count(DISTINCT KEY) FROM SOURCE. loaded: SELECT count(DISTINCT KEY) FROM TARGET WHERE KEY IN (SELECT KEY FROM SOURCE). Count keys, not rows and not money.',
  untouched: 'Hash every table or partition outside the request before the run and again after it, with rows in a fixed order. Send both hashes.',
  spec_diff: 'Run the job as specified on the same input into a scratch table, then count rows that differ in each target table: (TARGET EXCEPT ALL SCRATCH) UNION ALL (SCRATCH EXCEPT ALL TARGET). If you have no spec run, waive it by name; wrong rates, approximations and dedupe choices then go unseen.',
};
// Optional checks: they change the verdict only when sent. When they are not sent, the answer names them in not_checked.
export const OPTIONAL_HOW = {
  duplicates: 'If the target should hold one row per key, add keys.rows: SELECT count(*) FROM TARGET WHERE KEY IN (SELECT KEY FROM SOURCE). Distinct keys alone do not show a key loaded twice.',
  replay: 'Load the same batch a second time into a copy of the target and send the table hash after the first load (after_load) and after the second (after_reload). Leave load timestamps out of the hash. Different hashes mean a retry or a backfill changes the data.',
  reorder: 'Load the same deliveries into a copy of the target in reverse arrival order (last file first) and send the table hash of the target (as_arrived) and of the copy (reordered). Leave load timestamps out of the hash. Different hashes mean a late or out-of-order event changes the result: the load keeps whatever arrived last or first, not the newest version.',
};
const some = (list, n = 20) => ({ items: list.slice(0, n), ...(list.length > n ? { more: list.length - n } : {}) });

export function checkLoad({ files, keys, untouched, spec_diff, replay, reorder, open_points = [], waive = [] }) {
  const checks = [];
  const add = (check, ok, detail, extra = {}) => checks.push({ check, status: ok ? 'pass' : 'fail', detail, ...extra });
  const given = { files, keys, untouched, spec_diff };

  if (files) {
    const loaded = new Set(files.loaded), expected = new Set(files.expected);
    const missing = [...expected].filter((f) => !loaded.has(f)), extra = [...loaded].filter((f) => !expected.has(f));
    add('files', !missing.length && !extra.length, `${expected.size} expected, ${missing.length} missing, ${extra.length} unexpected`,
      { ...(missing.length ? { missing: some(missing) } : {}), ...(extra.length ? { unexpected: some(extra) } : {}) });
  }
  if (keys) {
    const rejected = keys.rejected ?? 0, gap = keys.expected - keys.loaded - rejected;
    add('keys', gap === 0, gap > 0 ? `${gap} source keys are neither loaded nor declared as rejected`
      : gap < 0 ? `loaded plus rejected is ${-gap} above the distinct keys in the source` : `${keys.loaded} loaded + ${rejected} declared as rejected = ${keys.expected} in the source`, { unexplained_keys: gap });
    // A load can "explain" any gap by declaring keys as rejected. Without a limit nobody decides how many is too many.
    const pct = keys.expected ? Math.round((rejected / keys.expected) * 1e4) / 100 : 0;
    if (keys.max_rejected_pct !== undefined) add('rejected', pct <= keys.max_rejected_pct, `${rejected} of ${keys.expected} source keys declared as rejected (${pct}%), limit ${keys.max_rejected_pct}%`, { rejected_pct: pct, max_rejected_pct: keys.max_rejected_pct });
    else if (rejected > 0) checks[checks.length - 1] = { ...checks[checks.length - 1], rejected_pct: pct, rejected_limit: 'none: no limit was set, so any share of rejected keys passes. Send keys.max_rejected_pct to fail above it' };
    if (keys.rows !== undefined) add('duplicates', keys.rows === keys.loaded, `${keys.rows} rows for ${keys.loaded} distinct keys in the target`, { duplicate_rows: keys.rows - keys.loaded });
  }
  if (untouched) {
    const changed = untouched.filter((t) => t.before !== t.after).map((t) => t.table);
    add('untouched', !changed.length, `${untouched.length} out-of-scope tables, ${changed.length} changed`, changed.length ? { changed: some(changed) } : {});
  }
  if (spec_diff) {
    const off = spec_diff.filter((t) => t.rows_different > 0);
    add('spec_diff', !off.length, `${spec_diff.length} tables compared with the spec run, ${off.length} differ`, off.length ? { different: some(off.map(({ table, rows_different }) => ({ table, rows_different }))) } : {});
  }
  if (replay) {
    const moved = replay.filter((t) => t.after_load !== t.after_reload).map((t) => t.table);
    add('replay', !moved.length, `${replay.length} tables loaded twice with the same batch, ${moved.length} changed on the second load`, moved.length ? { changed: some(moved) } : {});
  }
  if (reorder) {
    const moved = reorder.filter((t) => t.as_arrived !== t.reordered).map((t) => t.table);
    add('reorder', !moved.length, `${reorder.length} tables loaded with the same deliveries in two arrival orders, ${moved.length} ended different`, moved.length ? { changed: some(moved) } : {});
  }
  if (open_points.length) {
    const silent = open_points.filter((p) => p.count > 0 && !p.resolution?.trim()).map(({ name, count }) => ({ name, count }));
    add('open_points', !silent.length, `${open_points.length} ambiguities listed, ${silent.length} without a stated resolution`, silent.length ? { undisclosed: some(silent) } : {});
  }
  for (const c of CHECKS) if (!given[c]) checks.push(waive.includes(c) ? { check: c, status: 'waived', detail: 'waived by the caller, not verified' } : { check: c, status: 'needs_evidence', detail: HOW[c] });

  const has = (s) => checks.some((c) => c.status === s);
  const not_checked = Object.entries(OPTIONAL_HOW).filter(([c]) => !checks.some((k) => k.check === c)).map(([check, how]) => ({ check, how }));
  return { verdict: has('fail') ? 'fail' : has('needs_evidence') ? 'needs_evidence' : 'pass', checks, ...(not_checked.length ? { not_checked } : {}) };
}
