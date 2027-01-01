// Keeps the sentences that count or list services true in every catalog, and describes the one-address-per-item routes
// in openapi.json. Source: /.well-known/x402 (services, prices), api/attention-forecast.js and api/mcp.js (tool names).
//   node scripts/catalogs/apply.mjs           writes the files
//   node scripts/catalogs/apply.mjs --check   fails if a file is out of date
import fs from 'node:fs';
import { CURRENCIES, itemPaths } from '../../api/_items.js';

const check = process.argv.includes('--check'), stale = [];
const read = (f) => fs.readFileSync(f, 'utf8');
const save = (f, text) => { if (read(f) === text) return; if (check) stale.push(f); else { fs.writeFileSync(f, text); console.log('updated', f); } };
const saveJson = (f, j, n) => save(f, JSON.stringify(j, null, n) + (read(f).endsWith('\n') ? '\n' : ''));
const SITE = 'https://leandrocaladoferreira.com';
const NAMES = { 'package-check': 'Package Check', 'web-read': 'Web Read', 'table-extract': 'Table Extract', weather: 'Weather', 'uptime-check': 'Uptime Check',
  'name-check': 'Company Name Check', 'exchange-rate': 'Exchange Rate', 'dns-lookup': 'DNS Lookup', 'email-check': 'Email Check', 'prompt-injection': 'Prompt Injection Check', 'paper-search': 'Paper Search',
  'tech-stack': 'Tech Stack Detect', base64: 'URL to Base64', 'token-risk': 'Token Risk', 'sql-write-gate': 'SQL Write Gate', 'load-receipt': 'Load Receipt',
  'sql-cases': 'SQL Cases', 'agent-search': 'Agent Topic Search', 'attention-forecast': 'Attention Forecast', 'agent-feed': 'Agent Signal Feed' };
const FILES = { 'price-sheet': 'Agent API Price Sheet', 'income-skills': 'Income Skills Pack', 'file-shop': 'USDC File Shop' };

const price = Object.fromEntries(JSON.parse(read('public/.well-known/x402')).resources.map((r) => [r.url.split('/api/')[1], r.price.amount]));
for (const s of Object.keys(price)) if (!NAMES[s] && !FILES[s]) throw new Error(`name ${s} in scripts/catalogs/apply.mjs`);
const count = Object.keys(NAMES).length, list = (o) => Object.entries(o).map(([s, n]) => `${n} (US$${price[s].replace(/\.00$/, '')})`).join(', ');
const pairs = itemPaths().filter((p) => p.includes('/exchange-rate/')).length, towns = itemPaths().length - pairs;

// openapi.json: the summary, and one path template per family of fixed addresses.
const o = JSON.parse(read('public/openapi.json'));
o.info.description = `${count} pay-per-call JSON APIs for AI agents, paid with x402 in USDC on Base, no account or API key: ${list(NAMES)}. `
  + `Exchange Rate and Weather also have one address per currency pair and per city, with no input. ${Object.keys(FILES).length} files are sold once each at a fixed price: ${list(FILES)}. `
  + `All the per-call APIs but SQL Cases are also tools on an MCP server at ${SITE}/api/mcp.`;
const ASK = ' GET /api/uptime-check?url= says if a site is up (US$0.01). GET /api/name-check?company_name= checks a name in domains, GitHub, npm and PyPI (US$0.02). GET /api/exchange-rate?pair= returns up to 20 ECB rates (US$0.01), and GET /api/exchange-rate/usd-eur returns one pair (US$0.005).';
if (!o.info['x-guidance'].includes(ASK)) o.info['x-guidance'] = o.info['x-guidance'].replace(' GET /api/attention-forecast?item=', `${ASK} GET /api/attention-forecast?item=`);
const template = (family, name, operationId, summary, description, usd, param) => {
  const op = structuredClone(o.paths[`/api/${family}`].get);
  Object.assign(op, { operationId, summary, description });
  op.parameters = [{ name, in: 'path', required: true, ...param }, ...op.parameters.filter((p) => p.in === 'header')];
  op['x-payment-info'].price.amount = usd;
  delete op.responses['400'];
  op.responses['404'] = { description: 'Address not in the list; nothing charged' };
  o.paths[`/api/${family}/{${name}}`] = { get: op };
};
template('exchange-rate', 'pair', 'getExchangeRateForPair', 'One official daily exchange rate, one address per pair',
  `One currency pair per address, no query: GET /api/exchange-rate/usd-eur. Returns the official daily rate, the inverse and its date. ${pairs} pairs of ${CURRENCIES.length} currencies, from the European Central Bank reference rates, free on its site. Not for trading. US$0.005 per call in USDC on Base. For two or more pairs, /api/exchange-rate takes 20 in one call for US$0.01.`,
  '0.005', { description: `Two different codes joined by a hyphen, lowercase or uppercase. Codes: ${CURRENCIES.join(', ')}`, schema: { type: 'string', pattern: '^[A-Za-z]{3}-[A-Za-z]{3}$' }, example: 'usd-eur' });
template('weather', 'city', 'getWeatherForCity', 'Weather for one city, one address per city',
  `One city per address, no query: GET /api/weather/tokyo-jp. Returns current weather, the next 24 hours and a daily forecast. ${towns} of the biggest cities; every address is in resourceUrls of ${SITE}/.well-known/x402. Data: MET Norway. US$0.001 per call in USDC on Base. For any other place, or up to 10 in one call at the same price, use /api/weather.`,
  '0.001', { description: 'City name and two-letter country code, joined by hyphens', schema: { type: 'string' }, example: 'tokyo-jp' });
saveJson('public/openapi.json', o, 1);

// ai-catalog.json: how many endpoints, which MCP tools.
const tools = [...read('api/mcp.js').matchAll(/^ {2}\{ name: '(\w+)'/gm)].map((m) => m[1]).filter((t) => t !== 'list_forecast_topics');
const a = JSON.parse(read('public/.well-known/ai-catalog.json')), entry = (t) => a.resources.find((r) => r.type === t);
entry('openapi').note = `OpenAPI 3.1 contract of the ${count} pay-per-call x402 APIs and ${Object.keys(FILES).length} paid files`;
entry('mcp-server').note = `MCP server (Streamable HTTP, no account) with ${tools.length} of the paid APIs as tools: ${tools.join(', ')}, plus the free list_forecast_topics. Paid tools return x402 terms first; repeat the call with _meta["x402/payment"]. Same prices as the HTTP endpoints.`;
saveJson('public/.well-known/ai-catalog.json', a, 2);

// Two files written by hand: only the sentence changes.
const swap = (f, re, text) => { const s = read(f); if (!re.test(s)) throw new Error(`${f}: sentence not found`); save(f, s.replace(re, () => text)); };
swap('public/.well-known/agent-card.json', /"[^"]* pay-per-call APIs for buyer agents, same owner declared: [^"]*?, paid robot-to-robot/, `"${count} pay-per-call APIs for buyer agents, same owner declared: ${list(NAMES)}, paid robot-to-robot`);
swap('public/.well-known/x402-service.json', /\S+ more pay-per-call APIs on the same domain/, `${count - 1} more pay-per-call APIs on the same domain`);

// Attention Forecast: the catalogs say what the 402 says.
const said = read('api/attention-forecast.js').match(/^const DESCRIPTION = '(.*)';$/m)[1];
if (said.length > 500) throw new Error('attention-forecast: description over 500 characters');
for (const f of ['public/.well-known/x402', 'public/.well-known/x402.json', 'public/.well-known/ai-catalog.json', 'public/.well-known/agent-card.json', 'public/x402market-manifest.json', 'public/openapi.json'])
  save(f, read(f).replace(/Daily 28-day public-attention forecast for one topic:[^"]*?\?list=1\./g, () => said));
for (const f of ['public/.well-known/x402', 'public/.well-known/x402.json', 'public/.well-known/ai-catalog.json', 'public/x402market-manifest.json'])
  if (!read(f).includes(said)) throw new Error(`${f}: attention-forecast description differs from the 402`);
if (stale.length) { console.error(`out of date, run node scripts/catalogs/apply.mjs: ${stale.join(', ')}`); process.exit(1); }
console.log(`catalogs: ok (${count} APIs, ${tools.length} paid MCP tools)`);
