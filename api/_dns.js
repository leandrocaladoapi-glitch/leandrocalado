// Core of /api/dns-lookup. Not a route.
// Rule of this file: "there is no record" and "the lookup failed" are never the same answer. No record is [], a failed
// lookup is null plus its reason in `errors`, so an agent cannot read a resolver timeout as "no SPF" or "no MX".
import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';

export const MAX_DOMAINS = 10;
const MAX_RECORDS = 100;
const PRIVATE = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$/;

function one(raw) {
  let v = raw.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) { try { v = new URL(v).hostname; } catch { return null; } }
  if (!v || /[\s/@:?#\\%]/.test(v)) return null;
  const d = domainToASCII(v.replace(/\.$/, '')).toLowerCase();
  // Underscores are allowed: _dmarc.example.com and selector._domainkey.example.com are real names.
  if (!d || d.length > 253 || isIP(d) || !d.includes('.') || PRIVATE.test(d)) return null;
  return d.split('.').every((l) => /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/.test(l)) ? d : null;
}
export function parseDomains(value) {
  const parts = value.split(',').map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return { error: 'domain is empty' };
  if (parts.length > MAX_DOMAINS) return { error: `domain takes up to ${MAX_DOMAINS} names, got ${parts.length}` };
  const input = [];
  for (const p of parts) {
    const d = one(p);
    if (!d) return { error: `"${p.slice(0, 60)}" is not a public domain name like example.com` };
    if (!input.includes(d)) input.push(d);
  }
  return { input };
}

const REASON = { ESERVFAIL: 'servfail', EREFUSED: 'refused', ETIMEOUT: 'timeout', TIMEOUT: 'timeout', ECONNREFUSED: 'resolver_unreachable' };
const TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA'];
const clean = {
  MX: (l) => l.map((r) => ({ priority: r.priority, exchange: r.exchange || '.' })).sort((a, b) => a.priority - b.priority || a.exchange.localeCompare(b.exchange)),
  TXT: (l) => l.map((chunks) => chunks.join('')).sort(),
  SOA: (r) => [r],
  CAA: (l) => l.map(({ critical, ...tag }) => { const [name, val] = Object.entries(tag).find(([k]) => k !== 'type') || ['unknown', null]; return { critical, tag: name, value: val }; }),
};
// { found: [...] } | { found: [], nx: true } | { failed: reason }
export async function query(io, name, type, left) {
  let timer;
  try {
    const out = await Promise.race([io.resolve(name, type), new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('timed out'), { code: 'TIMEOUT' })), left); })]);
    return { found: (clean[type] || ((l) => [...l].sort()))(out) };
  } catch (e) {
    if (e.code === 'ENOTFOUND') return { found: [], nx: true };
    if (e.code === 'ENODATA') return { found: [] };
    return { failed: REASON[e.code] || 'lookup_failed' };
  } finally { clearTimeout(timer); }
}

export function spfOf(txt) {
  const hits = txt.filter((t) => /^v=spf1(\s|$)/i.test(t));
  if (!hits.length) return { present: false };
  if (hits.length > 1) return { present: true, valid: false, problem: 'more than one SPF record', records: hits };
  const all = hits[0].match(/(?:^|\s)([+\-~?]?)all(?:\s|$)/i), redirect = hits[0].match(/\sredirect=(\S+)/i);
  return { present: true, record: hits[0], all: all ? { '-': 'fail', '~': 'softfail', '?': 'neutral' }[all[1]] || 'pass' : null, ...(redirect ? { redirect: redirect[1] } : {}) };
}
// The policy can sit on a parent name, so walk up to the last two labels. A failed step stops the walk: unknown, not absent.
export async function dmarcOf(io, domain, until) {
  const labels = domain.split('.');
  for (let i = 0; i <= Math.min(labels.length - 2, 4); i++) {
    const at = `_dmarc.${labels.slice(i).join('.')}`, r = await query(io, at, 'TXT', Math.max(1, until - Date.now()));
    if (r.failed) return { failed: r.failed };
    const hits = r.found.filter((t) => /^v=DMARC1\s*(;|$)/i.test(t));
    if (hits.length > 1) return { value: { present: true, valid: false, problem: 'more than one DMARC record', found_at: at, records: hits } };
    if (hits.length) {
      const tag = (k) => hits[0].match(new RegExp(`;\\s*${k}\\s*=\\s*([a-z]+)`, 'i'))?.[1].toLowerCase() || null;
      const p = tag('p');
      return { value: { present: true, record: hits[0], found_at: at, policy: (i > 0 && tag('sp')) || p, inherited: i > 0 } };
    }
  }
  return { value: { present: false } };
}

export const system = { resolve: (name, type) => dns.resolve(name, type) };
async function lookupOne(domain, io, until) {
  const left = () => Math.max(1, until - Date.now());
  const answers = await Promise.all(TYPES.map((t) => query(io, domain, t, left())));
  const records = {}, errors = {}, truncated = [];
  TYPES.forEach((t, i) => {
    const a = answers[i];
    if (a.failed) { records[t] = null; errors[t] = a.failed; return; }
    records[t] = a.found.slice(0, MAX_RECORDS);
    if (a.found.length > MAX_RECORDS) truncated.push(t);
  });
  // A name with a CNAME has no SOA of its own (RFC 1034), and Node reports the redirected answer as an error.
  if (records.CNAME?.length) { records.SOA = []; delete errors.SOA; }
  const read = answers.filter((a) => !a.failed);
  const exists = read.some((a) => a.found.length) ? true : read.some((a) => a.nx) ? false : read.length ? true : null;
  let dmarc = { value: { present: false } };
  if (exists !== false) dmarc = await dmarcOf(io, domain, until);
  if (dmarc.failed) errors.DMARC = dmarc.failed;
  const txt = answers[TYPES.indexOf('TXT')];
  const mx = records.MX;
  return {
    domain, exists, records,
    // mx_status none: mail falls back to the A or AAAA record (RFC 5321). null_mx: the domain says it takes no mail (RFC 7505).
    mail: { mx_status: mx === null ? 'unknown' : !mx.length ? 'none' : mx.length === 1 && mx[0].exchange === '.' ? 'null_mx' : 'present', spf: txt.failed ? null : spfOf(txt.found), dmarc: dmarc.failed ? null : dmarc.value },
    complete: Object.keys(errors).length === 0, errors, ...(truncated.length ? { truncated } : {}),
  };
}
export async function dnsLookup(domains, io = system, budget = 9000) {
  const until = Date.now() + budget;
  const results = await Promise.all(domains.map((d) => lookupOne(d, io, until)));
  // Charged only when every name got at least one real answer from DNS ("does not exist" is one).
  return { delivered: results.every((r) => r.exists !== null), body: { count: results.length, results, checked_at: new Date().toISOString(),
    note: '[] means DNS answered that there is no such record. null means the lookup failed: read errors and try again, do not treat it as absent. For a name with a CNAME, the other types are the ones of the name it points to, except SOA. DNSSEC is not validated. No WHOIS, no registrar or expiry dates.' } };
}
