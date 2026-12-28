// Checagens que liberam a publicação automática de um PR (rodam depois de `npm run build`).
// 1. Nenhum dado de vendas/anúncios entra no repositório público.
// 2. Todo link interno e todo arquivo referenciado nas páginas geradas existe em dist/ do jeito que a Vercel serve
//    (sem cleanUrls: /x só abre se existir dist/x, dist/x/index.html ou um rewrite em vercel.json; dist/x.html sozinho não basta).
// 3. sitemap.xml só aponta para páginas que existem.
// Uso: node scripts/checar-publicacao.mjs [ref-base]   (ref-base padrão: origin/main)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const SITE = 'https://leandrocaladoferreira.com';
const erros = [];

// ---------- 1. Dados de vendas ----------
const base = process.argv[2] || 'origin/main';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const arquivos = git('diff', '--name-only', '--diff-filter=AM', `${base}...HEAD`).split('\n').filter(Boolean);
for (const arq of arquivos) {
  if (/\.(csv|xlsx|xls|tsv)$/i.test(arq)) erros.push(`Dados: planilha no PR (${arq}). Planilhas de vendas/anúncios ficam só no time-marketing.`);
}
const proibidos = /\b(KENP|ACOS)\b|Royalties Estimator|catalogo_vendas|dados\/(kdp|anuncios)\//;
// Este próprio arquivo contém a lista de termos proibidos, então fica fora da varredura.
const adicionadas = git('diff', '-U0', `${base}...HEAD`, '--', '.', ':(exclude)scripts/checar-publicacao.mjs').split('\n')
  .filter((l) => l.startsWith('+') && !l.startsWith('+++'));
for (const linha of adicionadas) {
  if (proibidos.test(linha)) erros.push(`Dados: termo de vendas/anúncios no PR: ${linha.slice(0, 160)}`);
}

// ---------- 2. Links internos ----------
if (!fs.existsSync(DIST)) {
  console.error('dist/ não existe: rode `npm run build` antes.');
  process.exit(1);
}
const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const rewrites = (vercel.rewrites || []).filter((r) => r.source !== '/(.*)').map((r) => {
  const nomes = [];
  const re = new RegExp('^' + r.source.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, n) => { nomes.push(n); return '([^/]+)'; }) + '$');
  return { re, nomes, destino: r.destination };
});

const existe = (rel) => {
  const p = path.join(DIST, rel);
  return fs.existsSync(p) && fs.statSync(p).isFile();
};
function resolve(rota) {
  const limpa = decodeURIComponent(rota).replace(/\/+$/, '') || '/';
  if (limpa === '/') return existe('index.html');
  const rel = limpa.slice(1);
  if (existe(rel) || existe(`${rel}/index.html`)) return true;
  // Função serverless direta da Vercel: /api/x é servido por api/x.js na raiz, sem rewrite.
  if (/^\/api\/[\w-]+$/.test(limpa) && ['.js', '.mjs', '.ts'].some((ext) => fs.existsSync(rel + ext))) return true;
  for (const r of rewrites) {
    const m = limpa.match(r.re);
    if (!m) continue;
    let destino = r.destino;
    r.nomes.forEach((n, i) => { destino = destino.replace(`:${n}`, m[i + 1]); });
    if (existe(destino.slice(1))) return true;
    // Rewrite para função serverless da Vercel: /api/x é servido por api/x.js (ou .ts/.mjs) na raiz do repo.
    if (/^\/api\/[\w-]+$/.test(destino) && ['.js', '.mjs', '.ts'].some((ext) => fs.existsSync(destino.slice(1) + ext))) return true;
  }
  return false;
}

function paginas(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? paginas(p) : e.name.endsWith('.html') ? [p] : [];
  });
}

const atributo = /\b(?:href|src)\s*=\s*"([^"]+)"/g;
let verificados = 0;
for (const arq of paginas(DIST)) {
  const html = fs.readFileSync(arq, 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const pasta = '/' + path.relative(DIST, path.dirname(arq)).split(path.sep).join('/');
  for (const [, bruto] of html.matchAll(atributo)) {
    let url = bruto.trim();
    if (url.startsWith(SITE)) url = url.slice(SITE.length) || '/';
    if (/^(#|mailto:|tel:|data:|javascript:|https?:|\/\/|\{)/i.test(url)) continue;
    const rota = url.split('#')[0].split('?')[0];
    if (!rota) continue;
    const absoluta = rota.startsWith('/') ? rota : path.posix.normalize(`${pasta}/${rota}`);
    verificados++;
    if (!resolve(absoluta)) erros.push(`Link quebrado em ${path.relative(DIST, arq)}: ${bruto}`);
  }
}

// ---------- 3. Sitemap ----------
const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const rota = loc.trim().replace(SITE, '') || '/';
  if (!resolve(rota)) erros.push(`Sitemap aponta para página inexistente: ${loc}`);
}

// ---------- 4. Funções da Vercel ----------
// Com 13 funções o deploy falhou (28/12/2026, PR #243); com 12 ou menos passa. Arquivo com _ no começo não conta.
const funcoes = fs.readdirSync('api').filter((f) => /\.(js|ts|mjs)$/.test(f) && !f.startsWith('_'));
if (funcoes.length > 12) erros.push(`api/ tem ${funcoes.length} funções; acima de 12 o deploy da Vercel falha. Junte duas ou sirva o conteúdo como arquivo.`);

const unicos = [...new Set(erros)];
if (unicos.length) {
  console.error(`Publicação bloqueada: ${unicos.length} problema(s).`);
  for (const e of unicos) console.error(`- ${e}`);
  process.exit(1);
}
console.log(`Checagens de publicação ok: ${arquivos.length} arquivo(s) no PR sem dados de vendas, ${verificados} links internos e o sitemap conferidos.`);
