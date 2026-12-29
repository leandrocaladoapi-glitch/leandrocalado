// Writes the price that holds now into the static catalogs agents read (x402 manifests, OpenAPI, market manifest,
// ai-catalog, agent-card, agent-pricing). The live 402 of each handler is the source of truth: amount and description
// come from it. Run during the launch price, and again after it ends (2027-01-11) to put the regular prices back:
//   node scripts/x402-promo/apply.mjs            (now)
//   X402_PROMO_ENDS=2000-01-01T00:00:00Z node scripts/x402-promo/apply.mjs   (regular prices)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

process.env.X402_FACILITATOR_URLS ||= 'http://127.0.0.1:9';
const SITE = 'https://leandrocaladoferreira.com';
export const SERVICES = [
  ['package-check', 'GET'], ['web-read', 'GET'], ['table-extract', 'GET'], ['weather', 'GET'], ['sql-write-gate', 'POST'],
  ['load-receipt', 'POST'], ['agent-search', 'GET'], ['agent-feed', 'GET'], ['attention-forecast', 'GET'],
];
// Services whose code is not api/<service>.js because they share one Vercel function (api/data.js).
const fileOf = (s) => (s === 'weather' ? 'api/_weather-svc.js' : `api/${s}.js`);
const FILES = ['public/.well-known/x402.json', 'public/.well-known/x402', 'public/openapi.json', 'public/x402market-manifest.json',
  'public/.well-known/ai-catalog.json', 'public/.well-known/agent-card.json', 'public/licensing/agent-pricing.json',
  'public/agents/signal.json', 'public/agents/sql-write-gate.json', 'public/.well-known/x402-service.json'];

const fake = () => ({ h: {}, statusCode: 0, setHeader(k, v) { this.h[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } });

// The 402 each service shows right now, without payment.
export async function live() {
  const out = {};
  for (const [s, method] of SERVICES) {
    const m = await import(pathToFileURL(fileOf(s)).href + `?t=${process.env.X402_PROMO_ENDS || ''}`);
    const url = s === 'attention-forecast' ? `/api/${s}?item=chatgpt` : `/api/${s}`;
    const res = fake();
    await m.default({ method, url, headers: {}, query: s === 'attention-forecast' ? { item: 'chatgpt' } : {}, body: method === 'POST' ? {} : undefined }, res);
    if (res.statusCode !== 402) throw new Error(`${s}: expected 402, got ${res.statusCode}`);
    const amount = res.body.accepts[0].amount;
    const description = res.body.resource.description;
    const [priceText] = description.match(/US\$0\.\d+ per call(?: until \d{4}-\d\d-\d\d \(then US\$0\.\d+\))?/) || [];
    if (!priceText) throw new Error(`${s}: the 402 description does not state the price`);
    out[`${SITE}/api/${s}`] = { service: s, amount, usd: String(Number(amount) / 1e6), description, priceText };
  }
  return out;
}

// Descriptions any version of the catalogs may carry for a service: regular text and launch-price text.
async function variants() {
  const { pricedText, PROMO } = await import(pathToFileURL('api/_x402.js').href);
  const v = {};
  for (const [s] of SERVICES) {
    const src = fs.readFileSync(fileOf(s), 'utf8');
    const m = src.match(/DESCRIPTION = '((?:[^'\\]|\\.)*)'/);
    const reg = src.match(/(?:REGULAR|amount): (?:process\.env\.X402_AMOUNT_ATOMIC \|\| )?'(\d+)'|const REGULAR = (?:process\.env\.X402_AMOUNT_ATOMIC \|\| )?'(\d+)'/);
    const regular = reg[1] || reg[2];
    const text = m[1].replace(/\\'/g, "'");
    v[`${SITE}/api/${s}`] = [text, pricedText(text, regular, 0), text.replace(`US$${Number(regular) / 1e6} per call`, `US$${PROMO.usd} per call until ${PROMO.ends.slice(0, 10)} (then US$${Number(regular) / 1e6})`)];
  }
  return v;
}

export async function apply() {
  const now = await live(), known = await variants();
  const byPath = Object.fromEntries(Object.entries(now).map(([u, x]) => [u.replace(SITE, ''), x]));
  const swapText = (str) => {
    for (const [u, list] of Object.entries(known)) for (const t of list) if (str === t) return now[u].description;
    return str;
  };
  // Any other text about one service that states its price: "US$0.005 per call" or the launch-price wording.
  const samePrice = (str, svc) => str.replace(/US\$0\.\d+ per call(?: until \d{4}-\d\d-\d\d \(then US\$(0\.\d+)\))?/g, () => svc.priceText);
  const walk = (o, ctx) => {
    if (Array.isArray(o)) return o.forEach((x) => walk(x, ctx));
    if (!o || typeof o !== 'object') return;
    const url = o.url || (typeof o.resource === 'string' ? o.resource : o.resource?.url) || (typeof o.endpoint === 'string' && o.endpoint.replace(/^(GET|POST) /, '')) || (o.path && SITE + o.path) || ctx;
    const svc = now[String(url || '').split('?')[0]] || byPath[o.path];
    for (const [k, val] of Object.entries(o)) {
      if (typeof val === 'string') {
        o[k] = swapText(val);
        if (svc) {
          if (o[k] === val) o[k] = samePrice(val, svc);
          if (k === 'base' && o.currency && o.unit) o[k] = svc.usd;
          if (k === 'amount' && /^\d+$/.test(val) && val.length >= 4) o[k] = svc.amount;
          else if (k === 'amount' && /^0\.\d+$/.test(val)) o[k] = svc.usd;
          else if (k === 'maxAmountRequired' || k === 'amount_atomic') o[k] = svc.amount;
          else if (/^price(Usdc)?$/.test(k) && /^\$?0\.\d+$/.test(val)) o[k] = val.startsWith('$') ? `$${svc.usd}` : svc.usd;
        }
      } else if (typeof val === 'number' && svc && /^price(_usd)?(_per_(request|call))?$/.test(k)) o[k] = Number(svc.usd);
      else walk(val, url); // a service outside the launch price (SQL Cases) must not inherit its parent's price
    }
  };
  // OpenAPI: x-payment-info sits under paths[path][method]; the path key gives the service.
  const changed = [];
  for (const f of FILES) {
    if (!fs.existsSync(f)) continue;
    const before = fs.readFileSync(f, 'utf8');
    const j = JSON.parse(before);
    const nl = before.endsWith('\n') ? '\n' : '';
    // Keep the file's own layout: re-serialize only when the file is plain JSON.stringify output (up to number
    // spelling such as 10.0); hand-formatted files get text edits instead.
    const indent = [0, 1, 2].find((n) => JSON.stringify(j, null, n) + nl === before || (n > 0 && before.startsWith('{\n' + ' '.repeat(n) + '"') && !/\{"[^\n]*": [^\n]*, "/.test(before)));
    let after;
    if (indent !== undefined) {
      if (j.paths) for (const [p, ops] of Object.entries(j.paths)) if (byPath[p]) walk(ops, SITE + p);
      walk(j, null);
      after = JSON.stringify(j, null, indent) + nl;
    } else {
      after = before;
      for (const [u, list] of Object.entries(known)) for (const t of list) after = after.split(JSON.stringify(t).slice(1, -1)).join(JSON.stringify(now[u].description).slice(1, -1));
      after = after.split('\n').map((line) => {
        const svc = Object.values(now).find((x) => line.includes(`/api/${x.service}"`));
        if (!svc) return line;
        return line.replace(/("(?:amount|maxAmountRequired|amount_atomic)": ")\d{4,}"/g, `$1${svc.amount}"`)
          .replace(/("(?:amount|price|priceUsdc|price_usd)": ")\$?0\.\d+"/g, (m, k) => `${k}${m.includes('$0') ? '$' : ''}${svc.usd}"`)
          .replace(/("(?:price|price_usd|price_usd_per_request)": )0\.\d+/g, `$1${svc.usd}`);
      }).join('\n');
      JSON.parse(after);
    }
    if (after !== before) { fs.writeFileSync(f, after); changed.push(f); }
  }
  return { now, changed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { now, changed } = await apply();
  for (const x of Object.values(now)) console.log(x.service, x.usd, x.description.length);
  console.log('changed:', changed.join(', ') || 'nothing');
}
