// node scripts/paper-search/real.mjs — known papers against the live sources. The ranking was adjusted on cases.json;
// cases-2.json was written after that and before its first run, so it is the fair number.
// It uses the same lock as production, so it keeps arXiv's limit of one request every three seconds.
import { readFileSync } from 'node:fs';
import { parsePapers, searchPapers } from '../../api/_papers.js';
async function set(file) {
  const cases = JSON.parse(readFileSync(new URL(file, import.meta.url)));
  let first = 0, top5 = 0, partial = 0; const ms = [];
  for (const c of cases) {
    const t = Date.now(), { body: b } = await searchPapers(parsePapers(c.q).input);
    ms.push(Date.now() - t);
    const at = b.items.findIndex((p) => [c.want, c.or].filter(Boolean).some((w) => p.doi === w.toLowerCase() || p.arxiv_id === w));
    if (at === 0) first++; if (at >= 0 && at < 5) top5++; if (!b.complete) partial++;
    console.log(at + 1 || '-', `${ms.at(-1)} ms`, c.q, JSON.stringify(b.sources));
    if (at !== 0) for (const p of b.items.slice(0, 3)) console.log('     ', p.doi, p.citations, p.title);
  }
  ms.sort((a, b) => a - b);
  console.log(JSON.stringify({ file, date: new Date().toISOString(), cases: cases.length, first, top5, partial, median_ms: ms[ms.length >> 1], max_ms: ms.at(-1) }));
}
await set('./cases.json');
await set('./cases-2.json');
for (const [q, p] of [['retrieval augmented generation evaluation', 'year_from=2025&maxItems=5'], ['text-to-SQL benchmark', 'sort=citations&maxItems=5'], ['CRISPR off-target effects', 'sort=recency&maxItems=5']]) {
  const { body: b } = await searchPapers(parsePapers(q, new URLSearchParams(p)).input);
  console.log(q, p, JSON.stringify(b.sources)); for (const i of b.items) console.log('     ', i.date, i.citations, i.type, i.doi, i.title);
}
console.log(JSON.stringify((await searchPapers(parsePapers('Text-to-SQL Empowered by Large Language Models', new URLSearchParams('maxItems=1')).input)).body));
console.log('retracted', JSON.stringify((await searchPapers(parsePapers('10.1016/S0140-6736(97)11096-0').input)).body.items.map((p) => [p.title, p.retracted])));
