// One Vercel function for several small paid GET endpoints (the plan allows 12 functions). vercel.json rewrites
// /api/<service> to /api/data?service=<service>; the path is read first, because Vercel keeps the original URL here.
import weather from './_weather-svc.js';
import checks from './_web-checks-svc.js';
import tokenRisk from './_token-risk-svc.js';
import siteFile from './_site-file-svc.js';
import dnsSvc from './_dns-svc.js';
import papersSvc from './_papers-svc.js';
import emailSvc from './_email-svc.js';
import injectionSvc from './_injection-svc.js';
import { itemFor } from './_items.js';

const SERVICES = { weather, ...checks, 'token-risk': tokenRisk, ...siteFile, ...dnsSvc, ...papersSvc, ...emailSvc, ...injectionSvc };
export default function handler(req, res) {
  const u = new URL(req.url || '/', 'https://leandrocaladoferreira.com');
  const [, , family, slug] = u.pathname.split('/');
  const item = family === 'data' ? itemFor(u.searchParams.get('service'), u.searchParams.get('item')) : itemFor(family, slug);
  if (item) { req.x402Item = true; return item(req, res); }
  if (slug || u.searchParams.get('item')) return res.status(404).json({ error: 'unknown address; nothing was charged', charged: false, try: [`/api/exchange-rate/usd-eur`, `/api/weather/tokyo-jp`] });
  const run = SERVICES[u.pathname.split('/').pop()] || SERVICES[u.searchParams.get('service')];
  if (!run) return res.status(404).json({ error: 'unknown service', services: Object.keys(SERVICES).map((s) => `/api/${s}`) });
  return run(req, res);
}
