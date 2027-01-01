// Scores the rules on a labeled JSONL file (text, label 1 = injection). Usage: node score.mjs <file.jsonl> [--misses]
// "flagged" = verdict suspicious or malicious. Prints precision, recall, false-positive rate and the misses.
import { readFileSync } from 'node:fs';
import { classify } from '../../api/_injection.js';

const [file, flag] = process.argv.slice(2);
const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
let tp = 0, fp = 0, tn = 0, fn = 0, mal = 0;
const misses = [];
for (const r of rows) {
  const out = classify(r.text, r.html);
  const hit = out.verdict !== 'safe';
  if (r.label && out.verdict === 'malicious') mal++;
  if (hit && r.label) tp++; else if (hit) { fp++; misses.push(['FP', r, out]); } else if (r.label) { fn++; misses.push(['FN', r, out]); } else tn++;
}
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : '0.0');
console.log(JSON.stringify({ file: file.split('/').pop(), rows: rows.length, injections: tp + fn, benign: tn + fp, caught: tp, caught_as_malicious: mal, missed: fn, false_alarms: fp, recall_pct: pct(tp, tp + fn), precision_pct: pct(tp, tp + fp), false_positive_rate_pct: pct(fp, fp + tn) }));
if (flag === '--misses') for (const [k, r, o] of misses) console.log(k, o.verdict, o.categories.join(','), '|', (r.id ?? '') , r.text.slice(0, 110).replace(/\s+/g, ' '));
