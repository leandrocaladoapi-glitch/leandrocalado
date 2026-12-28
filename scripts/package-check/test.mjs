// node scripts/package-check/test.mjs          mocked sources: verdicts, upgrade path, and what is never charged
// node scripts/package-check/test.mjs --live   the same core against OSV.dev and deps.dev
import assert from 'node:assert/strict';
import { parsePackages, checkPackages, compare } from '../../api/_package-check.js';
import handler from '../../api/package-check.js';
import { priceNow, usdOf } from '../../api/_x402.js';

if (process.argv.includes('--live')) {
  const { input } = parsePackages('npm:lodash@4.17.20,pypi:requests,pypi:django@3.2.0,npm:@modelcontextprotocol/sdk,go:golang.org/x/net@v0.1.0,cargo:serde,maven:org.apache.logging.log4j:log4j-core@2.14.1,nuget:Newtonsoft.Json@12.0.1,rubygems:rack@2.0.1,pypi:this-package-does-not-exist-xyz-123');
  const t = Date.now(), r = await checkPackages(input);
  console.log(JSON.stringify({ ms: Date.now() - t, delivered: r.delivered, summary: r.body.summary, results: r.body.results.map(({ advisories, ...x }) => ({ ...x, first: advisories?.[0] })) }, null, 1));
  process.exit(0);
}
console.log = () => {};
assert.deepEqual(parsePackages('npm:@scope/a@1.0.0, PyPI:My_Pkg').input, [{ ecosystem: 'npm', name: '@scope/a', version: '1.0.0' }, { ecosystem: 'pypi', name: 'my-pkg', version: null }]);
assert.equal(parsePackages('maven:org.x:core@2.1').input[0].name, 'org.x:core');
for (const bad of ['', 'lodash', 'conda:x', 'npm:', 'npm:a b', '__proto__:x', Array(21).fill('npm:a').join()]) assert.ok(parsePackages(bad).error, bad);
assert.equal(compare('4.9.0', '4.17.21'), -1); assert.equal(compare('v1.2', '1.2.0'), 0); assert.equal(compare('1.0-rc1', '1.0'), null);

let osvDown = false, settles = 0;
const adv = (id, name, fixed, extra = {}) => ({ id, aliases: [], affected: [{ package: { ecosystem: 'npm', name }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, ...fixed.map((f) => ({ fixed: f }))] }] }], ...extra });
const DB = { 'bad@1.0.0': [adv('GHSA-a', 'bad', ['1.1.0'], { aliases: ['CVE-1'] }), adv('PYSEC-a', 'bad', ['1.1.0'], { aliases: ['CVE-1'] }), adv('GHSA-w', 'bad', ['9.0.0'], { withdrawn: 'x' })], 'bad@1.1.0': [adv('GHSA-b', 'bad', ['1.2.0'])], 'nofix@1.0.0': [adv('GHSA-c', 'nofix', [])], 'evil@1.0.0': [adv('MAL-1', 'evil', [])] };
globalThis.fetch = async (url, o = {}) => {
  const j = (b, s = 200) => ({ ok: s === 200, status: s, json: async () => b });
  if (/\/verify$/.test(url)) return j({ isValid: true });
  if (/\/settle$/.test(url)) { settles++; return j({ success: true, transaction: '0xtx' }); }
  if (/osv\.dev/.test(url)) { if (osvDown) return j({}, 500); const b = JSON.parse(o.body); return j({ vulns: DB[`${b.package.name}@${b.version}`] || [] }); }
  const m = url.match(/packages\/([^/]+)(?:\/versions\/(.+))?$/);
  if (!['bad', 'good', 'nofix'].includes(m[1])) return j({}, 404);
  return m[2] ? j({ licenses: ['MIT'], isDeprecated: false }) : j({ versions: [{ versionKey: { version: '1.0.0' }, isDefault: true }] });
};
const { body } = await checkPackages(parsePackages('npm:bad@1.0.0,npm:good,npm:nofix@1.0.0,npm:evil@1.0.0,npm:invented').input);
assert.deepEqual(body.results.map((r) => r.verdict), ['vulnerable', 'ok', 'vulnerable', 'malicious', 'not_found']);
assert.equal(body.results[0].advisory_count, 1, 'one flaw under two ids is one row, withdrawn is dropped');
assert.equal(body.results[0].upgrade_to, '1.2.0', '1.1.0 is itself vulnerable');
assert.equal(body.results[2].upgrade_to, null);

const call = async (url, headers = {}) => { const out = {}; const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.json = b; return res; } }; await handler({ method: 'GET', url, headers }, res); return out; };
const terms = await call('/api/package-check');
assert.equal(terms.status, 402); assert.ok(terms.json.input_required); assert.equal(terms.json.accepts[0].amount, priceNow('2000'));
const pay = { 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: terms.json.accepts[0], payload: {} })).toString('base64') };
assert.equal((await call('/api/package-check?packages=lodash', pay)).status, 400);
assert.equal((await call('/api/package-check', pay)).status, 400);
assert.equal(settles, 0);
const paid = await call('/api/package-check?packages=npm:good', pay);
assert.equal(paid.status, 200); assert.equal(paid.json.paid, true); assert.equal(settles, 1);
osvDown = true;
assert.equal((await call('/api/package-check?packages=npm:good', pay)).status, 502);
assert.equal(settles, 1, 'a failed lookup is not charged');
process.stdout.write('package-check: ok\n');
