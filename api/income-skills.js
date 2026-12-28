// Income Skills Pack, US$9 in USDC on Base, paid straight to the public wallet (x402). Used by agents and by the
// "Buy" button on /income-skills. The file in store/ is encrypted; the key is only in the server's environment.
// Lost download: ?receipt=<code from the purchase>. The code cannot be derived from the public transaction.
import { readFileSync } from 'node:fs';
import { createDecipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { paidGet } from './_sell.js';

const key = () => Buffer.from(String(process.env.INCOME_PACK_KEY || '').trim(), 'hex');
function pack() {
  const k = key();
  if (k.length !== 32) throw new Error('pack key missing');
  const b = readFileSync(join(process.cwd(), 'store', 'pack.bin'));
  const d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  const zip = Buffer.concat([d.update(b.subarray(28)), d.final()]);
  return { filename: 'income-skills-pack.zip', sha256: createHash('sha256').update(zip).digest('hex'), skills: 166, zip_base64: zip.toString('base64') };
}
const seal = (id) => createHmac('sha256', key()).update(`income-skills:${id}`).digest('hex').slice(0, 32);
// The id is a hash of the buyer's signed payment, so every purchase gets its own code.
export const receiptFor = (header) => { const id = createHash('sha256').update(String(header)).digest('hex').slice(0, 16); return `${id}-${seal(id)}`; };
export function validReceipt(r) {
  const m = /^([0-9a-f]{16})-([0-9a-f]{32})$/.exec(r);
  return Boolean(m) && key().length === 32 && timingSafeEqual(Buffer.from(m[2]), Buffer.from(seal(m[1])));
}

const sell = paidGet({
  service: 'income-skills', name: 'Income Skills Pack', amount: '9000000',
  description: 'Eight routes to a first sale for people who use AI agents: 8 step-by-step playbooks with prompts and stop rules, and 166 original skills by Leandro Calado, from checking if an idea has buyers to pricing, sales pages, YouTube, shops, apps, freelancing and selling to companies. Text only, with an offline installer. No income promise. US$9 once, in USDC on Base. Returns a zip as base64.',
  tags: ['agent-skills', 'claude', 'marketing', 'business', 'download'],
  param: 'pack', example: 'income-skills', paramSchema: { type: 'string', enum: ['income-skills'], description: 'Always income-skills' },
  exampleOut: { paid: true, filename: 'income-skills-pack.zip', skills: 166, sha256: '...', zip_base64: '...' },
  parse: (v) => (v === 'income-skills' ? { input: v } : { error: 'Unknown pack, use pack=income-skills' }),
  run: async () => ({ delivered: true, body: pack() }),
});

export default async function handler(req, res) {
  const receipt = new URL(req.url || '/', 'https://leandrocaladoferreira.com').searchParams.get('receipt');
  if (receipt === null) {
    const header = req.headers['payment-signature'] || req.headers['x-payment'];
    const json = res.json;
    if (header) res.json = (j) => json.call(res, j?.paid ? { ...j, receipt: receiptFor(header) } : j);
    return sell(req, res);
  }
  res.setHeader('Cache-Control', 'no-store');
  if (!validReceipt(receipt)) return res.status(404).json({ error: 'That receipt code is not valid.' });
  try { return res.status(200).json({ redelivered: true, ...pack() }); } catch { return res.status(502).json({ error: 'The file is not available now. Try again in a minute.' }); }
}
