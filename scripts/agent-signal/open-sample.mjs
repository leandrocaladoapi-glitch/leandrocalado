// Last build step: the open copy of the Agent Signal Feed becomes a sample (3 rows per list, totals kept).
// Works on dist/ only, so the daily update of public/agent-signal can keep writing the full file that
// the paid endpoint reads.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { markLookups } from '../../api/_agent-signal.js';

export const ROWS = 3;
const PAID = 'https://leandrocaladoferreira.com/api/agent-feed';

export function sampleJson(raw) {
  const full = markLookups(raw);
  const cut = (v) => (Array.isArray(v) ? v.slice(0, ROWS) : v);
  const block = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, cut(v)]));
  const rows = {};
  for (const b of ['risk', 'research']) for (const [k, v] of Object.entries(full[b] || {})) if (Array.isArray(v)) rows[`${b}.${k}`] = { here: Math.min(ROWS, v.length), full: v.length };
  return { ...full, sample: true, full_feed: { url: PAID, method: 'GET', price_usd: '0.005', payment: 'x402, USDC on Base', adds: 'every row of each list plus the 28-day attention forecast of every Trend Radar topic', rows }, risk: block(full.risk), research: block(full.research) };
}

// osvFailed: an older generator prints "0 OSV advisories" when the lookup failed.
export function sampleHtml(html, osvFailed = false) {
  return (osvFailed ? html.replace(/: 0 OSV advisories/g, ': lookup failed today') : html).replace(/<ul>([\s\S]*?)<\/ul>/g, (all, inner) => {
    const li = inner.match(/<li>[\s\S]*?<\/li>/g) || [];
    if (li.length <= ROWS) return all;
    return `<ul>${li.slice(0, ROWS).join('')}</ul>\n<p>${ROWS} of ${li.length} rows shown. Agents get all of them from <a href="/agents/signal.html">GET /api/agent-feed</a>, US$0.005 per call (x402, USDC on Base).</p>`;
  }).replace('Machine-readable feed: <a', 'Machine-readable sample: <a');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const json = 'dist/agent-signal/feed.json', page = 'dist/agent-signal.html';
  const full = JSON.parse(fs.readFileSync(json, 'utf8'));
  fs.writeFileSync(json, JSON.stringify(sampleJson(full), null, 1));
  fs.writeFileSync(page, sampleHtml(fs.readFileSync(page, 'utf8'), Boolean(full.risk.osv_error)));
  console.log('Agent Signal: open copy cut to a sample.');
}
