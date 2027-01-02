// node scripts/web-read/real-sites.mjs — reads the home page of the 200 real sites in ../web-checks/real-sites.json with the web-read
// code and compares with the answers saved in real-sites.json (January 2, 2027, "after"). Needs open internet and the npm packages of
// the site; sends a robots.txt request and a page request per site. No payment.
import fs from 'node:fs';
import { readPages } from '../../api/_web-read.js';

const saved = JSON.parse(fs.readFileSync(new URL('./real-sites.json', import.meta.url))).sites, names = Object.keys(saved), got = {};
let i = 0;
await Promise.all(Array.from({ length: 20 }, async () => { while (i < names.length) { const s = names[i++]; const p = (await readPages([`https://${s}/`])).body.pages[0]; got[s] = [p.ok, p.error || null]; } }));
const lost = (x) => x[1] === 'the site could not be reached' || x[1] === 'timed out';
console.log(`read: ${names.filter((s) => got[s][0]).length} of ${names.length}; unreachable or timed out: ${names.filter((s) => lost(got[s])).length}`);
for (const s of names) if (got[s][0] !== saved[s].after[0][0]) console.log(s, 'saved', saved[s].after[0], 'now', got[s]);
process.exit(0);
