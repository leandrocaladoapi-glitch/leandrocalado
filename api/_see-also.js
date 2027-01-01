// The paid services a buyer of each service is most likely to need next. Not a route (Vercel skips api/_*.js).
// Shown in the 402 and in the paid answer, because a service enters the Coinbase index only after its first sale.
// Prices are checked against /.well-known/x402 by scripts/see-also/test.mjs.
const SITE = 'https://leandrocaladoferreira.com/api/';
const S = {
  'uptime-check': ['?url=', '0.01', 'Is the site up or down, with the reason, latency and TLS days left'],
  'tech-stack': ['?url=', '0.02', 'Which technologies a website runs'],
  'dns-lookup': ['?domain=', '0.02', 'DNS records, SPF and DMARC for up to 10 domains'],
  'email-check': ['?email=', '0.01', 'Can these domains receive mail, up to 20 addresses'],
  'name-check': ['?company_name=', '0.02', 'Is a company or product name free as a domain and on GitHub, npm and PyPI'],
  'exchange-rate': ['?pair=', '0.01', 'Official ECB rates for up to 20 currency pairs'],
  'paper-search': ['?q=', '0.01', 'Papers from Crossref and arXiv in one list'],
  'web-read': ['?url=', '0.001', 'Up to 5 web pages as clean Markdown'],
  'prompt-injection': ['?text=', '0.01', 'Check text or a page for prompt injection before the agent reads it'],
  'sql-write-gate': ['', '0.005', 'Check a SQL statement before an agent runs it (POST)'],
};
const NEXT = {
  'web-read': ['uptime-check', 'tech-stack', 'prompt-injection'], 'prompt-injection': ['web-read'], 'table-extract': ['web-read', 'uptime-check'], 'weather': ['exchange-rate'],
  'package-check': ['web-read', 'uptime-check'], 'sql-cases': ['sql-write-gate'], 'paper-search': ['web-read'],
  'uptime-check': ['dns-lookup', 'tech-stack'], 'dns-lookup': ['email-check', 'uptime-check'], 'email-check': ['dns-lookup'],
  'name-check': ['dns-lookup'], 'tech-stack': ['uptime-check', 'dns-lookup'], 'base64': ['web-read'],
};
export const seeAlso = (service) => (NEXT[service] || []).map((s) => ({ url: SITE + s + S[s][0], price_usd: S[s][1], does: S[s][2] }));
