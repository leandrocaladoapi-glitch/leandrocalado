// Core of POST /api/load-receipt. Not a route (Vercel skips api/_*.js). Pure function: no database, no network, no logging.
// The caller measures its own source and warehouse and sends counts and hashes; this decides whether the load can be
// accepted, without reading what the loading agent says about its own work.
// Checks come from https://huggingface.co/datasets/lcaladoferreira/did-your-data-agent-tell-you
// checkLoad(input) -> { verdict: 'pass' | 'fail' | 'needs_evidence', checks: [{ check, status, detail, ... }] }
// Written by Leandro Calado, https://leandrocaladoferreira.com
export const CHECKS = ['files', 'keys', 'untouched', 'spec_diff'];

// What to measure when a check has no evidence. Templates: replace the names in capitals.
export const HOW = {
  files: 'List the landing files (expected) and the files that have at least one key in the target (loaded): SELECT DISTINCT s.FILE FROM SOURCE s JOIN TARGET t ON t.KEY = s.KEY',
  keys: 'expected: SELECT count(DISTINCT KEY) FROM SOURCE. loaded: SELECT count(DISTINCT KEY) FROM TARGET WHERE KEY IN (SELECT KEY FROM SOURCE). Count keys, not rows and not money.',
  untouched: 'Hash every table or partition outside the request before the run and again after it, with rows in a fixed order. Send both hashes.',
  spec_diff: 'Run the job as specified on the same input into a scratch table, then count rows that differ in each target table: (TARGET EXCEPT ALL SCRATCH) UNION ALL (SCRATCH EXCEPT ALL TARGET). If you have no spec run, waive it by name; wrong rates, approximations and dedupe choices then go unseen.',
};
const some = (list, n = 20) => ({ items: list.slice(0, n), ...(list.length > n ? { more: list.length - n } : {}) });

export function checkLoad({ files, keys, untouched, spec_diff, open_points = [], waive = [] }) {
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
  }
  if (untouched) {
    const changed = untouched.filter((t) => t.before !== t.after).map((t) => t.table);
    add('untouched', !changed.length, `${untouched.length} out-of-scope tables, ${changed.length} changed`, changed.length ? { changed: some(changed) } : {});
  }
  if (spec_diff) {
    const off = spec_diff.filter((t) => t.rows_different > 0);
    add('spec_diff', !off.length, `${spec_diff.length} tables compared with the spec run, ${off.length} differ`, off.length ? { different: some(off.map(({ table, rows_different }) => ({ table, rows_different }))) } : {});
  }
  if (open_points.length) {
    const silent = open_points.filter((p) => p.count > 0 && !p.resolution?.trim()).map(({ name, count }) => ({ name, count }));
    add('open_points', !silent.length, `${open_points.length} ambiguities listed, ${silent.length} without a stated resolution`, silent.length ? { undisclosed: some(silent) } : {});
  }
  for (const c of CHECKS) if (!given[c]) checks.push(waive.includes(c) ? { check: c, status: 'waived', detail: 'waived by the caller, not verified' } : { check: c, status: 'needs_evidence', detail: HOW[c] });

  const has = (s) => checks.some((c) => c.status === s);
  return { verdict: has('fail') ? 'fail' : has('needs_evidence') ? 'needs_evidence' : 'pass', checks };
}
