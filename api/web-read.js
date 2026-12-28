// GET /api/web-read?url=https://example.com/page — one paid call for up to 5 public pages. Core in _web-read.js.
import { paidGet } from './_sell.js';
import { parseUrls, readPages } from './_web-read.js';

export const DESCRIPTION = 'Read up to 5 public web pages in one call as clean Markdown: main content without menus, tables kept as tables, absolute links, title, author, date and a sha256 of the text. GET ?url=https://example.com (separate several with a space). For RAG, research and data pipelines. Plain HTTP fetch: pages that need JavaScript or a login are not read; robots.txt is respected. US$0.002 per call, not per page, in USDC on Base. If no page can be read, no charge.';
export const PARAM = { type: 'string', description: 'One public http(s) URL, or up to 5 separated by spaces (%20), e.g. https://example.com/article' };
export default paidGet({
  service: 'web-read', name: 'Web Read', amount: '2000', launchPrice: true, description: DESCRIPTION, param: 'url', paramSchema: PARAM,
  tags: ['web-scraping', 'markdown', 'web-reader', 'rag', 'extract'], example: 'https://en.wikipedia.org/wiki/Data_engineering',
  exampleOut: { paid: true, read: 1, failed: 0, pages: [{ url: 'https://en.wikipedia.org/wiki/Data_engineering', ok: true, title: 'Data engineering - Wikipedia', markdown: 'Data engineering is a software engineering approach...', characters: 9000, truncated: false, sha256: 'hex sha256 of markdown' }] },
  parse: parseUrls, run: readPages,
});
