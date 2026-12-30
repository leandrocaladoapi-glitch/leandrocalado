// node scripts/mcp/test.mjs
// The MCP server over the paid x402 APIs, with facilitator and data mocked: free tools, 402 terms, paid call,
// bad calls that must never reach a facilitator, and every public catalog agreeing with the price in the 402.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import handler, { TOOLS, mcpPriced, probeTool } from '../../api/mcp.js';
import { priceNow, usdOf } from '../../api/_x402.js';

let facilitator = 0, settle = true;
globalThis.fetch = async (url) => {
  const j = (o) => ({ ok: true, status: 200, json: async () => o });
  if (/\/verify$/.test(url)) { facilitator++; return j({ isValid: true, payer: '0xabc' }); }
  if (/\/settle$/.test(url)) { facilitator++; return j(settle ? { success: true, transaction: '0xtx', network: 'eip155:8453', payer: '0xabc' } : { success: false, errorReason: 'insufficient_funds' }); }
  if (/radar\.json$/.test(url)) return j({ data_through: '2026-12-21', generated_at: '2026-12-22T16:40:50+00:00', items: [{ name: 'ChatGPT', category: 'AI tools', history: [1, 2] }] });
  if (/osv\.dev/.test(url)) return j({});
  if (/deps\.dev.*versions/.test(url)) return j({ licenses: ['MIT'] });
  if (/deps\.dev/.test(url)) return j({ versions: [{ versionKey: { version: '1.0.0' }, isDefault: true }] });
  if (/list=1$/.test(url)) return j({ items: [{ item: 'chatgpt', name: 'ChatGPT', category: 'AI tools' }] });
  if (/feed\.json$/.test(url)) return j({ feed: 'agent-signal-feed', risk: { kev_total: 1 } });
  throw new Error(`unexpected fetch ${url}`);
};
async function send(body, method = 'POST', headers = {}) {
  const out = { status: 200, headers: {} };
  const res = { setHeader(k, v) { out.headers[k] = v; return res; }, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, end() { return res; } };
  await handler({ method, headers, body }, res);
  return out;
}
const rpc = async (method, params) => (await send({ jsonrpc: '2.0', id: 1, method, params })).json;
const call = async (name, args, payment) => (await rpc('tools/call', { name, arguments: args, ...(payment ? { _meta: { 'x402/payment': payment } } : {}) })).result;

assert.equal((await rpc('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18');
assert.equal((await rpc('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-11-25');
assert.equal((await rpc('tools/list')).result.tools.length, 16);
assert.equal((await rpc('nope')).error.code, -32601);
assert.equal((await rpc('tools/call', { name: 'nope' })).error.code, -32602);
// Payment-gated registries probe with a GET or an empty POST: both get the x402 terms of the cheapest paid tool and
// how to call tools/list. An SSE GET keeps the 405 of the MCP spec. Nothing reaches a facilitator without payment.
{
  const cheap = probeTool(), usd = (t) => Number(mcpPriced(t.description).match(/US\$(0\.\d+) per call/)[1]);
  assert.ok(TOOLS.every((t) => !/US\$0\.\d+ per call/.test(t.description) || usd(t) >= usd(cheap)), cheap.name);
  for (const [body, method] of [[undefined, 'GET'], [undefined, 'POST'], ['', 'POST'], [Buffer.alloc(0), 'POST'], [{}, 'POST']]) {
    const r = await send(body, method);
    assert.equal(r.status, 402, `${method} ${JSON.stringify(body)}`);
    assert.equal(r.json.x402Version, 2);
    assert.equal(r.json.accepts[0].network, 'eip155:8453');
    assert.equal(r.json.accepts[0].payTo, '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7');
    assert.equal(r.json.accepts[0].amount, String(Math.round(usd(cheap) * 1e6)));
    assert.ok(r.headers['PAYMENT-REQUIRED']);
    assert.deepEqual(r.json.mcp.list_tools, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  }
  assert.equal(facilitator, 0);
  assert.equal((await send(undefined, 'GET', { accept: 'text/event-stream' })).status, 405);
  // Paying the probe terms buys the cheapest tool's example call.
  const terms = (await send(undefined, 'POST')).json.accepts[0];
  const paid = await send(undefined, 'POST', { 'payment-signature': Buffer.from(JSON.stringify({ x402Version: 2, accepted: terms, payload: {} })).toString('base64') });
  assert.equal(paid.status, 200, JSON.stringify(paid.json));
  assert.equal(paid.json.paid, true);
  assert.ok(paid.headers['PAYMENT-RESPONSE']);
  facilitator = 0;
}
assert.equal((await send('{')).status, 400);
assert.equal((await send({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
assert.equal((await call('list_forecast_topics', {})).structuredContent.count, 1);

const ARGS = { sql_write_gate: { sql: "DELETE FROM orders WHERE status = 'test'", writable_tables: ['orders'], max_rows: 20 }, check_load_receipt: { keys: { expected: 10, loaded: 9 } }, search_topics: { q: 'chatgpt' }, get_attention_forecast: { item: 'chatgpt' }, get_agent_signal_feed: {}, check_packages: { packages: 'npm:good@1.0.0' } };
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../../public/${p}`, import.meta.url)));
const x402 = read('.well-known/x402'), openapi = read('openapi.json'), market = read('x402market-manifest.json');
for (const [name, args] of Object.entries(ARGS)) {
  const t = TOOLS.find((x) => x.name === name);
  facilitator = 0;
  const due = await call(name, args);
  assert.equal(due.isError, true);
  assert.deepEqual(JSON.parse(due.content[0].text), due.structuredContent);
  const a = due.structuredContent.accepts[0], usd = Number(a.amount) / 1e6;
  assert.equal(facilitator, 0, 'terms never call a facilitator');
  // x402 schema: service name and tags up to 32 ASCII characters, at most 5 tags. With more, the official
  // @x402/mcp client discards the terms and never pays.
  const { serviceName, tags } = due.structuredContent.resource;
  assert.match(serviceName, /^[\x20-\x7e]{1,32}$/);
  // Coinbase refuses verify and settle above 500 characters (docs.cdp.coinbase.com/x402/seller/get-discovered).
  const { description } = due.structuredContent.resource;
  assert.ok(description && description.length <= 500, `${name}: description has ${description?.length} characters`);
  assert.ok(tags.length <= 5, `${name}: ${tags.length} tags`);
  for (const tag of tags) assert.match(tag, /^[\x20-\x7e]{1,32}$/);
  // Same price everywhere.
  const url = `https://leandrocaladoferreira.com${t.path}`;
  assert.equal(Number(x402.resources.find((r) => r.url === url).price.amount), usd);
  assert.equal(Number(openapi.paths[t.path][t.method.toLowerCase()]['x-payment-info'].price.amount), usd);
  assert.equal(Number(market.tools.find((r) => r.url === url).price), usd);
  assert.ok(mcpPriced(t.description).includes(`US$${usd} per call`), name);

  const payment = { x402Version: 2, resource: due.structuredContent.resource, accepted: a, payload: {} };
  settle = true;
  const paid = await call(name, args, payment);
  assert.ok(!paid.isError, `${name}: ${paid.content[0].text}`);
  assert.equal(paid.structuredContent.paid, true);
  assert.equal(paid._meta['x402/payment-response'].transaction, '0xtx');
  settle = false;
  const failed = await call(name, args, payment);
  assert.equal(failed.isError, true);
  assert.equal(failed.structuredContent.accepts[0].amount, a.amount, 'failed settlement returns terms, not the product');
}

// SQL Write Gate takes a batch over MCP too, and a call with neither sql nor statements is refused before the terms.
settle = true;
const lot = { statements: ["DELETE FROM orders WHERE id = 1", 'DROP TABLE orders'], writable_tables: ['orders'], max_rows: 20 };
const lotDue = (await call('sql_write_gate', lot)).structuredContent;
const lotPaid = await call('sql_write_gate', lot, { x402Version: 2, accepted: lotDue.accepts[0], payload: {} });
assert.deepEqual(lotPaid.structuredContent.statements.map((s) => s.verdict), ['needs_count', 'block']);
facilitator = 0;
assert.equal((await call('sql_write_gate', { writable_tables: ['orders'], max_rows: 20 }, { x402Version: 2, accepted: lotDue.accepts[0], payload: {} })).isError, true);
assert.equal(facilitator, 0);

// Table Extract: same price everywhere, terms only.
const te = (await call('extract_tables', { url: 'https://example.com' })).structuredContent;
assert.equal(te.accepts[0].amount, priceNow('2000'));
assert.ok(te.resource.description.length <= 500 && te.resource.tags.length <= 5);
assert.equal(x402.resources.find((r) => r.url === te.resource.url).price.amount, usdOf(priceNow('2000')));
assert.equal(openapi.paths['/api/table-extract'].get['x-payment-info'].price.amount, usdOf(priceNow('2000')));
assert.equal(market.tools.find((r) => r.url === te.resource.url).price, usdOf(priceNow('2000')));

// Weather: same price everywhere, terms only (the paid path is in scripts/weather/test.mjs).
const we = (await call('get_weather', { q: 'Berlin' })).structuredContent;
assert.equal(we.accepts[0].amount, priceNow('2000'));
assert.equal(x402.resources.find((r) => r.url === we.resource.url).price.amount, usdOf(priceNow('2000')));
assert.equal(openapi.paths['/api/weather'].get['x-payment-info'].price.amount, usdOf(priceNow('2000')));
assert.equal(market.tools.find((r) => r.url === we.resource.url).price, usdOf(priceNow('2000')));

// Uptime Check, Company Name Check and Exchange Rate: same price everywhere, terms only (paid path in scripts/web-checks/test.mjs).
for (const [tool, args, path, units] of [['check_uptime', { url: 'https://example.com' }, '/api/uptime-check', '10000'], ['check_company_name', { company_name: 'Acme Robotics' }, '/api/name-check', '20000'], ['get_exchange_rates', { pair: 'USD-EUR' }, '/api/exchange-rate', '10000'], ['get_token_risk', { token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' }, '/api/token-risk', '20000']]) {
  const due = (await call(tool, args)).structuredContent, usd = usdOf(units);
  assert.equal(due.accepts[0].amount, units, tool);
  assert.equal(due.resource.url, `https://leandrocaladoferreira.com${path}`);
  assert.equal(x402.resources.find((r) => r.url === due.resource.url).price.amount, usd);
  assert.equal(openapi.paths[path].get['x-payment-info'].price.amount, usd);
  assert.equal(market.tools.find((r) => r.url === due.resource.url).price, usd);
}

// Web Read: same price everywhere, checked on the terms only (the paid path opens real sockets).
const wr = (await call('read_web_pages', { url: 'https://example.com' })).structuredContent;
assert.equal(wr.accepts[0].amount, priceNow('2000'));
assert.ok(wr.resource.description.length <= 500 && wr.resource.tags.length <= 5);
assert.equal(x402.resources.find((r) => r.url === wr.resource.url).price.amount, usdOf(priceNow('2000')));
assert.equal(openapi.paths['/api/web-read'].get['x-payment-info'].price.amount, usdOf(priceNow('2000')));
assert.equal(market.tools.find((r) => r.url === wr.resource.url).price, usdOf(priceNow('2000')));

facilitator = 0; settle = true;
const pay = { x402Version: 2, accepted: {}, payload: {} };
for (const [n, a] of [['sql_write_gate', { sql: 'SELECT 1' }], ['sql_write_gate', { sql: 'SELECT 1', writable_tables: [], max_rows: -1 }], ['check_load_receipt', {}], ['check_load_receipt', { keys: { expected: 1, loaded: -1 } }], ['search_topics', {}], ['check_uptime', { url: 'http://127.0.0.1/' }], ['check_company_name', { company_name: '!' }], ['get_exchange_rates', { pair: 'dollars' }], ['get_token_risk', { token: '0x1234' }], ['get_token_risk', { token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', chain: 'ethereum' }], ['check_packages', { packages: 'lodash' }], ['read_web_pages', { url: 'http://127.0.0.1/' }], ['extract_tables', { url: 'http://127.0.0.1/' }], ['read_web_pages', { url: 'http://[::1]/' }], ['search_topics', { q: ' ' }], ['search_topics', { q: 'x', list: '1' }], ['get_attention_forecast', { item: 'no-such-topic' }], ['get_attention_forecast', []]]) {
  for (const p of [undefined, pay]) {
    const r = await call(n, a, p);
    assert.equal(r.isError, true);
    assert.equal(r.structuredContent, undefined, 'a bad call must not ask for payment');
  }
}
// An empty call, the way directories open a tool, learns the price and gets a call that works; the example is accepted.
for (const t of (await rpc('tools/list')).result.tools.filter((x) => !['get_agent_signal_feed', 'list_forecast_topics'].includes(x.name))) {
  const r = await call(t.name, {}), said = JSON.parse(r.content[0].text);
  assert.equal(r.structuredContent, undefined, t.name);
  assert.equal(said.charged, false, t.name);
  const due = (await call(t.name, said.example_arguments)).structuredContent;
  assert.equal(said.price_usd, usdOf(due.accepts[0].amount), t.name);
}
assert.equal(facilitator, 0);
console.log('mcp: ok');
