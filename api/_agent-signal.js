// Data behind the paid Agent Signal Feed. Not a route (Vercel skips api/_*.js).
// The daily file is written every morning by .github/workflows/trend-radar.yml to the trend-data branch
// (agent-signal/feed.json). The copy that ships inside the function (vercel.json includeFiles) is the fallback,
// so a failed fetch never stops a sale. The open URL /agent-signal/feed.json serves only a sample, written by
// scripts/agent-signal/open-sample.mjs at the end of the build.
import fs from 'node:fs';
import path from 'node:path';

const FILE = path.join(process.cwd(), 'public', 'agent-signal', 'feed.json');
const RADAR = 'https://raw.githubusercontent.com/leandrocaladoapi-glitch/leandrocalado/trend-data/radar.json';
const DAILY = 'https://raw.githubusercontent.com/leandrocaladoapi-glitch/leandrocalado/trend-data/agent-signal/feed.json';
// A "daily" feed older than this is flagged in ?health=1 (the file stopped on 26/12/2026 and nobody saw it).
export const STALE_HOURS = 36;
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The daily file comes from a generator that may be older than PR #151: it has no lookup_ok, and on a failed OSV
// query it writes 0 advisories plus osv_error (21/12/2026). Here a failed lookup is always null with lookup_ok:false.
export function markLookups(file) {
  const { risk } = file;
  if (!Array.isArray(risk?.agent_packages_osv)) return file;
  const rows = risk.agent_packages_osv.map((p) => {
    const ok = p.lookup_ok ?? !risk.osv_error;
    return { ...p, advisory_count: ok ? p.advisory_count : null, lookup_ok: ok };
  });
  return { ...file, risk: { ...risk, agent_packages_osv: rows } };
}

const usable = (f) => Boolean(f?.risk) && Number.isFinite(Date.parse(f?.generated_at));

// The copy shipped with the deploy, or null when it is missing or has no risk block.
export function dailyFile() {
  try { const f = JSON.parse(fs.readFileSync(FILE, 'utf8')); return f?.risk ? markLookups(f) : null; } catch { return null; }
}

// The newest daily file: the trend-data branch when it answers and is not older than the deploy copy,
// otherwise the deploy copy. Kept for 10 minutes per function instance.
let cache = null;
export function resetLatestCache() { cache = null; }
export async function latestFile(now = Date.now()) {
  if (cache && now - cache.at < 6e5) return cache;
  const bundled = dailyFile();
  let remote = null;
  try {
    const r = await fetch(DAILY, { signal: AbortSignal.timeout(5000) });
    if (r.ok) { const j = await r.json(); if (usable(j)) remote = markLookups(j); }
  } catch { /* deploy copy below */ }
  const useRemote = remote && (!usable(bundled) || Date.parse(remote.generated_at) >= Date.parse(bundled.generated_at));
  const file = useRemote ? remote : (usable(bundled) ? bundled : null);
  cache = { at: now, file, source: file ? (useRemote ? 'trend-data' : 'deploy') : null };
  return cache;
}

// Age of the file in hours and whether it passed STALE_HOURS. Null without a file.
export function freshness(file, now = Date.now()) {
  if (!usable(file)) return null;
  const hours = (now - Date.parse(file.generated_at)) / 36e5;
  return { age_hours: Math.round(hours * 10) / 10, stale: hours > STALE_HOURS };
}

// What a payment buys right now, shown in the 402 for free: file date, row counts and how new the rows are.
// A returning agent compares generated_at with its last copy and skips the payment when nothing changed.
export function feedToday(file, now = Date.now()) {
  if (!file) return null;
  const kev = file.risk.kev_recent || [], osv = file.risk.agent_packages_osv || [], arxiv = file.research?.arxiv_recent || [];
  const newest = (dates) => dates.filter(Boolean).sort().pop() || null;
  const day = (n) => new Date(now + n * 864e5).toISOString().slice(0, 10);
  const added = newest(kev.map((k) => k.date_added));
  return {
    generated_at: file.generated_at,
    kev: { rows: kev.length, newest_date_added: added, added_on_that_date: kev.filter((k) => added && k.date_added === added).length, due_in_next_7_days: kev.filter((k) => k.due >= day(0) && k.due <= day(7)).length },
    osv: { packages: osv.length, lookups_ok: osv.filter((p) => p.lookup_ok).length },
    arxiv: { rows: arxiv.length, newest_published: newest(arxiv.map((a) => a.published)) },
  };
}

// The paid product: the daily file plus one forecast row per Trend Radar topic. Null if any part is missing,
// so the caller answers 503 and never charges for half a feed.
export async function paidFeed() {
  const { file } = await latestFile();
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
