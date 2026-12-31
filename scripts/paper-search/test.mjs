// node scripts/paper-search/test.mjs — paper-search with both sources mocked. Live sources: scripts/paper-search/real.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePapers, searchPapers, parseArxiv, fromCrossref } from '../../api/_papers.js';
import data from '../../api/data.js';

const P = (o) => new URLSearchParams(o);
for (const [q, o] of [['', {}], ['   ', {}], ['?!', {}], ['a'.repeat(301), {}], ['x', { source: 'pubmed' }], ['x', { sort: 'best' }], ['x', { maxItems: '0' }], ['x', { maxItems: '21' }], ['x', { maxItems: '1e1' }], ['x', { year_from: '20' }], ['x', { year_from: '2025', year_to: '2024' }]]) assert.ok(parsePapers(q, P(o)).error, q + JSON.stringify(o));
const id = (q) => { const { input: i } = parsePapers(q); return i.arxivId || i.doi; };
assert.deepEqual(['1706.03762', 'arXiv:1706.03762v5', 'https://arxiv.org/pdf/1706.03762v2.pdf', '10.48550/arXiv.1706.03762', 'hep-th/9901001', 'https://doi.org/10.1038/nature14539', 'doi:10.1038/nature14539', 'deep learning'].map(id),
  ['1706.03762', '1706.03762', '1706.03762', '1706.03762', 'hep-th/9901001', '10.1038/nature14539', '10.1038/nature14539', null]);

const work = (o) => ({ DOI: '10.1/A', title: ['Good Paper'], author: [{ given: 'Ana', family: 'Silva' }], issued: { 'date-parts': [[2024, 1]] }, 'container-title': ['VLDB'], publisher: 'ACM', type: 'journal-article', 'is-referenced-by-count': 9, ...o });
const entry = (n, title, author = 'Ana Silva', x = '') => `<entry><id>http://arxiv.org/abs/${n}v2</id><published>2023-05-11T17:13:40Z</published><title>${title}</title><summary> An &lt;abstract&gt; &amp;amp; more\n text </summary><author><name>${author}</name></author>${x}</entry>`;
const feed = (...e) => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${e.join('')}</feed>`;
let a = parseArxiv(feed(entry('2301.00001', 'Good\n  Paper')))[0];
assert.deepEqual([a.title, a.arxiv_id, a.doi, a.year, a.abstract, a.citations, a.retracted, a.pdf_url], ['Good Paper', '2301.00001', '10.48550/arxiv.2301.00001', 2023, 'An <abstract> &amp; more text', null, null, 'https://arxiv.org/pdf/2301.00001']);
assert.throws(() => parseArxiv('<html>down</html>')); assert.throws(() => parseArxiv(feed('<entry><id>http://arxiv.org/api/errors#x</id></entry>')));
let c = fromCrossref(work({ title: ['Map<i>Reduce</i>'], subtitle: ['simplified &amp; fast'], link: [{ 'content-type': 'application/pdf', URL: 'https://p/x.pdf' }], 'updated-by': [{ type: 'retraction' }] }));
assert.deepEqual([c.title, c.retracted, c.pdf_url, c.abstract], ['MapReduce: simplified & fast', true, null, null]);
assert.equal(fromCrossref(work({ link: [{ 'content-type': 'application/pdf', URL: 'https://p/x.pdf' }], license: [{ URL: 'http://creativecommons.org/licenses/by/4.0/' }] })).pdf_url, 'https://p/x.pdf');
assert.equal(fromCrossref(work({ 'updated-by': [{ type: 'correction' }] })).retracted, false);

// A fake network with a fake clock. taken: windows other instances already hold.
function net({ crossref = [], title = [], arxiv = feed(), taken = 0, lock = true, status = {} }) {
  let t = 1e12, left = taken; const calls = [], at = [];
  const reply = (s, j) => ({ ok: s < 400, status: s, json: async () => j, text: async () => j });
  return { calls, at, now: () => t, sleep: async (ms) => { t += ms; }, fetch: async (u) => {
    calls.push(String(u));
    if (u.includes('abacus')) return lock ? reply(200, { value: left-- > 0 ? 2 : 1 }) : reply(503, {});
    if (u.includes('arxiv.org')) { at.push(t); return reply(status.arxiv || 200, arxiv); }
    if (/works\/10/.test(u)) return reply(status.crossref || (crossref.length ? 200 : 404), { message: crossref[0] });
    return reply(status.crossref || 200, { message: { items: u.includes('query.title') ? title : crossref } });
  } };
}
const go = (q, n, o = {}) => searchPapers(parsePapers(q, P(o)).input, n);
let n = net({ crossref: [work({ DOI: '10.1/z', title: ['Unrelated'] }), work({})], title: [work({})], arxiv: feed(entry('2301.00001', 'Good Paper')) }), r = await go('good paper', n);
// One item for both versions: journal DOI, arXiv abstract and PDF.
assert.equal(r.delivered, true); assert.equal(r.body.count, 2); assert.equal(r.body.complete, true);
assert.deepEqual([r.body.items[0].doi, r.body.items[0].arxiv_id, r.body.items[0].sources, r.body.items[0].citations, r.body.items[0].pdf_url], ['10.1/a', '2301.00001', ['crossref', 'arxiv'], 9, 'https://arxiv.org/pdf/2301.00001']);
assert.ok(r.body.items[0].abstract); assert.ok(!('score' in r.body.items[0]));
// Same title, another first author: two different papers.
assert.equal((await go('good paper', net({ crossref: [work({})], arxiv: feed(entry('2301.00001', 'Good Paper', 'Bo Li')) }))).body.count, 2);
// The lock: arXiv is called at the start of a window of its own, after skipping the taken ones, and never without a lock.
n = net({ crossref: [work({})], taken: 1 }); await go('good paper', n); assert.equal(n.at.length, 1); assert.equal(n.at[0] % 6000, 0); assert.equal(n.calls.filter((u) => u.includes('abacus')).length, 2);
n = net({ crossref: [work({})], lock: false }); r = await go('good paper', n); assert.equal(n.at.length, 0); assert.deepEqual(r.body.sources.arxiv, { ok: false, reason: 'rate_lock_unavailable' }); assert.equal(r.body.complete, false); assert.equal(r.delivered, true);
n = net({ crossref: [work({})], taken: 99 }); r = await go('good paper', n); assert.equal(n.at.length, 0); assert.equal(r.body.sources.arxiv.reason, 'busy');
// A failed source is never "no paper": not charged, and the note says so.
r = await go('good paper', net({ status: { crossref: 503 } })); assert.equal(r.delivered, false); assert.equal(r.body.sources.crossref.reason, 'http_503'); assert.match(r.body.note, /not proof/);
r = await go('good paper', net({})); assert.equal(r.delivered, false); assert.equal(r.body.complete, true); assert.match(r.body.note, /No match/);
r = await go('good paper', net({ crossref: [work({})], status: { arxiv: 429 } })); assert.equal(r.body.sources.arxiv.reason, 'rate_limited');
// Only the source asked for; ids go to the source that knows them.
n = net({ crossref: [work({})] }); await go('good paper', n, { source: 'crossref' }); assert.ok(n.calls.every((u) => u.includes('crossref')));
n = net({ arxiv: feed(entry('1706.03762', 'Attention')) }); await go('10.48550/arXiv.1706.03762', n); assert.ok(n.calls.some((u) => u.includes('id_list=1706.03762'))); assert.ok(!n.calls.some((u) => u.includes('crossref')));
assert.equal((await go('10.1/none', net({}))).delivered, false);
// Years and order.
const many = [work({ DOI: '10.1/1', title: ['Good one'], issued: { 'date-parts': [[2020]] }, 'is-referenced-by-count': 5 }), work({ DOI: '10.1/2', title: ['Good two'], issued: { 'date-parts': [[2025, 3]] }, 'is-referenced-by-count': 1 }), work({ DOI: '10.1/3', title: ['Good three'], issued: { 'date-parts': [[null]] }, 'is-referenced-by-count': 50 })];
const order = async (o) => (await go('good', net({ crossref: many }), o)).body.items.map((i) => i.doi.slice(-1)).join('');
assert.equal(await order({ sort: 'citations' }), '312'); assert.equal(await order({ sort: 'recency' }), '213'); assert.equal(await order({ year_from: '2021' }), '2'); assert.equal(await order({ year_to: '2021' }), '1'); assert.equal((await order({ maxItems: '1' })).length, 1);

// The 402 through data.js: price, receiver, network, and the example has the shape of a real answer.
globalThis.fetch = async (u) => { throw new Error(`unexpected fetch ${u}`); };
const call = async (url) => { const out = {}; const res = { setHeader() { return res; }, status(s) { out.status = s; return res; }, json(j) { out.json = j; return res; }, end() { return res; } }; await data({ method: 'GET', url, headers: {}, query: {} }, res); return out; };
for (const u of ['/api/paper-search', '/api/data?service=paper-search', '/api/paper-search?q=llm&maxItems=5']) {
  const x = await call(u), acc = x.json.accepts.find((y) => y.network === 'eip155:8453');
  assert.equal(x.status, 402, u); assert.equal(acc.amount, '10000'); assert.equal(acc.payTo, '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7');
  assert.ok(x.json.resource.description.length <= 500); assert.ok(x.json.resource.tags.length <= 5);
}
assert.equal((await call('/api/paper-search?q=x&sort=foo')).status, 400);
const bazaar = (await call('/api/paper-search')).json.extensions.bazaar, listed = bazaar.schema.properties.input.properties.queryParams;
assert.deepEqual(listed.required, ['q']);
const spec = JSON.parse(fs.readFileSync(new URL('../../public/openapi.json', import.meta.url))).paths['/api/paper-search'].get;
for (const k of Object.keys(listed.properties)) assert.ok(spec.parameters.some((x) => x.name === k), k);
const top = spec.responses['200'].content['application/json'].schema.properties, live = (await go('good paper', net({ crossref: [work({})] }))).body;
for (const o of [bazaar.info.output.example, live]) { for (const k of Object.keys(o)) assert.ok(top[k], k); for (const k of Object.keys(o.items[0])) assert.ok(top.items.items.properties[k], k); }
console.log('paper-search: ok');
