// Gera dist/feed.xml (RSS 2.0) com os artigos e guias grátis em inglês e põe
// <link rel="alternate" type="application/rss+xml"> no <head> de todas as páginas geradas.
// Roda no fim do `npm run build`. Fonte: sitemap.xml + o HTML já gerado em dist/.
// Data de cada item: datePublished do JSON-LD da página; sem ele, o <lastmod> do sitemap.
import fs from 'node:fs';
import path from 'node:path';

const DIST = 'dist';
const SITE = 'https://leandrocaladoferreira.com';
const FEED_PATH = '/feed.xml';
const FEED_TITLE = 'Leandro Calado Ferreira: data engineering, AI and autonomous agents';
const HEAD_LINK = `<link rel="alternate" type="application/rss+xml" title="${FEED_TITLE}" href="${FEED_PATH}" />`;

// Páginas que entram no feed: artigos, laboratório e guias grátis em inglês.
// Hubs, páginas de idioma (/pt/, /es/...) e páginas institucionais ficam de fora.
const INCLUIR = [
  /^\/trend-radar$/,
  /^\/income-skills\/episode-[^/]+$/,
  /^\/income-skills\/digital-product-landing-page-no-sales$/,
  /^\/income-skills\/claude-skills-not-triggering$/,
  /^\/ai-agent-reliability\/[^/]+$/,
  /^\/data-engineering\/[^/]+$/,
  /^\/harness-engineering\/[^/]+$/,
  /^\/ai-crime-files\/[^/]+$/,
  /^\/books\/(agentic-data-engineering-practice|mcp-in-production-2026|from-demo-to-production|ai-agent-reliability-engineering)$/,
];
// Fora do foco do site (IA e direito): fica no ar, mas não entra no feed.
const EXCLUIR = [/^\/ai-crime-files\/who-is-liable-when-ai-commits-a-crime$/];

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const desfaz = (s) => String(s)
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function arquivoDaRota(rota) {
  const rel = rota.replace(/^\//, '');
  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  const rw = (vercel.rewrites || []).find((r) => r.source === rota);
  const candidatos = [
    rw && rw.destination.replace(/^\//, ''),
    `${rel}.html`,
    `${rel}/index.html`,
  ].filter(Boolean);
  for (const c of candidatos) {
    const p = path.join(DIST, c);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      const html = fs.readFileSync(p, 'utf8');
      // Arquivo que só redireciona não serve como fonte.
      if (/http-equiv="refresh"/i.test(html) && html.length < 2000) continue;
      return html;
    }
  }
  return null;
}

function dataPublicada(html) {
  const m = html.match(/"datePublished"\s*:\s*"([^"]+)"/);
  return m ? m[1] : null;
}

const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
const itens = [];
for (const [, bloco] of sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const loc = (bloco.match(/<loc>([^<]+)<\/loc>/) || [])[1]?.trim();
  if (!loc) continue;
  const rota = loc.replace(SITE, '') || '/';
  if (!INCLUIR.some((re) => re.test(rota)) || EXCLUIR.some((re) => re.test(rota))) continue;
  const html = arquivoDaRota(rota);
  if (!html) continue;
  const titulo = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1]?.trim();
  const descricao = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1];
  const data = dataPublicada(html) || (bloco.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1];
  if (!titulo || !data) continue;
  const quando = new Date(data.length === 10 ? `${data}T12:00:00Z` : data);
  if (Number.isNaN(quando.getTime())) continue;
  itens.push({ loc, titulo: desfaz(titulo), descricao: desfaz(descricao || ''), quando });
}
itens.sort((a, b) => b.quando - a.quando || a.loc.localeCompare(b.loc));

if (!itens.length) {
  console.error('Feed: nenhum artigo encontrado no sitemap. Confira os padrões de INCLUIR.');
  process.exit(1);
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(FEED_TITLE)}</title>
    <link>${SITE}/</link>
    <atom:link href="${SITE}${FEED_PATH}" rel="self" type="application/rss+xml" />
    <description>Articles, free labs and pocketbooks on data engineering, LLMs applied to data and autonomous AI agents, with code you can run.</description>
    <language>en</language>
    <lastBuildDate>${itens[0].quando.toUTCString()}</lastBuildDate>
${itens.map((i) => `    <item>
      <title>${esc(i.titulo)}</title>
      <link>${i.loc}</link>
      <guid isPermaLink="true">${i.loc}</guid>
      <pubDate>${i.quando.toUTCString()}</pubDate>
      <description>${esc(i.descricao)}</description>
    </item>`).join('\n')}
  </channel>
</rss>
`;
fs.writeFileSync(path.join(DIST, 'feed.xml'), xml);

// Link do feed no <head> de todas as páginas geradas.
function paginas(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? paginas(p) : e.name.endsWith('.html') ? [p] : [];
  });
}
let comLink = 0;
for (const arq of paginas(DIST)) {
  const html = fs.readFileSync(arq, 'utf8');
  if (html.includes('application/rss+xml')) { comLink++; continue; }
  if (!/<\/head>/i.test(html)) continue;
  fs.writeFileSync(arq, html.replace(/<\/head>/i, `${HEAD_LINK}\n</head>`));
  comLink++;
}
console.log(`Feed: ${itens.length} artigos em dist/feed.xml; link do feed no <head> de ${comLink} páginas.`);
