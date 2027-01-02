// Examples are real answers from 2026-12-29 (name-check and exchange-rate cut to a few lines).
// The three paid endpoints over _web-checks.js. Served by data.js through rewrites in vercel.json.
import { paidGet } from './_sell.js';
import { after } from './_items.js';
import { parseUptimeCall, uptime, MAX_WAIT, parseName, nameCheck, readPair, parsePairsCall, exchange } from './_web-checks.js';

export const uptimeCheck = paidGet({
  service: 'uptime-check', name: 'Uptime Check', amount: '10000',
  description: 'Check if a website or API is up, live, from the outside. GET ?url=https://example.com. Returns up true or false, HTTP status, latency, DNS and connect time, every redirect, final URL, TLS certificate (valid, issuer, days left) and server headers. When it is down you get the reason: DNS, refused, timeout, bad certificate, 5xx. Optional timeout_ms and method=HEAD. One location, no cache; a failed connection is tried twice. US$0.01 per call in USDC on Base. No key.',
  param: 'url', paramSchema: { type: 'string', description: 'One public http(s) address, e.g. https://example.com/health. A bare domain is read as https' },
  queryProps: { timeout_ms: { type: 'string', description: `Optional: how long to wait in milliseconds, 500 to ${MAX_WAIT}, default 10000. A larger number is read as ${MAX_WAIT}` }, method: { type: 'string', enum: ['GET', 'HEAD'], description: 'Optional: GET (default) or HEAD. The body is not downloaded either way' } },
  tags: ['uptime check', 'website status', 'is a website up', 'http status check', 'ssl certificate expiry'], example: 'https://example.com',
  exampleOut: {"paid": true, "url": "https://example.com/", "up": true, "ok": true, "status": 200, "latency_ms": 61, "dns_ms": 30, "connect_ms": 38, "final_url": "https://example.com/", "redirects": [], "tls": {"valid": true, "protocol": "TLSv1.3", "issuer": "SSL Corporation", "expires_at": "2027-02-22T23:53:08.000Z", "days_left": 55}, "server": "cloudflare", "content_type": "text/html; charset=utf-8", "checked_at": "2026-12-29T20:13:27.687Z"},
  parse: parseUptimeCall, run: ({ href, ...o }) => uptime(href, o),
  ready: async () => { const { body } = await uptime('https://www.ecb.europa.eu/'); return { probe_ok: body.up, probe_status: body.status, probe_reason: body.reason || null }; },
});
export const nameCheckApi = paidGet({
  service: 'name-check', name: 'Company Name Check', amount: '20000',
  description: 'Is a startup, company or product name free? GET ?company_name=Acme Robotics. One call checks .com, .io, .ai, .co, .dev, .app, .xyz, .net and .org, plus get-, try- and -hq .com, in DNS and, for seven of the nine endings, at the registry. It also checks the name on GitHub, npm and PyPI. Per item: registered, available, likely_available or unknown, and the first free domain. Not a trademark search. US$0.02 per call in USDC on Base.',
  param: 'company_name', paramSchema: { type: 'string', description: 'The name to check, 2 to 40 letters or digits, e.g. Acme Robotics. Inc, LLC, Ltd and similar endings are ignored' },
  tags: ['company name availability', 'startup name check', 'domain availability', 'brand name check', 'business name'], example: 'Acme Robotics',
  exampleOut: {"paid": true, "company_name": "Acme Robotics", "slug": "acmerobotics", "domains": [{"domain": "acmerobotics.com", "status": "registered"}, {"domain": "acmerobotics.dev", "status": "available"}, {"domain": "getacmerobotics.com", "status": "available"}], "handles": [{"site": "github", "name": "acme-robotics", "status": "taken"}, {"site": "npm", "name": "acme-robotics", "status": "free"}, {"site": "pypi", "name": "acme-robotics", "status": "free"}], "first_free": "acmerobotics.dev", "checked_at": "2026-12-29T20:13:29.747Z"},
  parse: parseName, run: nameCheck,
  ready: async () => { const { body } = await nameCheck({ name: 'Example', slug: 'example', dashed: 'example' }); return { domains: body.domains.map((d) => `${d.domain} ${d.status}`), handles: body.handles.map((h) => `${h.site} ${h.status}`) }; },
});
export const exchangeRate = paidGet({
  links: after('exchange-rate'), service: 'exchange-rate', name: 'Currency Exchange Rate', amount: '10000',
  description: 'Official daily exchange rates: one currency pair, or up to 20 in one call. GET ?from=USD&to=EUR or ?pair=USD-EUR,GBP-JPY. Returns the rate, the inverse and the rate date, across EUR and the 29 currencies of the European Central Bank list. For invoicing, accounting and price conversion, not trading. The ECB publishes these rates free on its site; you pay for the pairs calculated as JSON. US$0.01 per call, not per pair, in USDC on Base.',
  param: 'pair', paramSchema: { type: 'string', description: 'One pair or up to 20 separated by commas, ISO 4217 codes, e.g. USD-EUR or USD-EUR,GBP-JPY. Or send from and to' },
  queryProps: { from: { type: 'string', description: 'With to, instead of pair: the currency you have, e.g. USD' }, to: { type: 'string', description: 'With from, instead of pair: the currency you want, e.g. EUR' } }, read: readPair,
  tags: ['currency exchange rate', 'currency conversion', 'forex', 'ecb rates', 'usd to eur'], example: 'USD-EUR',
  exampleOut: {"paid": true, "date": "2026-12-29", "results": [{"from": "USD", "to": "EUR", "ok": true, "rate": 0.9379103, "inverse": 1.0662}], "source": "European Central Bank euro reference rates, free at https://www.ecb.europa.eu/. Pairs without EUR are calculated from them."},
  // from and to ask for one rate, so the answer also carries it at the top level.
  parse: parsePairsCall,
  run: async ({ pairs, one }) => {
    const out = await exchange(pairs), r = out.body.results[0];
    return one && r.ok ? { ...out, body: { from: r.from, to: r.to, rate: r.rate, inverse_rate: r.inverse, ...out.body } } : out;
  },
  ready: async () => { const { body } = await exchange([['USD', 'EUR']]); return { rates_date: body.date, usd_eur: body.results[0].rate, currencies: body.currencies.length }; },
});
export default { 'uptime-check': uptimeCheck, 'name-check': nameCheckApi, 'exchange-rate': exchangeRate };
