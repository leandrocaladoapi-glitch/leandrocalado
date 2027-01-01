// Lists every address per pair and per city in resourceUrls of /.well-known/x402. Run after changing api/_items.js:
//   node scripts/items/apply.mjs
// "resources" keeps one entry per service on purpose: our registration job reads it, and one directory entry per city would be spam.
import fs from 'node:fs';
import { itemPaths } from '../../api/_items.js';

const file = 'public/.well-known/x402', j = JSON.parse(fs.readFileSync(file, 'utf8'));
const isItem = (u) => /\/api\/(weather|exchange-rate)\/./.test(u);
j.resourceUrls = [...j.resourceUrls.filter((u) => !isItem(u)), ...itemPaths().map((p) => `https://leandrocaladoferreira.com${p}`)];
fs.writeFileSync(file, `${JSON.stringify(j, null, 1)}\n`);
console.log(`${j.resourceUrls.length} addresses listed`);
