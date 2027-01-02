// GET /api/package-check?packages=npm:lodash@4.17.20,pypi:requests — one paid call for up to 20 packages. Core in _package-check.js.
import { paidGet } from './_sell.js';
import { parsePackages, checkPackages } from './_package-check.js';

export const DESCRIPTION = 'Dependency security check: find npm and PyPI package vulnerabilities before install, up to 20 packages in one call. GET ?packages=npm:lodash@4.17.20,pypi:requests. Per package: ok, vulnerable, malicious or not_found (catches invented names), CVEs with severity, a rechecked version to upgrade to, latest version, license and deprecation. npm, PyPI, Go, Cargo, Maven, NuGet, RubyGems. Live OSV.dev and deps.dev data. US$0.001 per call, not per package, in USDC on Base. If a lookup fails, no charge.';
export const PARAM = { type: 'string', description: 'Up to 20 comma-separated packages as ecosystem:name@version (version optional), e.g. npm:lodash@4.17.20,pypi:requests' };
export default paidGet({
  service: 'package-check', name: 'npm and PyPI Package Check', amount: '1000', launchPrice: true, description: DESCRIPTION, param: 'packages', paramSchema: PARAM,
  tags: ['npm vulnerability check', 'pypi security check', 'dependency security', 'package vulnerabilities', 'cve'], example: 'npm:lodash@4.17.20,pypi:requests',
  exampleOut: { paid: true, summary: { checked: 1, ok: 0, vulnerable: 1, malicious: 0, not_found: 0, unknown: 0 }, results: [{ package: 'npm:lodash', checked_version: '4.17.20', verdict: 'vulnerable', upgrade_to: '4.17.21', licenses: ['MIT'], advisories: [{ id: 'GHSA-35jh-r3h4-6jhm', cve: 'CVE-2021-23337', severity: 'HIGH', fixed_in: '4.17.21' }] }] },
  parse: parsePackages, run: checkPackages,
});
