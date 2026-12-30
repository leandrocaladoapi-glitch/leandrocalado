// Core of GET /api/base64. Not a route. Downloads one public file and returns it as base64 with mime, size and sha256.
// Same address checks as web-read (every resolved address public, every redirect checked again). The bytes are held in
// memory for this one answer and never written anywhere.
import { createHash } from 'node:crypto';
import { checkUrl, get } from './_web-read.js';

const UA = 'Mozilla/5.0 (compatible; LeandroCaladoBase64/1.0; +https://leandrocaladoferreira.com/agents#base64)';
// A Vercel function answer is capped at 4.5 MB. 3 MiB of file is 4 MiB of base64, so it fits with the JSON around it.
export const MAX_FILE = 3 * 1024 * 1024;
// data_uri repeats the base64, so it is sent only while both still fit.
export const MAX_DATA_URI = 1536 * 1024;
const BUDGET_MS = 20000;

// q: the query, for the optional max_bytes (lower cap) and data_uri=0 (leave the data URI out).
export function parseFile(value, q) {
  const v = String(value || '').trim();
  if (!v) return { error: 'url is empty' };
  if (/\s/.test(v)) return { error: 'url takes one address per call' };
  const c = checkUrl(v);
  if (c.error) return c;
  let max = MAX_FILE;
  const m = q?.get?.('max_bytes');
  if (m !== null && m !== undefined && m !== '') {
    if (!/^\d{1,9}$/.test(m) || Number(m) < 1) return { error: 'max_bytes must be a whole number of bytes, 1 or more' };
    max = Math.min(Number(m), MAX_FILE);
  }
  const d = q?.get?.('data_uri');
  if (d && !['0', '1', 'true', 'false'].includes(d)) return { error: 'data_uri must be 0 or 1' };
  return { input: { url: c.url.href, max, dataUri: !(d === '0' || d === 'false') } };
}

const mb = (n) => `${Math.round((n / 1048576) * 100) / 100} MB`;

export async function encodeFile({ url, max = MAX_FILE, dataUri = true }, io = {}) {
  const fetcher = io.get || get;
  let r;
  try {
    r = await fetcher(new URL(url), Date.now() + BUDGET_MS, null, { maxBytes: max, tooLarge: `the file is larger than ${max === MAX_FILE ? '3 MB' : `${max} bytes`}`, headers: { 'user-agent': UA, accept: '*/*', 'accept-encoding': 'identity' } });
  } catch (e) {
    const reason = /not public|redirect|timed out|larger|encoding/.test(e.message) ? e.message : 'the file could not be downloaded';
    return { delivered: false, body: { count: 0, items: [], url, ok: false, error: reason } };
  }
  if (r.status !== 200) return { delivered: false, body: { count: 0, items: [], url, ok: false, error: `the server answered HTTP ${r.status}` } };
  const bytes = r.body;
  if (bytes.length > max) return { delivered: false, body: { count: 0, items: [], url, ok: false, error: `the file is larger than ${mb(max)}` } };
  const contentType = String(r.headers['content-type'] || 'application/octet-stream').slice(0, 200);
  const mime = contentType.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  const b64 = bytes.toString('base64');
  const withUri = dataUri && bytes.length <= MAX_DATA_URI;
  const item = {
    type: 'base64_encoded_url', url, final_url: r.url.href, content_type: contentType, mime, size_bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'), base64: b64, data_uri: withUri ? `data:${mime};base64,${b64}` : null,
    ...(dataUri && !withUri ? { data_uri_note: 'left out above 1.5 MB so the answer stays under the 4.5 MB response cap; build it as data:<mime>;base64,<base64>' } : {}),
  };
  return { delivered: true, body: { count: 1, items: [item], fetched_at: new Date().toISOString() } };
}
