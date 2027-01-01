// Core of /api/email-check. Not a route.
// It answers one question from DNS: can this address's domain take mail? It never opens an SMTP connection, so it never
// says the mailbox exists. A failed lookup gives verdict "unknown", never "undeliverable".
import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';
import { query, spfOf, dmarcOf, system } from './_dns.js';
import { DISPOSABLE, LIST_DATE } from './_disposable-domains.js';

export const MAX_EMAILS = 20;
const ROLE = new Set('abuse admin administrator billing careers compliance contact dns enquiries finance help helpdesk hello hostmaster hr info inquiries it jobs legal mail mailer-daemon marketing media newsletter no-reply noc noreply office orders postmaster press privacy root sales security spam ssl-admin subscribe support team unsubscribe usenet uucp webmaster'.split(' '));
const FREE = new Set('126.com 163.com aol.com email.com fastmail.com free.fr gmail.com gmx.com gmx.de gmx.net googlemail.com hotmail.co.uk hotmail.com hotmail.fr icloud.com laposte.net libero.it live.com mac.com mail.com mail.ru me.com msn.com naver.com orange.fr outlook.com pm.me proton.me protonmail.com qq.com rediffmail.com rocketmail.com t-online.de tuta.com uol.com.br web.de yahoo.co.jp yahoo.co.uk yahoo.com yahoo.com.br yahoo.fr yandex.com yandex.ru ymail.com zoho.com zohomail.com'.split(' '));
// A hand-written table, not edit distance: mail.com and email.com are one letter from gmail.com and are real providers.
const TYPO = { 'gmail.com': 'gmial.com gmai.com gamil.com gnail.com gmal.com gmaill.com gmail.co gmail.cm gmail.con gmail.cmo gmsil.com gmali.com', 'hotmail.com': 'hotmial.com hotmal.com hotmai.com hotmil.com hotmail.co hotmail.con hotmail.cm', 'outlook.com': 'outlok.com outloo.com outlook.co outlook.con outllook.com', 'yahoo.com': 'yaho.com yahooo.com yahoo.co yahoo.con yhaoo.com yahoo.cm', 'icloud.com': 'iclod.com icloud.co icloud.con icoud.com' };
const MEANT = new Map(Object.entries(TYPO).flatMap(([right, wrong]) => wrong.split(' ').map((w) => [w, right])));
const PROVIDERS = [[/(^|\.)(google|googlemail)\.com$/, 'Google'], [/(^|\.)(outlook\.com|mx\.microsoft)$/, 'Microsoft'], [/(^|\.)yahoodns\.net$/, 'Yahoo'], [/(^|\.)icloud\.com$/, 'Apple iCloud'], [/(^|\.)protonmail\.ch$/, 'Proton'], [/(^|\.)zoho(mail)?\.(com|eu|in)$/, 'Zoho'], [/(^|\.)messagingengine\.com$/, 'Fastmail'], [/(^|\.)mx\.cloudflare\.net$/, 'Cloudflare Email Routing'], [/(^|\.)amazonaws\.com$/, 'Amazon SES'], [/(^|\.)(pphosted|ppe-hosted)\.com$/, 'Proofpoint'], [/(^|\.)mimecast\.com$/, 'Mimecast'], [/(^|\.)yandex\.(net|ru)$/, 'Yandex'], [/(^|\.)ovh\.net$/, 'OVH']];
// Addresses nobody on the internet can deliver to.
const DEAD_IP = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1?$|f[cd]|fe[89ab])/i;

export function parseEmails(value) {
  const parts = value.split(',').map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return { error: 'email is empty' };
  if (parts.length > MAX_EMAILS) return { error: `email takes up to ${MAX_EMAILS} addresses, got ${parts.length}` };
  for (const p of parts) {
    // In a query string a bare + arrives as a space. Guessing would mean charging for an answer about the wrong address.
    if (/\s/.test(p)) return { error: `"${p.slice(0, 60)}" has a space. If the address has a +, send it as %2B` };
  }
  if (!parts.some((p) => p.includes('@'))) return { error: 'no address with an @ in email, e.g. someone@example.com' };
  return { input: [...new Set(parts)] };
}

// { local, domain } | { problem } (not a valid address) | { skipped } (legal, but not something this service can judge)
export function splitAddress(raw) {
  const at = raw.lastIndexOf('@');
  if (at < 0) return { problem: 'no_at_sign' };
  const local = raw.slice(0, at), host = raw.slice(at + 1);
  if (!local) return { problem: 'empty_local_part' };
  if (!host) return { problem: 'empty_domain' };
  if (/^".*"$/.test(local)) return { skipped: 'quoted_local_part_not_checked' };
  if (/^\[.*\]$/.test(host)) return { skipped: 'ip_address_domain_not_checked' };
  if (Buffer.byteLength(local) > 64) return { problem: 'local_part_over_64_bytes' };
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return { problem: 'misplaced_dot_in_local_part' };
  if (!/^[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~.-]+$/u.test(local)) return { problem: 'character_not_allowed_in_local_part' };
  if (/[^\p{L}\p{M}\p{N}.-]/u.test(host)) return { problem: 'character_not_allowed_in_domain' };
  const domain = domainToASCII(host).toLowerCase(), labels = domain.split('.');
  if (labels.length < 2) return { problem: 'domain_has_no_dot' };
  if (domain.length > 253 || isIP(domain) || /^\d+$/.test(labels.at(-1)) || !labels.every((l) => /^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(l))) return { problem: 'invalid_domain' };
  if (local.length + 1 + domain.length > 254) return { problem: 'address_over_254_characters' };
  return { local, domain };
}
const isDisposable = (domain) => { const l = domain.split('.'); return l.slice(0, -1).some((_, i) => DISPOSABLE.has(l.slice(i).join('.'))); };

// Does this host have an address mail can reach? true, false, or null when a lookup failed.
async function reachable(io, host, left) {
  const [a, b] = await Promise.all(['A', 'AAAA'].map((t) => query(io, host, t, left())));
  if ([...(a.found || []), ...(b.found || [])].some((ip) => !DEAD_IP.test(ip))) return true;
  return a.failed || b.failed ? null : false;
}
async function readDomain(domain, io, until) {
  const left = () => Math.max(1, until - Date.now());
  const [mx, txt, dmarc] = await Promise.all([query(io, domain, 'MX', left()), query(io, domain, 'TXT', left()), dmarcOf(io, domain, until)]);
  const errors = {};
  if (mx.failed) errors.MX = mx.failed;
  if (txt.failed) errors.TXT = txt.failed;
  if (dmarc.failed) errors.DMARC = dmarc.failed;
  const hosts = (mx.found || []).map((m) => m.exchange);
  let accepts, reason, status;
  if (mx.failed) { accepts = null; status = 'unknown'; reason = `mx_lookup_${mx.failed}`; }
  else if (mx.nx) { accepts = false; status = 'none'; reason = 'domain_does_not_exist'; }
  else if (hosts.length === 1 && hosts[0] === '.') { accepts = false; status = 'null_mx'; reason = 'domain_says_it_takes_no_mail'; }
  else if (hosts.length) {
    status = 'present';
    const ok = await Promise.all(hosts.slice(0, 5).map((h) => reachable(io, h, left)));
    if (ok.includes(true)) accepts = true;
    else if (ok.includes(null) || hosts.length > 5) { accepts = null; reason = 'mail_server_lookup_failed'; errors.MX_HOSTS = 'lookup_failed'; }
    else { accepts = false; reason = 'mail_servers_have_no_public_address'; }
  } else {
    // No MX: RFC 5321 lets the sender try the domain's own address.
    status = 'none';
    accepts = await reachable(io, domain, left);
    reason = accepts ? 'no_mx_uses_domain_address' : accepts === null ? 'address_lookup_failed' : 'no_mx_and_no_address';
    if (accepts === null) errors.A = 'lookup_failed';
  }
  return { accepts, reason, errors, mail: {
    mx_status: status, mx: mx.failed ? null : mx.found, provider: PROVIDERS.find(([re]) => hosts.some((h) => re.test(h.toLowerCase())))?.[1] || null,
    spf: txt.failed ? null : spfOf(txt.found), dmarc: dmarc.failed ? null : dmarc.value } };
}

export async function checkEmails(emails, io = system, budget = 9000) {
  const until = Date.now() + budget, domains = new Map();
  const results = await Promise.all(emails.map(async (email) => {
    const s = splitAddress(email);
    if (!s.domain) return { email, verdict: s.problem ? 'undeliverable' : 'unknown', reasons: [s.problem || s.skipped], syntax_valid: !s.problem, domain: null, domain_accepts_mail: null };
    const { local, domain } = s;
    if (!domains.has(domain)) domains.set(domain, readDomain(domain, io, until));
    const d = await domains.get(domain);
    const disposable = isDisposable(domain), meant = MEANT.get(domain) || null, reasons = [];
    if (d.reason) reasons.push(d.reason);
    if (disposable) reasons.push('disposable_domain');
    if (meant) reasons.push('domain_looks_misspelled');
    const verdict = d.accepts === false ? 'undeliverable' : d.accepts === null ? 'unknown' : reasons.length ? 'risky' : 'domain_ok';
    return { email, verdict, reasons, syntax_valid: true, domain, domain_accepts_mail: d.accepts, disposable, role_account: ROLE.has(local.toLowerCase().split('+')[0]), free_provider: FREE.has(domain),
      ...(meant ? { did_you_mean: `${local}@${meant}` } : {}), ...(/[^\x00-\x7f]/.test(local) ? { needs_smtputf8: true } : {}), mail: d.mail, ...(Object.keys(d.errors).length ? { errors: d.errors } : {}) };
  }));
  const summary = { domain_ok: 0, risky: 0, undeliverable: 0, unknown: 0 };
  for (const r of results) summary[r.verdict]++;
  // Charged only when DNS settled every address. An address that is not valid, or of a kind named as not checked, is settled.
  return { delivered: results.every((r) => r.domain === null || r.domain_accepts_mail !== null), body: {
    count: results.length, mailbox_checked: false, summary, results, disposable_list_date: LIST_DATE, checked_at: new Date().toISOString(),
    note: 'DNS only: no mail server was contacted, so domain_ok means the domain can take mail, not that the mailbox exists. unknown means a lookup failed or that kind of address is not checked: do not treat it as bad. disposable false means not on our list.' } };
}
