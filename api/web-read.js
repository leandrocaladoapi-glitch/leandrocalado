// GET /api/web-read?url=https://example.com/page — one paid call for up to 5 public pages. Core in _web-read.js.
import { paidGet } from './_sell.js';
import { parseUrls, readPages } from './_web-read.js';

export const DESCRIPTION = 'Web page to markdown: scrape any public URL to clean, LLM-ready Markdown, 1 to 5 pages in one call. Main content without menus, tables kept, absolute links, title, author, date and sha256. GET ?url=https://example.com (separate several with a space). Fetch webpage content for RAG and research. Plain HTTP fetch: no JavaScript, no login; robots.txt is respected. US$0.001 per call, not per page, in USDC on Base. If no page can be read, no charge.';
export const PARAM = { type: 'string', description: 'One public http(s) URL, or up to 5 separated by spaces (%20), e.g. https://example.com/article' };
export default paidGet({
  service: 'web-read', name: 'Web Read: URL to Markdown', amount: '1000', launchPrice: true, description: DESCRIPTION, param: 'url', paramSchema: PARAM,
  tags: ['url to markdown', 'read web page', 'web scraping', 'webpage content for llm', 'article extractor'], example: 'https://en.wikipedia.org/wiki/Data_engineering',
  exampleOut: { paid: true, read: 1, failed: 0, pages: [{ url: 'https://en.wikipedia.org/wiki/Data_engineering', ok: true, title: 'Data engineering - Wikipedia', markdown: 'Data engineering is a software engineering approach...', characters: 9000, truncated: false, sha256: 'hex sha256 of markdown' }] },
  parse: parseUrls, run: readPages,
});
