// GET /api/paper-search, full price (US$0.01). Core in _papers.js. Served by data.js through a rewrite in vercel.json.
import { paidGet } from './_sell.js';
import { parsePapers, searchPapers } from './_papers.js';

export const PAPERS_DESCRIPTION = "Academic paper search over Crossref and arXiv in one call, merged into one ranked list without duplicates. GET ?q=retrieval augmented generation. Title, authors, year, venue, DOI, citation count, retraction flag, open PDF link and arXiv abstract. A DOI or arXiv id works as q. Filters: year_from, year_to, source; sort by relevance, recency or citations. Names any source that did not answer. US$0.01 per call in USDC on Base. No key. No result, no charge.";
export const PAPERS_PARAMS = {
  "q": {
    "type": "string",
    "description": "Search words, a title, a DOI or an arXiv id, up to 300 characters, e.g. retrieval augmented generation"
  },
  "source": {
    "type": "string",
    "description": "all (default), crossref or arxiv",
    "enum": [
      "all",
      "crossref",
      "arxiv"
    ]
  },
  "maxItems": {
    "type": "string",
    "description": "1 to 20, default 10"
  },
  "year_from": {
    "type": "string",
    "description": "Earliest publication year, inclusive"
  },
  "year_to": {
    "type": "string",
    "description": "Latest publication year, inclusive"
  },
  "sort": {
    "type": "string",
    "description": "relevance (default), recency or citations; the last two reorder the relevant matches",
    "enum": [
      "relevance",
      "recency",
      "citations"
    ]
  }
};
const { q: PAPERS_Q, ...OPTIONAL } = PAPERS_PARAMS;
export const paperSearchApi = paidGet({
  service: 'paper-search', name: 'Paper Search', amount: '10000', description: PAPERS_DESCRIPTION, param: 'q', paramSchema: PAPERS_Q, queryProps: OPTIONAL,
  tags: ['academic paper search', 'arxiv search', 'research papers', 'crossref', 'citations'], example: 'Text-to-SQL Empowered by Large Language Models',
  // Real answer on 2026-12-31 with maxItems=1; the abstract is cut here, not in the paid answer.
  exampleOut: {"paid": true, "count": 1, "complete": true, "sources": {"crossref": {"ok": true, "candidates": 40}, "arxiv": {"ok": true, "candidates": 9}}, "items": [{"title": "Text-to-SQL Empowered by Large Language Models: A Benchmark Evaluation", "year": 2024, "date": "2024-01", "venue": "Proceedings of the VLDB Endowment", "publisher": "Association for Computing Machinery (ACM)", "type": "journal-article", "doi": "10.14778/3641204.3641221", "arxiv_id": "2308.15363", "url": "https://doi.org/10.14778/3641204.3641221", "pdf_url": "https://arxiv.org/pdf/2308.15363", "license": null, "citations": 375, "retracted": false, "abstract": "Large language models (LLMs) have emerged as a new paradigm for Text-to-SQL task. [...]", "sources": ["crossref", "arxiv"], "authors": ["Dawei Gao", "Haibin Wang", "Yaliang Li", "Xiuyu Sun", "Yichen Qian", "Bolin Ding", "Jingren Zhou"]}], "checked_at": "2026-12-31T22:05:42.094Z"},
  parse: parsePapers, run: (input) => searchPapers(input),
  // One known DOI and one known arXiv id: proves this server reaches both sources.
  ready: async () => {
    const [a, b] = await Promise.all(['10.1038/nature14539', '1706.03762'].map((q) => searchPapers(parsePapers(q).input, undefined, 14000)));
    return { probe_ok: a.delivered && b.delivered, probe_sources: { ...a.body.sources, ...b.body.sources } };
  },
});
export default { 'paper-search': paperSearchApi };
