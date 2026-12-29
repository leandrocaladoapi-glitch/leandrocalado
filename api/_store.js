// One downloadable product, start to finish: 402 with its own price, payment straight to the public wallet, zip in the
// answer, and a receipt code that downloads it again. Not a route (Vercel skips api/_*.js).
// The files in store/ are encrypted; the key is only in the server's environment.
import { readFileSync } from 'node:fs';
import { createDecipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { paidGet } from './_sell.js';

const key = () => Buffer.from(String(process.env.INCOME_PACK_KEY || '').trim(), 'hex');

// sku: name of the product in the URL and in the receipt seal. bin: file in store/. info: fields sent next to the zip.
export function product({ sku, bin, filename, info, exampleOut, bare = false, ...sale }) {
  const file = () => {
    const k = key();
    if (k.length !== 32) throw new Error('pack key missing');
    const b = readFileSync(join(process.cwd(), 'store', bin));
    const d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const zip = Buffer.concat([d.update(b.subarray(28)), d.final()]);
    return { filename, sha256: createHash('sha256').update(zip).digest('hex'), ...info, zip_base64: zip.toString('base64') };
  };
  const seal = (id) => createHmac('sha256', key()).update(`${sku}:${id}`).digest('hex').slice(0, 32);
  // The id is a hash of the buyer's signed payment, so every purchase gets its own code.
  const receiptFor = (header) => { const id = createHash('sha256').update(String(header)).digest('hex').slice(0, 16); return `${id}-${seal(id)}`; };
  const validReceipt = (r) => {
    const m = /^([0-9a-f]{16})-([0-9a-f]{32})$/.exec(r);
    return Boolean(m) && key().length === 32 && timingSafeEqual(Buffer.from(m[2]), Buffer.from(seal(m[1])));
  };
  const sell = paidGet({
    service: sku, param: 'pack', example: sku, paramSchema: { type: 'string', enum: [sku], description: `Always ${sku}` },
    exampleOut: { paid: true, filename, ...info, sha256: '...', zip_base64: '...', receipt: '...' },
    // bare: the address without ?pack= is a complete request too.
    parse: (v) => (v === sku || (bare && !v) ? { input: sku } : { error: `Unknown pack, use pack=${sku}` }),
    run: async () => ({ delivered: true, body: file() }), ...sale,
  });
  async function handler(req, res) {
    const receipt = new URL(req.url || '/', 'https://leandrocaladoferreira.com').searchParams.get('receipt');
    if (receipt === null) {
      const header = req.headers['payment-signature'] || req.headers['x-payment'];
      const json = res.json;
      if (header) res.json = (j) => json.call(res, j?.paid ? { ...j, receipt: receiptFor(header) } : j);
      return sell(req, res);
    }
    res.setHeader('Cache-Control', 'no-store');
    if (!validReceipt(receipt)) return res.status(404).json({ error: 'That receipt code is not valid.' });
    try { return res.status(200).json({ redelivered: true, ...file() }); } catch { return res.status(502).json({ error: 'The file is not available now. Try again in a minute.' }); }
  }
  return { handler, receiptFor, validReceipt };
}
