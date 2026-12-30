// Writes the products of the store (api/income-skills.js) into the catalogs agents read. Price and text come from the
// live 402 of each product. Run after changing a product: node scripts/income-skills/catalog.mjs
import fs from 'node:fs';
import handler from '../../api/income-skills.js';
const SITE = 'https://leandrocaladoferreira.com';
const PRODUCTS = [['income-skills', 'Income Skills Pack: 166 skills and 8 playbooks, one download'], ['price-sheet', 'Agent API Price Sheet: 6,956 x402 routes with price and paying wallets, one download'], ['file-shop', 'USDC File Shop: starter code to sell files for USDC, one download']];
const terms = async (sku) => { let b; const res = { setHeader() {}, status() { return res; }, json(j) { b = j; } }; await handler({ method: 'GET', url: `/api/${sku}?pack=${sku}`, headers: {} }, res); return b; };
const save = (f, j, n) => fs.writeFileSync(f, JSON.stringify(j, null, n) + '\n');
const upsert = (list, item) => { const i = list.findIndex((x) => x.url === item.url); if (i < 0) list.push(item); else list[i] = item; };
for (const [sku, summary] of PRODUCTS) {
  const t = await terms(sku), a = t.accepts[0], url = t.resource.url, usd = (Number(a.amount) / 1e6).toFixed(2);
  const item = { accepts: [a], description: t.resource.description, method: 'GET', mimeType: 'application/json', payment: { asset: a.asset, network: a.network, payTo: a.payTo, protocol: 'x402' }, price: { amount: usd, currency: 'USD' }, tags: t.resource.tags, url };
  for (const f of ['public/.well-known/x402', 'public/.well-known/x402.json']) {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    upsert(j.endpoints, item); upsert(j.resources, item);
    if (j.resourceUrls && !j.resourceUrls.includes(url)) j.resourceUrls.push(url);
    save(f, j, 1);
  }
  const c = JSON.parse(fs.readFileSync('public/.well-known/ai-catalog.json', 'utf8'));
  upsert(c.resources, { type: 'agent-payable-endpoint', url, note: t.resource.description }); save('public/.well-known/ai-catalog.json', c, 2);
  const o = JSON.parse(fs.readFileSync('public/openapi.json', 'utf8')), T = { type: 'string' };
  o.paths[`/api/${sku}`] = { get: {
    operationId: { 'price-sheet': 'buyPriceSheet', 'file-shop': 'buyFileShopKit' }[sku] || 'buyIncomeSkillsPack', summary, description: `${t.resource.description} The answer has a receipt code that downloads the file again: ?receipt=<code>.`, tags: t.resource.tags,
    parameters: [{ name: 'pack', in: 'query', required: sku === 'income-skills', description: `Always ${sku}`, schema: { type: 'string', enum: [sku] }, example: sku }, { name: 'PAYMENT-SIGNATURE', in: 'header', required: false, schema: T }],
    responses: {
      200: { description: 'Paid answer (JSON)', content: { 'application/json': { schema: { type: 'object', properties: { paid: { type: 'boolean' }, filename: T, sha256: { type: 'string', description: 'sha256 of the zip' }, zip_base64: { type: 'string', description: 'The zip file, base64' }, receipt: { type: 'string', description: 'Downloads the file again, no new payment' }, settlement: { type: 'object' } } } } } },
      400: { $ref: '#/components/responses/BadRequest' }, 402: { $ref: '#/components/responses/PaymentRequired' }, 405: { $ref: '#/components/responses/MethodNotAllowed' }, 502: { description: 'The file could not be read; nothing charged' } },
    'x-payment-info': { price: { mode: 'fixed', currency: 'USD', amount: usd }, protocols: [{ x402: {} }], asset: a.asset, network: a.network, payTo: a.payTo }, security: [{ 'PAYMENT-SIGNATURE': [] }] } };
  save('public/openapi.json', o, 1);
}
