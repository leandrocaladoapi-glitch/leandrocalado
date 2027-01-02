// node scripts/web-checks/real-sites.mjs — runs the uptime-check code once over the 200 real sites in real-sites.json and compares with
// the saved answers of January 2, 2027. Needs open internet; sends one request per site (two when the first gets no answer). No payment.
import fs from 'node:fs';
import { uptime } from '../../api/_web-checks.js';

const { sites } = JSON.parse(fs.readFileSync(new URL('./real-sites.json', import.meta.url))), names = Object.keys(sites), got = {};
let i = 0;
await Promise.all(Array.from({ length: 10 }, async () => { while (i < names.length) { const s = names[i++]; got[s] = (await uptime(`https://${s}/`)).body; } }));
console.log(`up: ${names.filter((s) => got[s].up).length} of ${names.length}`);
for (const s of names) if (Boolean(got[s].up) !== sites[s].after[0].up) console.log(s, 'saved', sites[s].after[0], 'now', { up: got[s].up, status: got[s].status, reason: got[s].reason });
process.exit(0);
