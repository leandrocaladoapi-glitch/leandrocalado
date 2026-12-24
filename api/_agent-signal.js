// Data behind the paid Agent Signal Feed. Not a route (Vercel skips api/_*.js).
// The full daily file ships inside the function (vercel.json includeFiles). The open URL /agent-signal/feed.json
// serves only a sample, written by scripts/agent-signal/open-sample.mjs at the end of the build.
import fs from 'node:fs';
import path from 'node:path';

const FILE = path.join(process.cwd(), 'public', 'agent-signal', 'feed.json');
const RADAR = 'https://raw.githubusercontent.com/leandrocaladoapi-glitch/leandrocalado/trend-data/radar.json';
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The daily file, or null when it is missing or has no risk block.
export function dailyFile() {
  try { const f = JSON.parse(fs.readFileSync(FILE, 'utf8')); return f?.risk ? f : null; } catch { return null; }
}

// The paid product: the daily file plus one forecast row per Trend Radar topic. Null if any part is missing,
// so the caller answers 503 and never charges for half a feed.
export async function paidFeed() {
  const file = dailyFile();
  if (!file) return null;
  try {
    const r = await fetch(RADAR, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const d = await r.json();
    const topics = (d.items || []).map((i) => ({ item: slug(i.name), name: i.name, category: i.category, views_last28: i.views_last28, views_next28: i.views_next28, change: i.change, change_low: i.change_low, change_high: i.change_high, signal: i.signal }));
    if (!topics.length) return null;
    return { ...file, attention: { generated_at: d.generated_at, data_through: d.data_through, horizon_days: d.horizon_days, model: d.model, metric: d.metric, backtest: d.backtest, count: topics.length, topics } };
  } catch { return null; }
}
