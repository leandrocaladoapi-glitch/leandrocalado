// Core of /api/paper-search. Not a route.
// Two open sources in one call: Crossref (works with a publisher DOI) and arXiv (preprints). Rules of this file:
// - A source that failed is named in `sources`; it is never shown as "no papers found".
// - Abstracts come from arXiv only (its metadata is CC0). Crossref says abstracts may belong to the publisher, so we link instead.
// - arXiv allows one request every three seconds over all our machines (info.arxiv.org/help/api/tou.html), and serverless
//   has many. slot() is the lock: an atomic public counter hands each 6-second window to one caller. No lock, no request.
// - The query is never stored, cached or logged.
const UA = 'LeandroCaladoPaperSearch/1.0 (+https://leandrocaladoferreira.com/agents#paper-search; mailto:leandrocalado.api@gmail.com)';
const MAILTO = 'leandrocalado.api@gmail.com';
const SLOT_MS = 6000, ARXIV_MS = 5500;
const COUNTER = 'https://abacus.jasoncameron.dev/hit/leandrocaladoferreira-com/arxiv-slot-';
export const MAX_ITEMS = 20;
const POOL = 40;
const TYPES = ['journal-article', 'proceedings-article', 'posted-content', 'book-chapter', 'book', 'monograph', 'report', 'dissertation'];
const SELECT = 'DOI,title,subtitle,author,issued,container-title,publisher,type,is-referenced-by-count,updated-by,link,license';

const DOI = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S+)$/i;
const ARXIV = /^(?:https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\/|arxiv:\s*|(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?10\.48550\/arxiv\.)?(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?(?:\.pdf)?$/i;
const STOP = new Set('a an and are as at be by for from how in into is it its of on or that the their this to using via we what when which with you your'.split(' '));
export const words = (s) => (s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);

export function parsePapers(value, params = new URLSearchParams()) {
  const q = value.replace(/\s+/g, ' ').trim();
  if (!q) return { error: 'q is empty' };
  if (q.length > 300) return { error: 'q takes up to 300 characters' };
  const pick = (name, list) => { const v = (params.get(name) || list[0]).toLowerCase(); return list.includes(v) ? v : null; };
  const source = pick('source', ['all', 'crossref', 'arxiv']), sort = pick('sort', ['relevance', 'recency', 'citations']);
  if (!source) return { error: 'source is all, crossref or arxiv' };
  if (!sort) return { error: 'sort is relevance, recency or citations' };
  const n = params.get('maxItems') || '10';
  if (!/^\d{1,3}$/.test(n) || +n < 1 || +n > MAX_ITEMS) return { error: `maxItems is 1 to ${MAX_ITEMS}` };
  const year = {};
  for (const k of ['year_from', 'year_to']) {
    const v = params.get(k);
    if (v && !/^[12]\d{3}$/.test(v)) return { error: `${k} is a four-digit year` };
    year[k] = v ? +v : null;
  }
  if (year.year_from && year.year_to && year.year_from > year.year_to) return { error: 'year_from is after year_to' };
  const ax = q.match(ARXIV), doi = !ax && q.match(DOI);
  if (!ax && !doi && !words(q).length) return { error: 'q has no words to search' };
  return { input: { q, source, sort, max: +n, ...year, arxivId: ax ? ax[1] : null, doi: doi ? doi[1] : null } };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (reason) => Object.assign(new Error(reason), { reason });
const strip = (s) => String(s || '').replace(/<[^>]+>/g, '');
const unescape = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tidy = (s) => unescape(s).replace(/\s+/g, ' ').trim();

export function fromCrossref(w) {
  const d = w.issued?.['date-parts']?.[0] || [];
  const pdf = (w.link || []).find((l) => l['content-type'] === 'application/pdf')?.URL;
  // Crossref keeps "MapReduce" and "simplified data processing on large clusters" in two fields.
  const main = tidy(strip(w.title?.[0])), sub = tidy(strip(w.subtitle?.[0]));
  const open = (w.license || []).map((l) => l.URL).find((u) => /creativecommons\.org/i.test(u || ''));
  return {
    title: sub && !main.toLowerCase().includes(sub.toLowerCase()) ? `${main}: ${sub}` : main, authors: (w.author || []).map((a) => a.name || [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean),
    year: d[0] || null, date: d[0] ? d.map((x) => String(x).padStart(2, '0')).join('-') : null,
    venue: tidy(strip(w['container-title']?.[0])) || null, publisher: w.publisher || null, type: w.type || null,
    doi: w.DOI.toLowerCase(), arxiv_id: null, url: `https://doi.org/${w.DOI}`,
    // A publisher PDF link is reported only next to a Creative Commons licence; the others usually hit a paywall.
    pdf_url: open && pdf ? pdf : null, license: open || null,
    citations: Number.isInteger(w['is-referenced-by-count']) ? w['is-referenced-by-count'] : null,
    retracted: (w['updated-by'] || []).some((u) => /^(retraction|withdrawal|removal)$/i.test(u.type || '')),
    abstract: null, sources: ['crossref'],
  };
}
export function parseArxiv(xml) {
  if (!/<feed[\s>]/.test(xml)) throw fail('unreadable_answer');
  const out = [];
  for (const [, e] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const tag = (t) => { const m = e.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? tidy(m[1]) : null; };
    const id = tag('id')?.match(/arxiv\.org\/abs\/(.+?)(?:v\d+)?$/)?.[1];
    if (!id) { if (/api\/errors/.test(tag('id') || '')) throw fail('query_refused'); continue; }
    const date = tag('published')?.slice(0, 10) || null;
    out.push({
      title: tag('title'), authors: [...e.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/g)].map((m) => tidy(m[1])),
      year: date ? +date.slice(0, 4) : null, date, venue: tag('arxiv:journal_ref') || 'arXiv', publisher: 'arXiv', type: 'preprint',
      doi: (tag('arxiv:doi') || `10.48550/arXiv.${id}`).toLowerCase(), arxiv_id: id, url: `https://arxiv.org/abs/${id}`, pdf_url: `https://arxiv.org/pdf/${id}`,
      license: null, citations: null, retracted: null, abstract: tag('summary'), sources: ['arxiv'],
    });
  }
  return out;
}

// Waits for a window of its own, then returns. Two instances can never get the same window.
async function slot(io, until) {
  for (let n = Math.floor(io.now() / SLOT_MS) + 1; n * SLOT_MS + ARXIV_MS <= until; n++) {
    let j;
    try { const r = await io.fetch(`${COUNTER}${n}`, { signal: AbortSignal.timeout(3000) }); j = r.ok ? await r.json() : null; } catch { j = null; }
    if (!Number.isInteger(j?.value)) throw fail('rate_lock_unavailable');
    const wait = n * SLOT_MS - io.now();
    if (j.value === 1 && wait > -300) { await io.sleep(Math.max(0, wait)); return; }
  }
  throw fail('busy');
}
async function get(io, url, ms, accept) {
  let r;
  try { r = await io.fetch(url, { headers: { 'user-agent': UA, accept }, signal: AbortSignal.timeout(ms) }); } catch (e) { throw fail(e.name === 'TimeoutError' ? 'timeout' : 'unreachable'); }
  if (r.status === 404) return null;
  if (!r.ok) throw Object.assign(fail(r.status === 429 ? 'rate_limited' : `http_${r.status}`), { status: r.status });
  return r;
}
async function crossref(io, i) {
  if (i.doi) return works(io, i, 'doi');
  // Two orders of relevance: the whole citation, and the title alone. The first decides whether Crossref answered.
  const [bib, title] = await Promise.allSettled([works(io, i, 'query.bibliographic'), works(io, i, 'query.title')]);
  if (bib.status === 'rejected') throw bib.reason;
  return Object.assign(bib.value, { title: title.status === 'fulfilled' ? title.value : [] });
}
async function works(io, i, field) {
  let url;
  if (field === 'doi') url = `https://api.crossref.org/works/${encodeURIComponent(i.doi)}?mailto=${MAILTO}`;
  else {
    const filter = [...TYPES.map((t) => `type:${t}`), ...(i.year_from ? [`from-pub-date:${i.year_from}`] : []), ...(i.year_to ? [`until-pub-date:${i.year_to}`] : [])].join(',');
    url = `https://api.crossref.org/works?${new URLSearchParams({ [field]: i.q, rows: String(POOL), filter, select: SELECT, mailto: MAILTO })}`;
  }
  let r;
  try { r = await get(io, url, 9000, 'application/json'); } catch (e) {
    if (e.status !== 429 && !(e.status >= 500)) throw e;
    await io.sleep(1500); r = await get(io, url, 7000, 'application/json');
  }
  if (!r) return [];
  let m; try { m = (await r.json()).message; } catch { throw fail('unreadable_answer'); }
  return (i.doi ? [m] : m?.items || []).filter((w) => w?.DOI && w.title?.[0]).map(fromCrossref);
}
async function arxiv(io, i, until) {
  const p = { max_results: String(i.arxivId ? 1 : POOL) };
  if (i.arxivId) p.id_list = i.arxivId;
  else {
    const w = [...new Set(words(i.q))], key = w.filter((x) => !STOP.has(x));
    const all = (key.length ? key : w).slice(0, 12).map((x) => `all:${x}`).join(' AND ');
    // arXiv orders by its own relevance; the exact phrase in the title is asked for too, so a known title comes first.
    p.search_query = `(ti:"${words(i.q).slice(0, 25).join(' ')}" OR (${all}))`;
    if (i.year_from || i.year_to) p.search_query += ` AND submittedDate:[${i.year_from || 1991}01010000 TO ${i.year_to || 2999}12312359]`;
    p.sortBy = 'relevance'; p.sortOrder = 'descending';
  }
  await slot(io, until);
  const r = await get(io, `https://export.arxiv.org/api/query?${new URLSearchParams(p)}`, ARXIV_MS - 200, 'application/atom+xml');
  return r ? parseArxiv(await r.text()) : [];
}

// Same work from both sources: same DOI, or same title with the same first author's last name.
const titleKey = (p) => `${words(p.title).join(' ')}|${words(p.authors[0] || '').pop() || ''}`;
export function merge(lists, q) {
  const seen = new Map(), out = [];
  const want = [...new Set(words(q).filter((x) => !STOP.has(x)))], phrase = words(q).join(' ');
  for (const list of lists) list.forEach((p, rank) => {
    const keys = [p.doi, titleKey(p)], old = keys.map((k) => seen.get(k)).find(Boolean);
    const score = 1 / (20 + rank);
    if (old) {
      if (!old.sources.includes(p.sources[0])) old.sources.push(p.sources[0]);
      old.score += score;
      for (const k of ['arxiv_id', 'pdf_url', 'license', 'abstract', 'citations', 'retracted']) old[k] ??= p[k];
      // Two DOIs for one work (preprint and journal): keep the citation count of the version cited most.
      if (p.citations > old.citations) old.citations = p.citations;
      if (old.venue === 'arXiv' && p.venue) Object.assign(old, { venue: p.venue, publisher: p.publisher, type: p.type, doi: p.doi, url: p.url });
      for (const k of keys) seen.set(k, old);
      return;
    }
    const t = words(p.title), has = new Set(t);
    // Rank from each source, how much of the question is in the title, an exact title, and a little for citations,
    // which separates the original from later copies of its title.
    const item = { ...p, score: score + (want.length ? 0.05 * want.filter((w) => has.has(w)).length / want.length : 0) + (t.join(' ') === phrase ? 0.1 : 0) + 0.004 * Math.log10(1 + (p.citations || 0)) };
    out.push(item); for (const k of keys) seen.set(k, item);
  });
  return out.sort((a, b) => b.score - a.score);
}

const live = { fetch: (...a) => fetch(...a), sleep, now: () => Date.now() };
export async function searchPapers(i, io = live, budget = 20000) {
  const until = io.now() + budget, sources = {}, lists = [];
  const jobs = i.arxivId ? { arxiv: arxiv(io, i, until) } : i.doi ? { crossref: crossref(io, i) }
    : { ...(i.source !== 'arxiv' ? { crossref: crossref(io, i) } : {}), ...(i.source !== 'crossref' ? { arxiv: arxiv(io, i, until) } : {}) };
  const names = Object.keys(jobs), done = await Promise.allSettled(Object.values(jobs));
  done.forEach((d, n) => {
    if (d.status === 'fulfilled') { sources[names[n]] = { ok: true, candidates: d.value.length }; lists.push(d.value); if (d.value.title?.length) lists.push(d.value.title); } else sources[names[n]] = { ok: false, reason: d.reason.reason || 'failed' };
  });
  const inYears = (p) => i.arxivId || i.doi || (!i.year_from || p.year >= i.year_from) && (!i.year_to || (p.year && p.year <= i.year_to));
  // Recency and citations reorder the relevant matches; they do not dig up the newest or most cited unrelated work.
  let items = merge(lists, i.q).filter(inYears);
  if (i.sort !== 'relevance') items = items.slice(0, POOL).sort((a, b) => (i.sort === 'recency' ? String(b.date || '').localeCompare(String(a.date || '')) : (b.citations ?? -1) - (a.citations ?? -1)) || b.score - a.score);
  items = items.slice(0, i.max).map(({ score, authors, ...p }) => ({ ...p, authors: authors.slice(0, 20), ...(authors.length > 20 ? { authors_total: authors.length } : {}) }));
  const complete = Object.values(sources).every((s) => s.ok);
  return { delivered: items.length > 0, body: { count: items.length, complete, sources, items, checked_at: new Date().toISOString(),
    note: items.length ? 'citations is the Crossref count, null for a work seen only on arXiv. abstract comes from arXiv only. retracted is what the publisher reported to Crossref, null when unknown. If complete is false, a source did not answer: read sources before you conclude a paper does not exist.'
      : complete ? 'No match in the sources asked.' : 'A source did not answer, so this is not proof that no paper exists.' } };
}
