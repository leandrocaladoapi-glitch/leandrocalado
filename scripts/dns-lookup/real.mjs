// node scripts/dns-lookup/real.mjs — runs the service core on real public names and compares every record type with
// Google Public DNS over HTTPS (https://dns.google/resolve), an independent resolver. Needs open DNS and network.
import { dnsLookup } from '../../api/_dns.js';

const NAMES = ['example.com', 'github.com', 'google.com', 'gmail.com', 'microsoft.com', 'wikipedia.org', 'python.org', 'postgresql.org', 'duckdb.org', 'huggingface.co', 'arxiv.org', 'ecb.europa.eu', 'bbc.co.uk', 'gov.uk', 'usp.br', 'stripe.com', 'cloudflare.com', 'vercel.com', 'www.github.com', 'docs.python.org', 'mail.google.com', 'en.wikipedia.org', 'example.org', 'iana.org', 'mozilla.org', 'debian.org', 'kernel.org', 'nic.br', 'leandrocaladoferreira.com', 'no-such-name-7f3a9c1e.com', 'no-such-host-7f3a9c1e.github.com', 'dnssec-failed.org'];
const CODE = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, CAA: 257 };
async function doh(name, type) {
  for (let t = 0; t < 3; t++) {
    try {
      const j = await (await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { signal: AbortSignal.timeout(8000) })).json();
      return { rcode: j.Status, list: (j.Answer || []).filter((a) => a.type === CODE[type]).map((a) => a.data) };
    } catch { await new Promise((r) => { setTimeout(r, 1000); }); }
  }
  return { rcode: -1, list: [] };
}
const dot = (s) => s.toLowerCase().replace(/\.$/, '');
const ours = { MX: (l) => l.map((m) => `${m.priority} ${dot(m.exchange)}`), SOA: (l) => l.map((s) => dot(s.nsname)), CAA: (l) => l.map((c) => String(c.value).toLowerCase()), TXT: (l) => l.map((t) => t.replace(/["\s]/g, '')) };
const theirs = { MX: (l) => l.map((d) => { const [p, h] = d.split(' '); return `${p} ${dot(h)}`; }), SOA: (l) => l.map((d) => dot(d.split(' ')[0])), CAA: (l) => l.map((d) => (d.match(/"(.*)"/)?.[1] || d).toLowerCase()), TXT: (l) => l.map((d) => d.replace(/["\s]/g, '')) };
const norm = (f, l) => [...new Set((f || ((x) => x.map(dot)))(l))].sort().join('|');
const n = { names: 0, types: 0, same: 0, presence_same_values_differ: 0, failed_lookup: 0, oracle_failed: 0, presence_differs: 0 }, notes = [], ms = [];
for (let i = 0; i < NAMES.length; i += 4) {
  const t0 = Date.now(), { body } = await dnsLookup(NAMES.slice(i, i + 4)); ms.push(Date.now() - t0);
  for (const r of body.results) {
    n.names++;
    for (const t of Object.keys(CODE)) {
      n.types++;
      const o = await doh(r.domain, t), mine = r.records[t];
      if (mine === null) { n.failed_lookup++; notes.push(`${r.domain} ${t}: ours failed (${r.errors[t]}), oracle rcode ${o.rcode}`); continue; }
      if (o.rcode !== 0 && o.rcode !== 3) { n.oracle_failed++; notes.push(`${r.domain} ${t}: oracle rcode ${o.rcode}, ours ${mine.length} records`); continue; }
      if (norm(ours[t], mine) === norm(theirs[t], o.list)) n.same++;
      else if (!mine.length === !o.list.length) { n.presence_same_values_differ++; notes.push(`${r.domain} ${t}: values differ (${mine.length} vs ${o.list.length})`); }
      else { n.presence_differs++; notes.push(`${r.domain} ${t}: PRESENCE DIFFERS ours ${JSON.stringify(mine).slice(0, 150)} oracle ${JSON.stringify(o.list).slice(0, 150)}`); }
    }
  }
}
console.log(JSON.stringify({ when: new Date().toISOString(), node: process.version, ...n, ms_per_call_of_4: ms }));
for (const x of notes) console.log('NOTE', x);
const { body } = await dnsLookup(['example.com', 'en.wikipedia.org', 'no-such-name-7f3a9c1e.com', 'dnssec-failed.org']);
for (const r of body.results) console.log('SAMPLE', JSON.stringify(r));
