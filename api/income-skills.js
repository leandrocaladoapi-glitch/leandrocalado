// The store of the Zero Dollar Series: one product and one price per skill, so every dollar has an owner.
//   /api/income-skills?pack=income-skills  US$9  the skill pack (test-page sells it)
//   /api/price-sheet                       US$1  the Agent API Price Sheet (made with sheet-product), a rewrite in vercel.json
// Lost download: ?receipt=<code from the purchase>. The code cannot be derived from the public transaction.
import { product } from './_store.js';

const DOCS = 'https://leandrocaladoferreira.com/income-skills';
export const pack = product({
  sku: 'income-skills', bin: 'pack.bin', filename: 'income-skills-pack.zip', info: { skills: 166 }, docs: `${DOCS}#pack`,
  name: 'Income Skills Pack', amount: '9000000',
  description: 'Eight routes to a first sale for people who use AI agents: 8 step-by-step playbooks with prompts and stop rules, and 166 original skills by Leandro Calado, from checking if an idea has buyers to pricing, sales pages, YouTube, shops, apps, freelancing and selling to companies. Text only, with an offline installer. No income promise. US$9 once, in USDC on Base. Returns a zip as base64.',
  tags: ['agent-skills', 'claude', 'marketing', 'business', 'download'],
});
export const sheet = product({
  sku: 'price-sheet', bin: 'price-sheet.bin', filename: 'agent-api-price-sheet.zip', bare: true, docs: `${DOCS}/episode-2-x402-api-pricing`,
  info: { read_on: '2026-12-29', routes: 6956, topics: 22 },
  name: 'Agent API Price Sheet', amount: '1000000',
  description: 'What x402 APIs charge and how many wallets pay them: 6,956 routes from the Coinbase Bazaar with price, paying wallets and paid calls over 30 days, grouped in 22 topics. Excel calculator plus CSV. Use it before you set or change the price of an API that agents pay for. One reading, taken on 2026-12-29. US$1 once, in USDC on Base. Returns a zip as base64.',
  tags: ['x402', 'pricing', 'market-research', 'dataset', 'bazaar'],
});

export default function handler(req, res) {
  const u = new URL(req.url || '/', 'https://leandrocaladoferreira.com');
  const wantsSheet = u.pathname.endsWith('/price-sheet') || u.searchParams.get('sku') === 'price-sheet' || u.searchParams.get('pack') === 'price-sheet';
  return (wantsSheet ? sheet : pack).handler(req, res);
}
