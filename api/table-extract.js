// GET /api/table-extract?url=https://example.com/page — one paid call for the tables of up to 5 public pages. Core in _table-extract.js.
import { paidGet } from './_sell.js';
import { parseUrls, extractPages } from './_table-extract.js';

export const DESCRIPTION = 'Extract tables from a web page as JSON: HTML table to typed JSON, 1 to 5 pages in one call (colspan and rowspan expanded, footnote marks removed, layout tables skipped), plus CSV/TSV files and Markdown tables. Per column: a unique snake_case key, type (integer, number, percent, boolean, date, datetime, string) and null count; typed rows and a sha256. GET ?url=https://example.com. US$0.001 per call, not per page, in USDC on Base. No table found, no charge.';
export const PARAM = { type: 'string', description: 'One public http(s) URL of an HTML page, CSV/TSV file or Markdown file, or up to 5 separated by spaces (%20)' };
export default paidGet({
  service: 'table-extract', name: 'Table Extract: HTML to JSON', amount: '1000', launchPrice: true, description: DESCRIPTION, param: 'url', paramSchema: PARAM,
  tags: ['html table to json', 'extract tables', 'table extraction', 'csv to json', 'web page tables'], example: 'https://raw.githubusercontent.com/datasets/gdp/main/data/gdp.csv',
  exampleOut: { paid: true, tables_found: 1, pages: [{ url: 'https://raw.githubusercontent.com/datasets/gdp/main/data/gdp.csv', ok: true, table_count: 1, tables: [{ delimiter: ',', header_rows: 1, columns: [{ key: 'country_name', name: 'Country Name', type: 'string', nulls: 0 }, { key: 'country_code', name: 'Country Code', type: 'string', nulls: 0 }, { key: 'year', name: 'Year', type: 'integer', nulls: 0 }, { key: 'value', name: 'Value', type: 'number', nulls: 0 }], rows: [['Aruba', 'ABW', 1986, 405586592.178771]], row_count: 5000, truncated: true, sha256: 'hex sha256 of keys, types and rows' }] }] },
  parse: parseUrls, run: extractPages,
});
