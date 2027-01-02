// Core of /api/uptime-check, /api/name-check and /api/exchange-rate. Not a route.
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { checkUrl, lookup } from './_web-read.js';

const UA = 'Mozilla/5.0 (compatible; LeandroCaladoUptime/1.0; +https://leandrocaladoferreira.com/agents#uptime-check)';

// ---------- uptime ----------
export function parseUptime(value) {
  const v = value.trim();
  if (!v) return { error: 'url is empty' };
  if (/\s/.test(v)) return { error: 'url takes one address per call' };
  const c = checkUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`);
  return c.error ? c : { input: c.url.href };
}
// Optional ?timeout_ms= and ?method=, under the names other uptime APIs use. A longer wait than MAX_WAIT is cut to it: the paid call itself has 30 s.
export const MAX_WAIT = 15000;
export function parseUptimeCall(value, q = new URLSearchParams()) {
  const u = parseUptime(value), wait = q.get('timeout_ms') || '', method = (q.get('method') || 'GET').toUpperCase();
  if (u.error) return u;
  if (wait && (!/^\d{1,6}$/.test(wait) || Number(wait) < 500)) return { error: `timeout_ms is a whole number from 500 to ${MAX_WAIT}` };
  if (method !== 'GET' && method !== 'HEAD') return { error: 'method is GET or HEAD' };
  return { input: { href: u.input, method, budget: Math.min(Number(wait || 10000), MAX_WAIT) } };
}
// One request; the body is not downloaded. Every address connected to must be public (same lookup as web-read).
// Node gives each address of a name 250 ms before it moves on, which cuts off healthy servers far away; here it is 3 s.
// `net` is only for scripts/web-checks/real-servers.mjs, which points names at servers on this machine.
export function head(url, left, { cookie, ...net } = {}) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now(); let tls = null, dnsMs = null, connectMs = null;
    const done = (f, x) => { clearTimeout(timer); f(x); req.destroy(); };
    // How far the request got before it failed.
    const failed = (e) => done(reject, Object.assign(e, { stage: connectMs === null ? (dnsMs === null && !isIP(url.hostname.replace(/^\[|\]$/g, '')) ? 'dns' : 'connect') : url.protocol === 'https:' && !tls ? 'tls' : 'response' }));
    const req = (url.protocol === 'https:' ? https : http).get(url, { lookup, autoSelectFamilyAttemptTimeout: 3000, agent: false, rejectUnauthorized: false, headers: { 'user-agent': UA, accept: '*/*', ...(cookie ? { cookie } : {}) }, ...net }, (res) => {
      done(resolve, { status: res.statusCode, headers: res.headers, tls, dnsMs, connectMs, ms: Math.round(performance.now() - t0) });
    });
    const timer = setTimeout(() => failed(Object.assign(new Error('timed out'), { code: 'TIMEOUT' })), left);
    req.on('socket', (s) => {
      s.once('lookup', (e) => { if (e) return; dnsMs = Math.round(performance.now() - t0); });
      s.once('connect', () => { connectMs = Math.round(performance.now() - t0); });
      s.once('secureConnect', () => {
        const c = s.getPeerCertificate(), to = Date.parse(c?.valid_to);
        tls = { valid: s.authorized, ...(s.authorized ? {} : { problem: String(s.authorizationError || 'not trusted') }), protocol: s.getProtocol(), issuer: c?.issuer?.O || c?.issuer?.CN || null, expires_at: Number.isFinite(to) ? new Date(to).toISOString() : null, days_left: Number.isFinite(to) ? Math.floor((to - Date.now()) / 864e5) : null };
      });
    });
    req.on('error', failed);
  });
}
const REASONS = [[/not public/, 'private_address'], [/ENOTFOUND|ENODATA/, 'dns_not_found'], [/EAI_AGAIN|ESERVFAIL/, 'dns_error'], [/ECONNREFUSED/, 'connection_refused'], [/ECONNRESET|EPIPE|socket hang up/, 'connection_reset'], [/TIMEOUT|timed out|ETIMEDOUT/, 'timeout'], [/EHOSTUNREACH|ENETUNREACH/, 'unreachable'], [/SSL|TLS|EPROTO|CERT/, 'tls_error'], [/HPE_/, 'invalid_response']];
// One failed connection is not proof that a site is down: in 200 real sites checked from two machines, 4 failed on one and answered on
// the other. So these failures are checked once more, and `attempts` says how many checks were made. Both fit in TOTAL_WAIT.
const ONCE_MORE = new Set(['timeout', 'connection_reset', 'unreachable', 'dns_error']), TOTAL_WAIT = 22000;
export async function uptime(href, { pause = 1000, budget = 10000, ...o } = {}) {
  const t0 = Date.now(), first = await once(href, { ...o, budget });
  if (!ONCE_MORE.has(first.body.reason)) return first;
  await new Promise((r) => { setTimeout(r, pause); });
  const second = await once(href, { ...o, budget: Math.min(budget, TOTAL_WAIT - (Date.now() - t0)) });
  return second.delivered ? { ...second, body: { ...second.body, attempts: 2, first_attempt: { reason: first.body.reason, stage: first.body.stage || null } } } : first;
}
// Cookies set by a redirect go back to the same host only, as a browser does; some sites redirect forever without them.
function keepCookies(jar, url, set) {
  for (const line of [].concat(set || []).slice(0, 20)) {
    const pair = String(line).split(';')[0].trim(), at = pair.indexOf('=');
    if (at > 0 && pair.length < 4096) (jar[url.host] ||= new Map()).set(pair.slice(0, at), pair);
  }
}
async function once(href, { get = head, budget, method = 'GET' }) {
  const jar = {}, deadline = Date.now() + budget, redirects = [], checked_at = new Date().toISOString();
  let url = new URL(href), r;
  try {
    for (;;) {
      const cookie = jar[url.host] && [...jar[url.host].values()].join('; ');
      r = await get(url, Math.max(1, deadline - Date.now()), { ...(method === 'GET' ? {} : { method }), ...(cookie ? { cookie } : {}) });
      keepCookies(jar, url, r.headers['set-cookie']);
      if (![301, 302, 303, 307, 308].includes(r.status) || !r.headers.location) break;
      if (redirects.length === 5) return { delivered: true, body: { url: href, up: false, reason: 'too_many_redirects', status: r.status, redirects, checked_at } };
      const next = checkUrl(new URL(r.headers.location, url).href);
      redirects.push({ status: r.status, to: next.error ? null : next.url.href });
      if (next.error) return { delivered: true, body: { url: href, up: false, reason: 'redirect_refused', status: r.status, redirects, checked_at } };
      url = next.url;
    }
  } catch (e) {
    const text = `${e.code || ''} ${e.message || ''}`, reason = REASONS.find(([re]) => re.test(text))?.[1] || 'request_failed';
    // A name that points inside a private network is refused, not reported and not charged.
    if (reason === 'private_address') return { delivered: false, body: { reason } };
    return { delivered: true, body: { url: href, up: false, reason, ...(e.stage ? { stage: e.stage } : {}), status: null, final_url: url.href, redirects, checked_at } };
  }
  const h = (k) => (r.headers[k] ? String(r.headers[k]).slice(0, 200) : null);
  // Up: the server answered and did not say it is broken. 401, 403 and 404 come from a working server; `ok` is the strict 2xx test.
  const badTls = r.tls && !r.tls.valid;
  return { delivered: true, body: { url: href, up: r.status < 500 && !badTls, ok: r.status >= 200 && r.status < 300 && !badTls, ...(badTls ? { reason: 'invalid_certificate' } : r.status >= 500 ? { reason: 'server_error' } : {}), status: r.status, latency_ms: r.ms, dns_ms: r.dnsMs, connect_ms: r.connectMs, final_url: url.href, redirects, tls: r.tls, server: h('server'), content_type: h('content-type'), checked_at } };
}

// ---------- company name ----------
const RDAP = { com: 'https://rdap.verisign.com/com/v1/', net: 'https://rdap.verisign.com/net/v1/', org: 'https://rdap.publicinterestregistry.org/rdap/', ai: 'https://rdap.identitydigital.services/rdap/', dev: 'https://pubapi.registry.google/rdap/', app: 'https://pubapi.registry.google/rdap/', xyz: 'https://rdap.centralnic.com/xyz/' };
const TLDS = ['com', 'io', 'ai', 'co', 'dev', 'app', 'xyz', 'net', 'org'];
const SUFFIX = /\b(incorporated|inc|llc|ltd|limited|corp|corporation|gmbh|co)\b\.?$/;
export function parseName(value) {
  const words = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const base = words.replace(SUFFIX, '').trim() || words, slug = base.replace(/ /g, ''), dashed = base.replace(/ /g, '-');
  if (slug.length < 2 || slug.length > 40) return { error: 'company_name needs 2 to 40 letters or digits' };
  return { input: { name: value.trim().slice(0, 100), slug, dashed } };
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('timed out')), ms).unref?.(); })]);
// registered: the name has DNS or the registry has a record. available: the registry says there is none.
// likely_available: no DNS, and no registry answer to confirm it. unknown: neither could be read.
async function domain(name, tld, io) {
  const d = `${name}.${tld}`;
  let inDns = null;
  try { inDns = (await withTimeout(io.ns(d), 4000)).length > 0; } catch (e) { if (/ENOTFOUND|ENODATA/.test(e.code || '')) inDns = false; }
  if (inDns) return { domain: d, status: 'registered' };
  if (RDAP[tld]) {
    try {
      const r = await io.fetch(`${RDAP[tld]}domain/${d}`, { method: 'GET', headers: { accept: 'application/rdap+json', 'user-agent': UA }, signal: AbortSignal.timeout(5000) });
      if (r.status === 200) return { domain: d, status: 'registered' };
      if (r.status === 404) return { domain: d, status: 'available' };
    } catch { /* no answer from the registry */ }
  }
  return { domain: d, status: inDns === false ? 'likely_available' : 'unknown' };
}
async function handle(site, name, url, io) {
  try {
    const r = await io.fetch(url, { method: 'HEAD', headers: { 'user-agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(5000) });
    return { site, name, status: r.status === 200 ? 'taken' : r.status === 404 ? 'free' : 'unknown' };
  } catch { return { site, name, status: 'unknown' }; }
}
// A name the registry holds back has no record either, so RDAP answers 404 and it looks free. Two published rules are
// flagged: ICANN's gTLD registry agreement (Specification 5) withholds NIC, WWW, RDDS and WHOIS at the second level of
// new gTLDs (.dev, .app and .xyz here), and the same specification withholds two-character names unless released.
// Other registries keep two-character names back or sell them by separate rules, so those are flagged everywhere.
const SPEC5_TLDS = new Set(['dev', 'app', 'xyz']), SPEC5 = new Set(['nic', 'www', 'rdds', 'whois']);
export function reservedReason(label, tld) {
  if (SPEC5_TLDS.has(tld) && SPEC5.has(label)) return 'registry_operations_name';
  if (label.length === 2) return 'two_character_name';
  return null;
}
const free = (d) => d.status === 'available' || d.status === 'likely_available';
export async function nameCheck({ name, slug, dashed }, io = { ns: (d) => dns.resolveNs(d), fetch: (...a) => fetch(...a) }) {
  const list = [...TLDS.map((t) => [slug, t]), ...(dashed !== slug ? [[dashed, 'com']] : []), [`get${slug}`, 'com'], [`try${slug}`, 'com'], [`${slug}hq`, 'com']];
  const [domains, handles] = await Promise.all([
    Promise.all(list.map(async ([n, t]) => { const d = await domain(n, t, io), why = free(d) && reservedReason(n, t); return why ? { ...d, may_be_reserved: true, reserved_reason: why } : d; })),
    Promise.all([handle('github', dashed, `https://github.com/${dashed}`, io), handle('npm', dashed, `https://registry.npmjs.org/${dashed}`, io), handle('pypi', dashed, `https://pypi.org/pypi/${dashed}/json`, io)]),
  ]);
  const read = domains.filter((d) => d.status !== 'unknown').length;
  return { delivered: read >= domains.length / 2, body: { company_name: name, slug, domains, handles, first_free: domains.find((d) => d.status === 'available' && !d.may_be_reserved)?.domain || domains.find((d) => d.status === 'likely_available' && !d.may_be_reserved)?.domain || null, checked_at: new Date().toISOString(),
    note: 'available means the registry has no record right now. A name the registry has reserved or blocked has no record either, so it can show as available: may_be_reserved marks the ones that match a published reservation rule, and first_free skips them. Only a registrar can confirm the sale, and it may ask a premium price. likely_available was not confirmed by the registry. This is not a trademark search.' } };
}

// ---------- exchange rate ----------
const ECB = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
export function parsePairs(value) {
  const parts = value.toUpperCase().split(',').map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return { error: 'pair is empty' };
  if (parts.length > 20) return { error: `pair takes up to 20 pairs, got ${parts.length}` };
  const input = [];
  for (const p of parts) {
    const m = p.match(/^([A-Z]{3})[-/_: ]?([A-Z]{3})$/);
    if (!m) return { error: `"${p.slice(0, 20)}" is not a pair like USD-EUR` };
    input.push([m[1], m[2]]);
  }
  return { input };
}
// ?from=USD&to=EUR, the names other rate APIs use, is one pair.
export const readPair = (q) => q.get('pair') || (q.get('from') || q.get('to') ? `${(q.get('from') || '').trim()}-${(q.get('to') || '').trim()}` : '');
export function parsePairsCall(value, q = new URLSearchParams()) {
  const one = !q.get('pair') && Boolean(q.get('from') || q.get('to'));
  if (one && !(q.get('from') && q.get('to'))) return { error: 'from and to go together, e.g. from=USD&to=EUR' };
  const p = parsePairs(value);
  if (p.error) return p;
  return one && p.input.length > 1 ? { error: 'from and to take one code each; for several pairs use pair=USD-EUR,GBP-JPY' } : { input: { pairs: p.input, one } };
}
export function parseEcb(xml) {
  const date = xml.match(/time=['"](\d{4}-\d\d-\d\d)['"]/)?.[1], rates = { EUR: 1 };
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) rates[m[1]] = Number(m[2]);
  if (!date || Object.keys(rates).length < 20) throw new Error('rates file not understood');
  return { date, rates };
}
let kept = null;
async function ecb(io, now) {
  if (kept && now - kept.at < 15 * 60e3) return kept.data;
  try {
    const r = await io.fetch(ECB, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`source answered ${r.status}`);
    kept = { at: now, data: parseEcb(await r.text()) };
  } catch (e) { if (!kept || now - kept.at > 24 * 3600e3) throw e; }
  return kept.data;
}
const sig = (n) => Number(n.toPrecision(7));
export async function exchange(pairs, io = { fetch: (...a) => fetch(...a) }, now = Date.now()) {
  const { date, rates } = await ecb(io, now);
  const results = pairs.map(([from, to]) => {
    const bad = [from, to].find((c) => !rates[c]);
    return bad ? { from, to, ok: false, error: `${bad} is not in the ECB list` } : { from, to, ok: true, rate: sig(rates[to] / rates[from]), inverse: sig(rates[from] / rates[to]) };
  });
  return { delivered: results.some((r) => r.ok), body: { date, results, currencies: Object.keys(rates).sort(), source: 'European Central Bank euro reference rates, free at https://www.ecb.europa.eu/. Pairs without EUR are calculated from them.', note: 'One rate per working day, published around 16:00 CET, for information only: not a price anyone will trade at.' } };
}
