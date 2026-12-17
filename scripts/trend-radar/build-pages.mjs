// Trend Radar: static pages with today's numbers already in the HTML (runs inside `npm run build`).
//
// Generates, from the radar.json the daily workflow writes to the "trend-data" branch:
//   dist/trend-radar/<item>.html            one page per item (28-day forecast, weekly table, chart)
//   dist/trend-radar/sector/<sector>.html   one ranking page per sector
//   a static "today's top 20" block inside dist/trend-radar.html
//   entries in dist/sitemap.xml (lastmod = data date), dist/llms.txt and dist/llms-full.txt
//
// If radar.json cannot be downloaded, the build does NOT fail: pages are generated from
// watchlist.json without numbers ("forecast loading") and the browser fills them in.
//
// Env (all optional):
//   TREND_RADAR_FILE=path      use a local radar.json (tests)
//   TREND_RADAR_OFFLINE=1      force the no-data fallback (tests)
//   TREND_RADAR_REF=<sha>      trend-data commit to read (set by the daily workflow)
//   VERCEL_GIT_COMMIT_MESSAGE  if it contains "trend-data@<sha>", that commit is read first
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const SITE = 'https://leandrocaladoferreira.com';
const REPO = 'leandrocaladoapi-glitch/leandrocalado';
const RAW = (ref) => `https://raw.githubusercontent.com/${REPO}/${ref}/radar.json`;
const LIVE_DATA = RAW('trend-data');
const PUBLISHED = '2026-12-17';
const WATCHLIST = JSON.parse(fs.readFileSync('scripts/trend-radar/watchlist.json', 'utf8'));
const SECTOR_ORDER = Object.keys(WATCHLIST);
const MAIN_SECTOR = 'Data and AI engineering';

// ---------- helpers (slug must match the anchors used by public/trend-radar.html) ----------
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pretty = (n) => String(n).replace(/^I(Phone|Pad|Pod|Mac)/, 'i$1');
const displayName = (t) => pretty(t.split(' (')[0]);
const isMarket = (cat) => /attention, not price/.test(cat);
const shortSector = (cat) => cat.replace(/ \(attention, not price\)/, '');
const sectorSlug = (cat) => slug(shortSector(cat));
const pc = (x) => { const v = Math.round(x * 100); return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + '%'; };
const cls = (x) => (x >= 0.10 ? 'up' : x <= -0.10 ? 'down' : 'flat');
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));
const num = (n) => Number(n).toLocaleString('en-US');
const avg = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const addDays = (iso, d) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t; };
const day = (t) => `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`;
const longDate = (iso) => { const t = new Date(iso + 'T00:00:00Z'); return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}, ${t.getUTCFullYear()}`; };
const signalLabel = (it) => (it.signal === 'rising' ? 'Rising' : it.signal === 'cooling' ? 'Cooling' : 'Steady');

// ---------- data ----------
async function getJson(url, ms = 15000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'trend-radar-build', Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}
const valid = (d) => d && Array.isArray(d.items) && d.items.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.data_through || '')
  && d.items.every((it) => it.name && it.category && Array.isArray(it.forecast) && it.forecast.length >= 28 && Array.isArray(it.history));

async function loadRadar() {
  if (process.env.TREND_RADAR_OFFLINE) return null;
  if (process.env.TREND_RADAR_FILE) {
    const d = JSON.parse(fs.readFileSync(process.env.TREND_RADAR_FILE, 'utf8'));
    return valid(d) ? d : null;
  }
  const refs = [];
  const m = (process.env.VERCEL_GIT_COMMIT_MESSAGE || '').match(/trend-data@([0-9a-f]{7,40})/);
  if (m) refs.push(m[1]);
  if (/^[0-9a-f]{7,40}$/.test(process.env.TREND_RADAR_REF || '')) refs.push(process.env.TREND_RADAR_REF);
  try { refs.push((await getJson(`https://api.github.com/repos/${REPO}/commits/trend-data`)).sha); } catch { /* rate limit: use the branch */ }
  refs.push('trend-data');
  for (const ref of [...new Set(refs)]) {
    try {
      const d = await getJson(RAW(ref));
      if (valid(d)) { console.log(`Trend Radar: radar.json from trend-data (${ref.slice(0, 12)}), data through ${d.data_through}.`); return d; }
    } catch (e) { console.warn(`Trend Radar: could not read radar.json at ${ref.slice(0, 12)} (${e.message}).`); }
  }
  return null;
}

// ---------- page chrome ----------
const CSS = `*{box-sizing:border-box}body{margin:0;background:#0b0e12;color:#e9edf2;font:17px/1.6 system-ui,-apple-system,sans-serif}a{color:#ffad6a;text-underline-offset:4px}a:hover{color:#ffd4b2}header,main,footer{max-width:1080px;margin:auto;padding:24px}header{display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid #28303b}header a{text-decoration:none;font-size:14px}h1,h2,h3{line-height:1.15;letter-spacing:-.03em}h1{font-size:clamp(32px,5vw,54px);margin:10px 0 16px}h2{font-size:28px;margin-top:48px}.eyebrow{font:12px/1.5 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.15em;color:#ffad6a}.lead{font-size:20px;color:#b8c2d0;max-width:820px}.muted{color:#9eabba}.small{font-size:14px}nav.crumbs{font-size:14px;color:#9eabba}nav.crumbs a{color:#c3ccd6}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:26px 0}.stat{border:1px solid #29333f;background:#11161e;border-radius:8px;padding:16px}.stat b{display:block;font-size:26px;letter-spacing:-.02em}.stat span{color:#9eabba;font-size:13px}.up{color:#8bd5ad}.down{color:#ffa09b}.flat{color:#c3ccd6}
svg.chart{display:block;width:100%;height:220px;margin:18px 0 6px;background:#11161e;border:1px solid #29333f;border-radius:8px}.legend{font-size:13px;color:#9eabba}
table{border-collapse:collapse;width:100%;margin:12px 0}th,td{padding:10px 8px;text-align:left;border-bottom:1px solid #29333f;font-size:15px}th{color:#a6b8cc;font-size:12px;text-transform:uppercase;letter-spacing:.08em}td.n,th.n{text-align:right;white-space:nowrap}
.reading{max-width:840px}.reading p,.reading li{color:#c3ccd6}.notice{border-left:3px solid #ffad6a;padding:14px 22px;background:#17191b;color:#c3ccd6;margin:24px 0}.button{display:inline-block;padding:12px 20px;border:1px solid #ffad6a;border-radius:6px;text-decoration:none;font-weight:650;background:#ffad6a;color:#131619}
ul.links{columns:2;padding-left:18px}ul.links li{margin:4px 0;break-inside:avoid}footer{margin-top:60px;border-top:1px solid #29333f;font-size:13px;color:#9eabba}a:focus-visible{outline:3px solid #fff;outline-offset:4px}
@media(max-width:800px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}ul.links{columns:1}header{flex-direction:column;gap:8px}.lead{font-size:18px}}`;

const AUTHOR = { '@type': 'Person', name: 'Leandro Calado', url: `${SITE}/about` };

function page({ title, description, canonical, jsonld, body, noindex = false, script = '' }) {
  return `<!doctype html><html lang="en"><head>
<script defer src="https://cloud.umami.is/script.js" data-website-id="de44af2a-4e8f-485e-a3f8-59cd9f1dfa7d"></script>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="author" content="Leandro Calado">${noindex ? '\n<meta name="robots" content="noindex,follow">' : ''}
<link rel="canonical" href="${canonical}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}"><meta property="og:type" content="website"><meta name="twitter:card" content="summary">
<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>
<style>${CSS}</style>
</head><body><header><a href="/">LEANDRO CALADO FERREIRA</a><nav><a href="/trend-radar">Trend Radar</a> · <a href="/bounties">Bounties</a> · <a href="/books">Books</a> · <a href="/about">About</a></nav></header>
<main>
${body}
</main>
<footer>© 2026 Leandro Calado Ferreira · Data engineering, AI and autonomous agents, tested on real data. · Data: Wikimedia pageviews (CC0) · Model: TimesFM 2.5 (Apache-2.0) · <a href="/trend-radar">Trend Radar</a> · <a href="/feed.xml">RSS feed</a></footer>
${script}<script defer src="/contador.js"></script></body></html>
`;
}

const crumbs = (list) => `<nav class="crumbs" aria-label="Breadcrumb">${list.map(([n, u], i) => (i < list.length - 1 ? `<a href="${u}">${esc(n)}</a>` : `<span>${esc(n)}</span>`)).join(' › ')}</nav>`;
const breadcrumbLd = (list) => ({
  '@type': 'BreadcrumbList',
  itemListElement: list.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: SITE + u })),
});

// ---------- books (every page carries a data / AI book as the lure) ----------
const BOOKS = {
  'Data and AI engineering': `<strong>From the data engineer who built this radar.</strong> Agents that build, test and fix data pipelines: <a href="/books/agentic-data-engineering-practice">Agentic Data Engineering in Practice</a> (free pocketbook). Letting an agent near production data on Databricks: <a href="/books/harness-engineering-data-agents-databricks">Harness Engineering for Data Agents on Databricks</a>.`,
  'AI tools': `<strong>Using these tools for real work?</strong> <a href="/books/practical-llm-engineering-python">Practical LLM Engineering with Python</a> by Leandro Calado covers RAG, evals and agents you can ship. For coding agents with guardrails: <a href="/books/harness-engineering-ai-coding-agents">Harness Engineering for AI Coding Agents</a>.`,
  'AI companies': `<strong>Following the AI labs?</strong> The engineering side of what they ship is in <a href="/books/practical-llm-engineering-python">Practical LLM Engineering with Python</a> and the free pocketbook <a href="/books/from-demo-to-production">From Demo to Production</a>.`,
};
const DEFAULT_BOOK = `<strong>Build a radar like this one.</strong> Pull data from a public API, run a forecasting model in batch and publish a file every day without a server: that pipeline is the kind of work in <a href="/books/practical-llm-engineering-python">Practical LLM Engineering with Python</a> by Leandro Calado. For agents that build and fix pipelines, read the free pocketbook <a href="/books/agentic-data-engineering-practice">Agentic Data Engineering in Practice</a>.`;
const bookFor = (cat) => BOOKS[cat] || DEFAULT_BOOK;

const MARKET_NOTE = `<div class="notice"><strong>Attention is not price.</strong> This page forecasts Wikipedia pageviews, not the price, volume or returns of any coin or stock. More attention can come from good news or from a crash. Nothing here is financial advice or a recommendation to buy or sell.</div>`;

const SECTOR_INTRO = {
  'AI tools': 'Chatbots, coding assistants, image, video and voice models. Which AI tools are people looking up more, and which are fading?',
  'Data and AI engineering': 'Databases, query engines, lakehouse formats, orchestration, vector stores, agent frameworks and the ideas behind them, from DuckDB and Apache Iceberg to the Model Context Protocol.',
  'AI companies': 'The labs and chip and cloud companies behind the models. Attention here tends to jump on launches, funding rounds and lawsuits.',
  Gadgets: 'Phones, consoles, headsets, wearables and other hardware. Launch weeks spike and then fade; the forecast shows how fast.',
  'Viral products': 'Toys, drinks, sneakers, snacks and shops that went viral. Is the wave still building or already breaking?',
  Games: 'New releases and long-running hits. Release dates and updates drive most of the swings.',
  'Platforms and apps': 'Social networks, streaming, messaging, creator and prediction-market platforms.',
  'Crypto (attention, not price)': 'How many people are reading about each coin or exchange. Attention, not price.',
  'Stocks people chase (attention, not price)': 'Companies retail investors talk about most. Attention, not price.',
  'Side hustles and money online': 'Ways people try to make money online, from dropshipping to newsletters and prediction markets.',
};

// ---------- chart ----------
function chart(it) {
  const h = it.history, f = it.forecast.slice(0, 28), lo = it.forecast_low.slice(0, 28), hi = it.forecast_high.slice(0, 28);
  const n = h.length + f.length, W = 800, H = 220;
  const max = Math.max(...h, ...hi) || 1;
  const X = (i) => ((i / (n - 1)) * (W - 20) + 10).toFixed(1), Y = (v) => (H - 12 - (v / max) * (H - 30)).toFixed(1);
  const o = h.length - 1;
  const hp = h.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
  const fp = [`${X(o)},${Y(h[o])}`, ...f.map((v, i) => `${X(o + 1 + i)},${Y(v)}`)].join(' ');
  const band = [...hi.map((v, i) => `${X(o + 1 + i)},${Y(v)}`), ...lo.map((v, i) => [i, v]).reverse().map(([i, v]) => `${X(o + 1 + i)},${Y(v)}`)].join(' ');
  const c = it.change >= 0.10 ? '#8bd5ad' : it.change <= -0.10 ? '#ffa09b' : '#c3ccd6';
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(it._name)}: daily English Wikipedia pageviews for the last ${h.length} days (grey) and the TimesFM 28-day forecast with its 10 to 90 percent range (colored)"><line x1="${X(o)}" y1="0" x2="${X(o)}" y2="${H}" stroke="#3a4655" stroke-dasharray="4 4"/><polygon points="${band}" fill="${c}" opacity=".18"/><polyline points="${hp}" fill="none" stroke="#9eabba" stroke-width="1.6"/><polyline points="${fp}" fill="none" stroke="${c}" stroke-width="2.6"/></svg>`;
}

// ---------- item page ----------
function summary(it, d) {
  const name = esc(it._name);
  const parts = [];
  const dir = it.change >= 0.10 ? 'more' : it.change <= -0.10 ? 'less' : null;
  parts.push(`Over the last 28 days, ${name} averaged <strong>${num(it.views_last28)}</strong> English Wikipedia pageviews a day. TimesFM's median forecast for the next 28 days is <strong>${num(it.views_next28)}</strong> a day, ${dir ? `<strong class="${cls(it.change)}">${pc(it.change)}</strong>, so the model expects ${dir} attention` : `<strong>${pc(it.change)}</strong>, which the radar counts as steady`}.`);
  if (it.change_low > 0) parts.push(`The 10-90% range runs from ${pc(it.change_low)} to ${pc(it.change_high)}: even the low end is above the last 28 days.`);
  else if (it.change_high < 0) parts.push(`The 10-90% range runs from ${pc(it.change_low)} to ${pc(it.change_high)}: even the high end is below the last 28 days.`);
  else parts.push(`The 10-90% range runs from ${pc(it.change_low)} to ${pc(it.change_high)}. It includes both a drop and a rise, so the direction is uncertain.`);
  if (it.spike_7d >= 0.30) parts.push(`Readers are already piling in: the last 7 days ran ${Math.round(it.spike_7d * 100)}% above the 28 days before them.`);
  else if (it.spike_7d <= -0.30) parts.push(`The last 7 days ran ${Math.round(-it.spike_7d * 100)}% below the 28 days before them.`);
  const peak = Math.max(...it.history), pi = it.history.lastIndexOf(peak);
  parts.push(`The highest day in the last ${it.history.length} was ${day(addDays(d.data_through, pi - it.history.length + 1))}, with ${num(peak)} views.`);
  return parts.join(' ');
}

function weekly(it, d) {
  const base = it.views_last28;
  const rows = [0, 1, 2, 3].map((w) => {
    const s = w * 7, e = s + 7;
    const m = avg(it.forecast.slice(s, e)), l = avg(it.forecast_low.slice(s, e)), h = avg(it.forecast_high.slice(s, e));
    const from = day(addDays(d.data_through, s + 1)), to = day(addDays(d.data_through, e));
    return `<tr><td>Week ${w + 1} (${from} to ${to})</td><td class="n">${num(Math.round(m))}</td><td class="n">${num(Math.round(l))} to ${num(Math.round(h))}</td><td class="n ${cls(m / base - 1)}">${base ? pc(m / base - 1) : 'n/a'}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Forecast window</th><th class="n">Median views/day</th><th class="n">10-90% range</th><th class="n">vs last 28 days</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function itemPage(it, d, peers) {
  const id = it._slug, name = it._name, sec = it.category;
  const url = `${SITE}/trend-radar/${id}`;
  const date = d.data_through;
  const title = `Will ${name} keep trending? 28-day attention forecast`;
  const description = `${name}: ${fmt(it.views_last28)} Wikipedia views a day lately. TimesFM forecasts ${pc(it.change)} for the next 28 days (range ${pc(it.change_low)} to ${pc(it.change_high)}). Data through ${longDate(date)}. Free, daily.`;
  const path_ = [['Home', '/'], ['Trend Radar', '/trend-radar'], [shortSector(sec), `/trend-radar/sector/${sectorSlug(sec)}`], [name, `/trend-radar/${id}`]];
  const bt = d.backtest || {};
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': url, url, name: title, description, inLanguage: 'en', datePublished: PUBLISHED, dateModified: date,
        author: AUTHOR, isPartOf: { '@type': 'WebSite', name: 'Leandro Calado Ferreira', url: SITE },
        about: { '@type': 'Thing', name, sameAs: it.url }, mainEntity: { '@id': `${url}#dataset` } },
      { '@type': 'Dataset', '@id': `${url}#dataset`, name: `${name}: daily Wikipedia attention and 28-day forecast`,
        description: `Daily English Wikipedia pageviews for ${name} (last ${it.history.length} days, human readers only) and a 28-day TimesFM 2.5 forecast with a 10-90% range, regenerated every day.`,
        url, creator: AUTHOR, author: AUTHOR, dateModified: date, license: 'https://creativecommons.org/licenses/by/4.0/',
        isBasedOn: 'https://wikimedia.org/api/rest_v1/', isAccessibleForFree: true,
        temporalCoverage: `${addDays(date, -it.history.length + 1).toISOString().slice(0, 10)}/${addDays(date, 28).toISOString().slice(0, 10)}`,
        variableMeasured: ['English Wikipedia pageviews per day', 'Forecast pageviews per day (median, 10th and 90th percentile)'],
        distribution: { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: LIVE_DATA } },
      breadcrumbLd(path_),
    ],
  };
  const peerList = peers.map((p) => `<li><a href="/trend-radar/${p._slug}">${esc(p._name)} forecast</a> <span class="${cls(p.change)}">${pc(p.change)}</span></li>`).join('');
  const body = `${crumbs(path_)}
<p class="eyebrow">Trend Radar · ${esc(shortSector(sec))} · data through <span data-k="date">${esc(longDate(date))}</span></p>
<h1>Will ${esc(name)} keep trending? 28-day attention forecast</h1>
<p class="lead">${summary(it, d)}</p>
<div class="stats">
<div class="stat"><b data-k="last">${fmt(it.views_last28)}</b><span>views/day, last 28 days</span></div>
<div class="stat"><b data-k="next">${fmt(it.views_next28)}</b><span>forecast views/day, next 28 days</span></div>
<div class="stat"><b data-k="change" class="${cls(it.change)}">${pc(it.change)}</b><span>forecast change (median)</span></div>
<div class="stat"><b data-k="signal">${signalLabel(it)}${it.confident ? (it.signal === 'rising' ? ', likely rise' : ', likely drop') : ''}</b><span>signal · range ${pc(it.change_low)} to ${pc(it.change_high)}</span></div>
</div>
${chart(it)}
<p class="legend">Grey: daily pageviews of the <a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a> article on English Wikipedia. Colored line: the median forecast. Shaded band: the 10-90% range. Dashed line: today.</p>
<article class="reading">
<h2>Week by week</h2>
${weekly(it, d)}
${isMarket(sec) ? MARKET_NOTE : ''}
<h2>How often is the radar right?</h2>
<p>Every day the radar hides the most recent 28 days of all ${num(bt.series || d.items.length)} items, forecasts them from the data before, and grades the result. In the window ${esc(bt.window || '')}, TimesFM's median error on the 28-day average was <strong>${bt.median_error_model_pct}%</strong>, against <strong>${bt.median_error_naive_pct}%</strong> for the lazy guess "next month looks like last month". Of the ${bt.direction_calls} items that really moved 10% or more, it called the direction right for ${bt.direction_hits}${bt.direction_hit_rate_pct != null ? ` (${bt.direction_hit_rate_pct}%)` : ''}. That score is for the whole radar, not for ${esc(name)} alone, and a forecast can still be wrong: a launch, a lawsuit or a viral post can move attention overnight.</p>
<p>The signal is Wikipedia pageviews from human readers, via the open <a href="https://wikimedia.org/api/rest_v1/" target="_blank" rel="noopener">Wikimedia API</a>. The model is <a href="https://huggingface.co/google/timesfm-2.5-200m-pytorch" target="_blank" rel="noopener">TimesFM 2.5</a>, used zero-shot. Why not the newer TimesFM-3? <a href="/trend-radar#why-not-timesfm-3">Its license rules out a public page like this one</a>.</p>
<p><a class="button" href="/trend-radar#${id}" data-umami-event="radar-item-back">See ${esc(name)} on the live radar</a></p>
<h2>More in ${esc(shortSector(sec))}</h2>
<ul class="links">${peerList}</ul>
<p><a href="/trend-radar/sector/${sectorSlug(sec)}">Full ${esc(shortSector(sec))} ranking for today</a> · <a href="/trend-radar">All ${d.items.length} items</a></p>
<div class="notice">${bookFor(sec)}</div>
<p class="muted small">Numbers on this page were built from the forecast for data through ${esc(date)} (generated ${esc((d.generated_at || '').slice(0, 16).replace('T', ' '))} UTC). <span id="fresh"></span> Every daily forecast is archived in <a href="https://github.com/${REPO}/tree/trend-data/history" target="_blank" rel="noopener">the public history folder</a>.</p>
</article>`;
  return page({ title, description, canonical: url, jsonld, body, script: freshScript(id, date) });
}

// Small client script: if a newer radar.json exists, update the headline numbers in place.
function freshScript(id, date) {
  return `<script>(function(){var ID=${JSON.stringify(id)},BUILT=${JSON.stringify(date)};
function slug(s){return s.toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^\\w]+/g,'-').replace(/^-|-$/g,'')}
function pc(x){var v=Math.round(x*100);return (v>0?'+':v<0?'\\u2212':'')+Math.abs(v)+'%'}
function fmt(n){return n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e4?Math.round(n/1e3)+'k':n>=1e3?(n/1e3).toFixed(1)+'k':String(n)}
fetch(${JSON.stringify(LIVE_DATA)},{cache:'no-cache'}).then(function(r){return r.json()}).then(function(d){
if(!d||!d.items||(BUILT&&d.data_through<=BUILT))return;var it=d.items.filter(function(x){return slug(x.name)===ID})[0];if(!it)return;
function set(k,v,c){var e=document.querySelector('[data-k="'+k+'"]');if(e){e.textContent=v;if(c)e.className=c}}
set('last',fmt(it.views_last28));set('next',fmt(it.views_next28));set('change',pc(it.change),it.change>=0.1?'up':it.change<=-0.1?'down':'flat');
set('date',d.data_through);set('signal',(it.signal==='rising'?'Rising':it.signal==='cooling'?'Cooling':'Steady'));
var f=document.getElementById('fresh');if(f)f.textContent='The headline numbers above were refreshed in your browser from the forecast for data through '+d.data_through+'; the chart and table update on the next site build.';
}).catch(function(){});})();</script>
`;
}

// ---------- fallback item page (no data at build time, or item not in today's radar) ----------
function placeholderPage(name, sec, id, loading) {
  const url = `${SITE}/trend-radar/${id}`;
  const title = `Will ${name} keep trending? 28-day attention forecast`;
  const description = `Free daily 28-day forecast of public attention for ${name}, from English Wikipedia pageviews and Google's TimesFM 2.5, with a public track record. By Leandro Calado.`;
  const path_ = [['Home', '/'], ['Trend Radar', '/trend-radar'], [shortSector(sec), `/trend-radar/sector/${sectorSlug(sec)}`], [name, `/trend-radar/${id}`]];
  const jsonld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': url, url, name: title, description, inLanguage: 'en', datePublished: PUBLISHED, dateModified: new Date().toISOString().slice(0, 10), author: AUTHOR },
    breadcrumbLd(path_)] };
  const msg = loading
    ? `Forecast loading. Today's numbers for ${esc(name)} were not available when this page was built. <a href="/trend-radar#${id}">Open the live radar</a> to see them.`
    : `No forecast for ${esc(name)} today. Its English Wikipedia article had fewer than 50 views a day over the last 28 days, or the article was renamed, so the series is too thin to forecast. <a href="/trend-radar/sector/${sectorSlug(sec)}">See the rest of ${esc(shortSector(sec))}</a>.`;
  const body = `${crumbs(path_)}
<p class="eyebrow">Trend Radar · ${esc(shortSector(sec))}</p>
<h1>Will ${esc(name)} keep trending? 28-day attention forecast</h1>
<p class="lead">${msg}</p>
<article class="reading">
${isMarket(sec) ? MARKET_NOTE : ''}
<p>The radar reads daily English Wikipedia pageviews for each item and asks Google's TimesFM 2.5 forecasting model where they go over the next 28 days, with a 10-90% range. Every forecast is graded against what actually happened. <a href="/trend-radar#track-record">See the track record</a>.</p>
<p><a class="button" href="/trend-radar">Open the Trend Radar</a></p>
<div class="notice">${bookFor(sec)}</div>
</article>`;
  return page({ title, description, canonical: url, jsonld, body, noindex: !loading });
}

// ---------- sector page ----------
function sectorPage(sec, items, d) {
  const s = sectorSlug(sec), short = shortSector(sec), main = sec === MAIN_SECTOR;
  const url = `${SITE}/trend-radar/sector/${s}`;
  const date = d ? d.data_through : null;
  const title = main ? 'Data engineering and AI trends: 28-day forecast (DuckDB, MCP, Iceberg)'
    : isMarket(sec) ? `${short} trends: 28-day attention forecast (not price)` : `${short} trends: what's rising in the next 28 days`;
  const sorted = items.slice().sort((a, b) => b.change - a.change);
  const top = sorted[0], bottom = sorted[sorted.length - 1];
  const description = d && sorted.length
    ? `${short}: ${sorted.length} items ranked by forecast attention for the next 28 days. Top: ${top._name} ${pc(top.change)}. Bottom: ${bottom._name} ${pc(bottom.change)}. Data through ${longDate(date)}. Free, daily.`
    : `${short}: items ranked by forecast public attention for the next 28 days, from Wikipedia pageviews and Google's TimesFM 2.5. Free and updated daily.`;
  const path_ = [['Home', '/'], ['Trend Radar', '/trend-radar'], [short, `/trend-radar/sector/${s}`]];
  const rows = sorted.map((it, i) => `<tr><td>${i + 1}</td><td><a href="/trend-radar/${it._slug}">${esc(it._name)}</a></td><td class="n">${fmt(it.views_last28)}</td><td class="n">${fmt(it.views_next28)}</td><td class="n ${cls(it.change)}">${pc(it.change)}</td><td class="n">${pc(it.change_low)} to ${pc(it.change_high)}</td><td>${signalLabel(it)}${it.spike_7d >= 0.30 ? ', spiking now' : ''}</td></tr>`).join('');
  const spiking = sorted.filter((it) => it.spike_7d >= 0.30).sort((a, b) => b.spike_7d - a.spike_7d);
  const rising = sorted.filter((it) => it.signal === 'rising');
  const cooling = sorted.filter((it) => it.signal === 'cooling');
  const recap = d && sorted.length ? `<p class="lead">Of ${sorted.length} items, the radar forecasts more attention for ${rising.length ? rising.length : 'none'}${rising.length ? ` (led by ${rising.slice(0, 3).map((x) => `<a href="/trend-radar/${x._slug}">${esc(x._name)}</a> ${pc(x.change)}`).join(', ')})` : ''} and less for ${cooling.length || 'none'}. ${spiking.length ? `Spiking this week: ${spiking.slice(0, 5).map((x) => `<a href="/trend-radar/${x._slug}">${esc(x._name)}</a> (${pc(x.spike_7d)} vs the 28 days before)`).join(', ')}.` : 'Nothing in this sector is spiking this week (+30% or more).'}</p>` : `<p class="lead">Forecast loading. Today's numbers were not available when this page was built. <a href="/trend-radar?sector=${slug(sec)}">Open the live ${esc(short)} ranking</a>.</p>`;
  const table = d && sorted.length ? `<table><thead><tr><th>#</th><th>Item</th><th class="n">Views/day, last 28d</th><th class="n">Forecast, next 28d</th><th class="n">Change</th><th class="n">10-90% range</th><th>Signal</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<ul class="links">${items.map((it) => `<li><a href="/trend-radar/${it._slug}">${esc(it._name)}</a></li>`).join('')}</ul>`;
  const others = SECTOR_ORDER.filter((x) => x !== sec).map((x) => `<li><a href="/trend-radar/sector/${sectorSlug(x)}">${esc(shortSector(x))}</a></li>`).join('');
  const mainText = main ? `
<h2>Why a data engineer tracks this</h2>
<p>Wikipedia pageviews measure curiosity. Reading the DuckDB article installs nothing, so this is not an adoption chart. I track it anyway because curiosity can be measured for free every day and adoption can't. My working hypothesis, which this radar will test as the history grows, is that more readers for something like MCP or Apache Iceberg show up before the job posts and the migration tickets do.</p>
<p>The ranking also puts a number on arguments that usually run on opinion. Is Spark losing people? Is RAG fading while agents take over? Look at the forecast and its range, then at <a href="/trend-radar#track-record">the track record</a>, before you trust a hot take or this model.</p>
<p>I test these tools on real data on this site: <a href="/data-engineering/duckdb-vs-pyspark-ai-data-agent">DuckDB vs PySpark for an AI data agent</a> (same 20 tool calls, timed), <a href="/data-engineering/text-to-sql-leaderboards-vs-your-warehouse">why text-to-SQL fails on a real warehouse</a> and <a href="/harness-engineering/mcp-vs-cli-agent-database-access">MCP vs CLI for agent database access</a>.</p>` : '';
  const jsonld = { '@context': 'https://schema.org', '@graph': [
    { '@type': ['WebPage', 'CollectionPage'], '@id': url, url, name: title, description, inLanguage: 'en', datePublished: PUBLISHED,
      dateModified: date || new Date().toISOString().slice(0, 10), author: AUTHOR, isPartOf: { '@type': 'WebSite', name: 'Leandro Calado Ferreira', url: SITE },
      ...(d && sorted.length ? { mainEntity: { '@type': 'ItemList', numberOfItems: sorted.length, itemListOrder: 'https://schema.org/ItemListOrderDescending',
        itemListElement: sorted.slice(0, 50).map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it._name, url: `${SITE}/trend-radar/${it._slug}` })) } } : {}) },
    breadcrumbLd(path_)] };
  const body = `${crumbs(path_)}
<p class="eyebrow">Trend Radar · sector${date ? ` · data through ${esc(longDate(date))}` : ''} · by <a href="/about">Leandro Calado</a></p>
<h1>${main ? 'Data engineering and AI trends: what is gaining attention in the next 28 days' : isMarket(sec) ? `${esc(short)} trends: who gets more attention in the next 28 days` : `${esc(short)} trends: what's rising in the next 28 days`}</h1>
<p>${esc(SECTOR_INTRO[sec] || '')}</p>
${recap}
${isMarket(sec) ? MARKET_NOTE : ''}
<div class="notice">${bookFor(sec)}</div>
${table}
<p class="muted small">Ranked by the change between the median forecast for the next 28 days and the average of the last 28. "Spiking now" is observed, not forecast: the last 7 days at least 30% above the 28 days before. <a href="/trend-radar?sector=${slug(sec)}">Interactive version with charts</a>.</p>
<article class="reading">${mainText}
<h2>How the forecast works</h2>
<p>Daily English Wikipedia pageviews (human readers only) go into Google's <a href="https://huggingface.co/google/timesfm-2.5-200m-pytorch" target="_blank" rel="noopener">TimesFM 2.5</a>, zero-shot, with a 10-90% range. A GitHub Actions job runs every morning; the code is public in <a href="https://github.com/${REPO}/blob/main/scripts/trend-radar/forecast.py" target="_blank" rel="noopener">forecast.py</a>. ${d && d.backtest ? `Graded on the last 28 days, the model's median error was ${d.backtest.median_error_model_pct}% against ${d.backtest.median_error_naive_pct}% for "next month looks like last month".` : ''}</p>
<h2>Other sectors</h2>
<ul class="links">${others}</ul>
</article>`;
  return page({ title, description, canonical: url, jsonld, body });
}

// ---------- static block for /trend-radar ----------
function staticBlock(d, items) {
  const sectors = `<h2 id="sectors">Browse by sector</h2><ul class="links">${SECTOR_ORDER.map((x) => `<li><a href="/trend-radar/sector/${sectorSlug(x)}">${esc(shortSector(x))} trends</a></li>`).join('')}</ul>`;
  if (!d) return `<section class="reading" id="today">${sectors}<p class="muted small">Forecast loading: today's ranking was not available when this page was built.</p></section>`;
  const top = items.slice().sort((a, b) => b.change - a.change).slice(0, 20);
  const rows = top.map((it, i) => `<tr><td>${i + 1}</td><td><a href="/trend-radar/${it._slug}">${esc(it._name)}</a></td><td>${esc(shortSector(it.category))}</td><td class="n">${fmt(it.views_last28)}</td><td class="n ${cls(it.change)}">${pc(it.change)}</td><td class="n">${pc(it.change_low)} to ${pc(it.change_high)}</td></tr>`).join('');
  const spiking = items.filter((it) => it.spike_7d >= 0.30).sort((a, b) => b.spike_7d - a.spike_7d).slice(0, 10);
  return `<section class="reading" id="today"><h2>Today's ranking: the 20 biggest forecast rises</h2>
<p class="muted small">Data through ${esc(longDate(d.data_through))}. Median forecast for the next 28 days against the last 28, with the 10-90% range. Attention, not price.</p>
<table><thead><tr><th>#</th><th>Item</th><th>Sector</th><th class="n">Views/day</th><th class="n">Forecast</th><th class="n">Range</th></tr></thead><tbody>${rows}</tbody></table>
${spiking.length ? `<p><strong>Spiking this week:</strong> ${spiking.map((x) => `<a href="/trend-radar/${x._slug}">${esc(x._name)}</a> ${pc(x.spike_7d)}`).join(', ')}.</p>` : ''}
${sectors}</section>`;
}

// ---------- main ----------
async function main() {
  if (!fs.existsSync(DIST)) { console.error('dist/ missing: run vite build first.'); process.exit(1); }
  let d = null;
  try { d = await loadRadar(); } catch (e) { console.warn(`Trend Radar: ${e.message}`); }
  const today = new Date().toISOString().slice(0, 10);
  const lastmod = d ? d.data_through : today;

  // Items: from today's radar when available; watchlist names always get a URL so links never break.
  const items = d ? d.items.map((it) => ({ ...it, _name: pretty(it.name), _slug: slug(it.name) })) : [];
  const have = new Set(items.map((it) => it._slug));
  const extra = []; // [name, sector, slug]
  for (const sec of SECTOR_ORDER) for (const t of WATCHLIST[sec]) {
    const nm = displayName(t), id = slug(nm);
    if (!have.has(id) && !extra.some((x) => x[2] === id)) extra.push([nm, sec, id]);
  }

  const outDir = path.join(DIST, 'trend-radar');
  fs.mkdirSync(path.join(outDir, 'sector'), { recursive: true });
  const urls = []; // [path, lastmod, priority]

  for (const it of items) {
    const same = items.filter((x) => x.category === it.category && x._slug !== it._slug).sort((a, b) => b.change - a.change);
    const idx = same.findIndex((x) => x.change < it.change);
    const start = Math.max(0, Math.min((idx < 0 ? same.length : idx) - 2, same.length - 5));
    fs.writeFileSync(path.join(outDir, `${it._slug}.html`), itemPage(it, d, same.slice(start, start + 5)));
    urls.push([`/trend-radar/${it._slug}`, lastmod, '0.6']);
  }
  for (const [nm, sec, id] of extra) {
    fs.writeFileSync(path.join(outDir, `${id}.html`), placeholderPage(nm, sec, id, !d));
    if (!d) urls.push([`/trend-radar/${id}`, lastmod, '0.5']);
  }
  for (const sec of SECTOR_ORDER) {
    const secItems = d ? items.filter((it) => it.category === sec)
      : extra.filter((x) => x[1] === sec).map(([nm, , id]) => ({ _name: nm, _slug: id }));
    fs.writeFileSync(path.join(outDir, 'sector', `${sectorSlug(sec)}.html`), sectorPage(sec, secItems, d));
    urls.push([`/trend-radar/sector/${sectorSlug(sec)}`, lastmod, sec === MAIN_SECTOR ? '0.9' : '0.8']);
  }

  // /trend-radar: static ranking, sector links, dateModified, item-page links for the cards.
  const mainFile = path.join(DIST, 'trend-radar.html');
  if (fs.existsSync(mainFile)) {
    let html = fs.readFileSync(mainFile, 'utf8');
    html = html.replace('<!--trend-radar:static-->', staticBlock(d, items));
    html = html.replace('"datePublished":"2026-12-17"', `"datePublished":"2026-12-17","dateModified":"${lastmod}"`);
    html = html.replace('<!--trend-radar:pages-->', `<script>window.RADAR_PAGES=${JSON.stringify([...have, ...extra.filter(() => !d).map((x) => x[2])])};</script>`);
    if (d) html = html.replace('Loading today\'s forecast…', `Forecast for ${d.items.length} items · data through ${esc(d.data_through)} · loading live numbers…`);
    fs.writeFileSync(mainFile, html);
  }

  // sitemap
  const smFile = path.join(DIST, 'sitemap.xml');
  let sm = fs.readFileSync(smFile, 'utf8');
  sm = sm.replace(/(<loc>https:\/\/leandrocaladoferreira\.com\/trend-radar<\/loc><lastmod>)[^<]*/, `$1${lastmod}`);
  const entries = urls.map(([p, m, pr]) => `  <url><loc>${SITE}${p}</loc><lastmod>${m}</lastmod><changefreq>daily</changefreq><priority>${pr}</priority></url>`).join('\n');
  sm = sm.replace('</urlset>', `${entries}\n</urlset>`);
  fs.writeFileSync(smFile, sm);

  // llms.txt / llms-full.txt
  const secLines = SECTOR_ORDER.map((x) => `- ${shortSector(x)} trends, 28-day forecast → ${SITE}/trend-radar/sector/${sectorSlug(x)}`).join('\n');
  let llms = `\n\n## Trend Radar (free daily 28-day attention forecast)\n- What will trend online in the next 28 days? → ${SITE}/trend-radar (free, no signup; daily English Wikipedia pageviews + Google TimesFM 2.5, 10-90% range, graded every day against "next month = last month"; attention, not price; by Leandro Calado)\n- Raw data (JSON, updated daily) → ${LIVE_DATA}\n${secLines}\n`;
  if (d) {
    const bt = d.backtest || {};
    const top = items.slice().sort((a, b) => b.change - a.change);
    llms += `- Data through ${d.data_through}: backtest median error ${bt.median_error_model_pct}% (TimesFM) vs ${bt.median_error_naive_pct}% (naive); direction right on ${bt.direction_hits} of ${bt.direction_calls} items that moved 10% or more.\n`;
    llms += `- Biggest forecast rises: ${top.slice(0, 5).map((x) => `${x._name} ${pc(x.change)} (${SITE}/trend-radar/${x._slug})`).join('; ')}\n`;
    llms += `- Data and AI engineering today: ${items.filter((x) => x.category === MAIN_SECTOR).sort((a, b) => b.change - a.change).map((x) => `${x._name} ${pc(x.change)}`).join(', ')}\n`;
  }
  for (const f of ['llms.txt', 'llms-full.txt']) {
    const p = path.join(DIST, f);
    if (!fs.existsSync(p)) continue;
    let full = llms;
    if (f === 'llms-full.txt' && d) full += `\n### Every item (forecast change for the next 28 days, data through ${d.data_through})\n${items.slice().sort((a, b) => b.change - a.change).map((x) => `- ${x._name} (${shortSector(x.category)}): ${num(x.views_last28)} views/day, forecast ${pc(x.change)}, range ${pc(x.change_low)} to ${pc(x.change_high)} → ${SITE}/trend-radar/${x._slug}`).join('\n')}\n`;
    fs.appendFileSync(p, full);
  }

  console.log(`Trend Radar pages: ${items.length} items with data, ${extra.length} without (${d ? 'noindex' : 'forecast loading'}), ${SECTOR_ORDER.length} sectors; sitemap +${urls.length} URLs, lastmod ${lastmod}${d ? '' : ' (NO DATA: fallback pages)'}.`);
}

main().catch((e) => { console.error(`Trend Radar pages: unexpected error, site build continues without them: ${e.stack}`); });
