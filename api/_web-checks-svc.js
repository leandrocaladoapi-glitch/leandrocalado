// Examples are real answers from 2026-12-29 (name-check and exchange-rate cut to a few lines).
// The three paid endpoints over _web-checks.js. Served by data.js through rewrites in vercel.json.
import { paidGet } from './_sell.js';
import { after } from './_items.js';
import { parseUptime, uptime, parseName, nameCheck, parsePairs, exchange } from './_web-checks.js';

export const uptimeCheck = paidGet({
  service: 'uptime-check', name: 'Uptime Check', amount: '10000',
  description: 'Check if a website or API is up, live, from the outside. GET ?url=https://example.com. Returns up true or false, HTTP status, latency, DNS and connect time, every redirect, final URL, TLS certificate (valid, issuer, days left) and server headers. When it is down you get the reason: DNS, refused, timeout, bad certificate, 5xx. One location, one request, no cache. US$0.01 per call in USDC on Base. No subscription, no key.',
  param: 'url', paramSchema: { type: 'string', description: 'One public http(s) address, e.g. https://example.com/health. A bare domain is read as https' },
  tags: ['uptime', 'monitoring', 'status', 'ssl', 'website'], example: 'https://example.com',
  exampleOut: {"paid": true, "url": "https://example.com/", "up": true, "ok": true, "status": 200, "latency_ms": 61, "dns_ms": 30, "connect_ms": 38, "final_url": "https://example.com/", "redirects": [], "tls": {"valid": true, "protocol": "TLSv1.3", "issuer": "SSL Corporation", "expires_at": "2027-02-22T23:53:08.000Z", "days_left": 55}, "server": "cloudflare", "content_type": "text/html; charset=utf-8", "checked_at": "2026-12-29T20:13:27.687Z"},
  parse: parseUptime, run: uptime,
  ready: async () => { const { body } = await uptime('https://www.ecb.europa.eu/'); return { probe_ok: body.up, probe_status: body.status, probe_reason: body.reason || null }; },
});
export const nameCheckApi = paidGet({
  service: 'name-check', name: 'Company Name Check', amount: '20000',
  description: 'Is a startup, company or product name free? GET ?company_name=Acme Robotics. One call checks .com, .io, .ai, .co, .dev, .app, .xyz, .net and .org, plus get-, try- and -hq .com, in DNS and, for seven of the nine endings, at the registry. It also checks the name on GitHub, npm and PyPI. Per item: registered, available, likely_available or unknown, and the first free domain. Not a trademark search. US$0.02 per call in USDC on Base.',
  param: 'company_name', paramSchema: { type: 'string', description: 'The name to check, 2 to 40 letters or digits, e.g. Acme Robotics. Inc, LLC, Ltd and similar endings are ignored' },
  tags: ['domain-availability', 'startup', 'branding', 'naming', 'business'], example: 'Acme Robotics',
  exampleOut: {"paid": true, "company_name": "Acme Robotics", "slug": "acmerobotics", "domains": [{"domain": "acmerobotics.com", "status": "registered"}, {"domain": "acmerobotics.dev", "status": "available"}, {"domain": "getacmerobotics.com", "status": "available"}], "handles": [{"site": "github", "name": "acme-robotics", "status": "taken"}, {"site": "npm", "name": "acme-robotics", "status": "free"}, {"site": "pypi", "name": "acme-robotics", "status": "free"}], "first_free": "acmerobotics.dev", "checked_at": "2026-12-29T20:13:29.747Z"},
  parse: parseName, run: nameCheck,
  ready: async () => { const { body } = await nameCheck({ name: 'Example', slug: 'example', dashed: 'example' }); return { domains: body.domains.map((d) => `${d.domain} ${d.status}`), handles: body.handles.map((h) => `${h.site} ${h.status}`) }; },
});
export const exchangeRate = paidGet({
  links: after('exchange-rate'), service: 'exchange-rate', name: 'Exchange Rate', amount: '10000',
  description: 'Official daily exchange rates for up to 20 currency pairs in one call. GET ?pair=USD-EUR,GBP-JPY. Returns the rate, the inverse and the rate date for each pair, across EUR and the 29 currencies of the European Central Bank list. For invoicing, accounting and price conversion, not trading. The ECB publishes these rates free on its site; you pay for the pairs calculated as JSON. US$0.01 per call, not per pair, in USDC on Base.',
  param: 'pair', paramSchema: { type: 'string', description: 'One pair or up to 20 separated by commas, ISO 4217 codes, e.g. USD-EUR or USD-EUR,GBP-JPY' },
  tags: ['exchange-rate', 'currency', 'forex', 'conversion', 'finance'], example: 'USD-EUR',
  exampleOut: {"paid": true, "date": "2026-12-29", "results": [{"from": "USD", "to": "EUR", "ok": true, "rate": 0.9379103, "inverse": 1.0662}], "source": "European Central Bank euro reference rates, free at https://www.ecb.europa.eu/. Pairs without EUR are calculated from them."},
  parse: parsePairs, run: (input) => exchange(input),
  ready: async () => { const { body } = await exchange([['USD', 'EUR']]); return { rates_date: body.date, usd_eur: body.results[0].rate, currencies: body.currencies.length }; },
});
export default { 'uptime-check': uptimeCheck, 'name-check': nameCheckApi, 'exchange-rate': exchangeRate };
