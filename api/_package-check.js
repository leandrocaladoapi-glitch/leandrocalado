// Core of GET /api/package-check. Not a route. Data: OSV.dev (vulnerabilities and OpenSSF malicious packages) and deps.dev (versions, licenses).
const ECO = { npm: ['npm', 'npm'], pypi: ['PyPI', 'pypi'], go: ['Go', 'go'], cargo: ['crates.io', 'cargo'], maven: ['Maven', 'maven'], nuget: ['NuGet', 'nuget'], rubygems: ['RubyGems', 'rubygems'] };
export const MAX = 20;

// "npm:react@18.2.0, pypi:requests, npm:@scope/name@1.0.0, maven:group:artifact@1.0"
export function parsePackages(value) {
  const parts = value.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return { error: 'packages is empty' };
  if (parts.length > MAX) return { error: `packages takes up to ${MAX} items, got ${parts.length}` };
  const input = [];
  for (const p of parts) {
    const colon = p.indexOf(':');
    const eco = p.slice(0, colon).toLowerCase(), rest = p.slice(colon + 1);
    if (colon < 1 || !Object.hasOwn(ECO, eco)) return { error: `"${p.slice(0, 80)}" must start with one of ${Object.keys(ECO).map((e) => e + ':').join(' ')}` };
    const at = rest.lastIndexOf('@');
    let name = at > 0 ? rest.slice(0, at) : rest;
    const version = at > 0 ? rest.slice(at + 1) : null;
    if (!/^[\w@./:~+-]{1,200}$/.test(name) || (version !== null && !/^[\w.+!~-]{1,100}$/.test(version))) return { error: `"${p.slice(0, 80)}" is not a valid package, use ecosystem:name@version` };
    if (eco === 'pypi') name = name.toLowerCase().replace(/[-_.]+/g, '-');
    input.push({ ecosystem: eco, name, version });
  }
  return { input };
}

async function getJson(url, body) {
  const r = await fetch(url, { ...(body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}), signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Numeric comparison of dotted versions; null when either side is not plain numbers.
export function compare(a, b) {
  const n = (v) => /^v?\d+(\.\d+)*$/.test(v) ? v.replace(/^v/, '').split('.').map(Number) : null;
  const x = n(a), y = n(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
}

// The release that closes this advisory for this version: the first fix above it, inside the affected package only.
function fixFor(v, eco, name, version) {
  const fixes = (v.affected || []).filter((a) => a.package?.ecosystem === eco && a.package?.name?.toLowerCase() === name.toLowerCase())
    .flatMap((a) => (a.ranges || []).filter((r) => r.type !== 'GIT').flatMap((r) => (r.events || []).map((e) => e.fixed).filter(Boolean)));
  const above = [...new Set(fixes)].filter((f) => compare(f, version) === 1).sort((a, b) => compare(a, b));
  return above[0] || null;
}

const highest = (list) => (list.length && list.every(Boolean) ? list.reduce((a, b) => (compare(a, b) === -1 ? b : a)) : null);

async function osv(eco, name, version) {
  const vulns = []; let token;
  do {
    const r = await getJson('https://api.osv.dev/v1/query', { package: { ecosystem: eco, name }, ...(version ? { version } : {}), ...(token ? { page_token: token } : {}) });
    vulns.push(...(r?.vulns || [])); token = r?.next_page_token;
  } while (token);
  return vulns.filter((x) => !x.withdrawn);
}

async function checkOne({ ecosystem, name, version }) {
  const [osvEco, depsEco] = ECO[ecosystem];
  const base = `https://api.deps.dev/v3/systems/${depsEco}/packages/${encodeURIComponent(name)}`;
  const out = { package: `${ecosystem}:${name}`, requested_version: version };
  let pkg;
  try { pkg = await getJson(base); } catch { pkg = undefined; }
  const latest = pkg?.versions?.find((v) => v.isDefault) || null;
  out.latest_version = latest?.versionKey?.version || null;
  out.latest_published = latest?.publishedAt || null;
  const v = version || out.latest_version;
  out.checked_version = v;
  let vulns = [], info;
  try {
    if (!v && pkg === undefined) throw new Error('no version to check');
    vulns = await osv(osvEco, name, v);
    // With no version to test, old advisories say nothing about today; a malicious listing still does.
    if (!v) vulns = vulns.filter((x) => x.id.startsWith('MAL-'));
  } catch { return { ...out, verdict: 'unknown', reason: 'a data source did not answer' }; }
  if (v) try { info = await getJson(`${base}/versions/${encodeURIComponent(v)}`); } catch { info = undefined; }
  const malicious = vulns.filter((x) => x.id.startsWith('MAL-')).map((x) => x.id);
  // OSV mirrors one flaw under several ids (GHSA, PYSEC): keep one row per flaw.
  const seen = new Map(), advisories = [];
  for (const x of [...vulns].sort((a, b) => Number(b.id.startsWith('GHSA-')) - Number(a.id.startsWith('GHSA-')))) {
    if (x.id.startsWith('MAL-')) continue;
    const ids = [x.id, ...(x.aliases || [])];
    const fixed = v ? fixFor(x, osvEco, name, v) : null;
    const same = ids.map((i) => seen.get(i)).find(Boolean);
    if (same) { same.fixed_in ||= fixed; ids.forEach((i) => seen.set(i, same)); continue; }
    const row = { id: x.id, cve: ids.find((i) => i.startsWith('CVE-')) || null, severity: x.database_specific?.severity || null, summary: (x.summary || x.details || '').slice(0, 200), fixed_in: fixed, url: `https://osv.dev/vulnerability/${x.id}` };
    ids.forEach((i) => seen.set(i, row)); advisories.push(row);
  }
  const known = Boolean(info) || malicious.length > 0 || advisories.length > 0;
  out.licenses = info?.licenses || null;
  out.deprecated = info ? Boolean(info.isDeprecated) : null;
  out.published = info?.publishedAt || null;
  // The lowest fix that covers every advisory, then checked again: a release that is itself vulnerable is never suggested.
  out.upgrade_to = null;
  let next = malicious.length ? null : highest(advisories.map((a) => a.fixed_in));
  for (let i = 0; next && i < 4; i++) {
    let left; try { left = await osv(osvEco, name, next); } catch { break; }
    if (!left.length) { out.upgrade_to = next; break; }
    next = highest(left.map((x) => fixFor(x, osvEco, name, next)));
  }
  if (malicious.length) { out.verdict = 'malicious'; out.reason = 'listed as a malicious package; do not install'; }
  else if (advisories.length) { out.verdict = 'vulnerable'; out.reason = `${advisories.length} known ${advisories.length === 1 ? 'advisory affects' : 'advisories affect'} ${v || 'this package'}`; }
  else if (!known) { out.verdict = pkg === null || info === null ? 'not_found' : 'unknown'; out.reason = out.verdict === 'not_found' ? 'this package or version is not in the registry index; an agent may have made the name up' : 'the version index did not answer'; }
  else { out.verdict = 'ok'; out.reason = 'no known advisory for this version'; }
  return { ...out, malicious_ids: malicious, advisory_count: advisories.length, advisories: advisories.slice(0, 25) };
}

export async function checkPackages(list) {
  const results = await Promise.all(list.map(checkOne));
  const count = (k) => results.filter((r) => r.verdict === k).length;
  const summary = { checked: results.length, ok: count('ok'), vulnerable: count('vulnerable'), malicious: count('malicious'), not_found: count('not_found'), unknown: count('unknown') };
  // A lookup that failed for any package means the caller did not get what was sold.
  return { delivered: summary.unknown === 0, body: { summary, results, checked_at: new Date().toISOString(), sources: 'OSV.dev and deps.dev (CC BY 4.0). Known advisories only: ok is not proof of safety.' } };
}
