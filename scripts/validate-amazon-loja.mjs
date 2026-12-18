// Confere a loja local da Amazon: a cópia em public/amazon-loja.js é igual ao bloco de public/contador.js
// e a tabela de fuso -> loja troca só links de livro do amazon.com.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const contador = readFileSync("public/contador.js", "utf8");
const loja = readFileSync("public/amazon-loja.js", "utf8");
if (!contador.startsWith(loja.trimEnd())) {
  console.error("public/amazon-loja.js difere do bloco inicial de public/contador.js");
  process.exit(1);
}

const casos = [
  ["America/Sao_Paulo", "https://www.amazon.com/dp/B0HHZXPJV1", "https://www.amazon.com.br/dp/B0HHZXPJV1"],
  ["Europe/Berlin", "https://amazon.com/dp/b0gyg3wg4q?tag=x", "https://www.amazon.de/dp/B0GYG3WG4Q"],
  ["Europe/London", "https://www.amazon.com/Some-Title/dp/B0F6569VCX/", "https://www.amazon.co.uk/dp/B0F6569VCX"],
  ["Australia/Sydney", "https://www.amazon.com/gp/product/B0GZY8NM3L", "https://www.amazon.com.au/dp/B0GZY8NM3L"],
  ["America/New_York", "https://www.amazon.com/dp/B0HHZXPJV1", "https://www.amazon.com/dp/B0HHZXPJV1"],
  ["Europe/Berlin", "https://www.amazon.com.br/dp/B0DXRS8V56", "https://www.amazon.com.br/dp/B0DXRS8V56"],
  ["Europe/Berlin", "https://www.amazon.com/author/leandrocalado", "https://www.amazon.com/author/leandrocalado"],
];
let falhas = 0;
for (const [tz, de, para] of casos) {
  const ctx = {
    window: {},
    document: { addEventListener() {} },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: tz }) }) },
    Date,
  };
  vm.runInNewContext(loja, ctx);
  const got = ctx.window.lcAmazonLoja.local(de);
  if (got !== para) { console.error(`${tz}: ${de} -> ${got} (esperado ${para})`); falhas++; }
}
if (falhas) process.exit(1);
console.log(`amazon-loja: ${casos.length} casos ok`);
