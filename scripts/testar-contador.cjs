const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
// Teste do public/contador.js num Chromium local, sem rede: intercepta as chamadas ao Abacus (GA4 e Umami bloqueados).
// Páginas abertas por page.goto não têm referrer, então o canal é sempre "direto".
// Uso: node scripts/testar-contador.cjs   (precisa do pacote playwright com Chromium instalado; não roda no build)
const os = require('os');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'contador-'));
fs.copyFileSync(path.join(__dirname, '..', 'public', 'contador.js'), path.join(root, 'contador.js'));
for (const p of ['a', 'b']) fs.writeFileSync(path.join(root, p + '.html'), `<html><body><h1>${p}</h1><a id=amz href='https://www.amazon.com/dp/B0HHHDL9TB'>x</a><script defer src='/contador.js'></script></body></html>`);
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split(/[?#]/)[0]); if (fs.existsSync(f)) { r.end(fs.readFileSync(f)); } else { r.statusCode = 404; r.end(); } }).listen(8765);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let falhas = 0;
function check(nome, got, exp) { const ok = JSON.stringify(got) === JSON.stringify(exp); if (!ok) falhas++; console.log((ok ? 'OK   ' : 'FALHA') + ' ' + nome + ' -> ' + JSON.stringify(got) + (ok ? '' : ' esperado ' + JSON.stringify(exp))); }
async function ctx(browser, { webdriver = false, hidden = false, ua } = {}) {
  const c = await browser.newContext({ userAgent: ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' });
  const hits = [];
  await c.route('https://abacus.jasoncameron.dev/**', r => { hits.push(r.request().url().split('/').pop()); r.fulfill({ status: 200, body: '{}' }); });
  await c.route(/googletagmanager|umami|google-analytics/, r => r.fulfill({ status: 200, body: '' }));
  await c.route('https://www.amazon.com/**', r => r.fulfill({ status: 200, body: 'amz' }));
  await c.addInitScript(([wd, hid]) => {
    if (!wd) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    if (hid) Object.defineProperty(Document.prototype, 'visibilityState', { get: () => 'hidden' });
  }, [webdriver, hidden]);
  const p = await c.newPage();
  const take = () => { const h = hits.splice(0).map(k => k.replace(/\d{4}-\d\d-\d\d/, 'D')); return h.sort(); };
  return { c, p, take };
}
(async () => {
  const b = await chromium.launch();
  const U = 'http://localhost:8765/';
  let t = await ctx(b, { webdriver: true }); await t.p.goto(U + 'a.html'); await sleep(2000);
  check('navegador automatizado (webdriver) não conta', t.take(), []); await t.c.close();
  t = await ctx(b, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }); await t.p.goto(U + 'a.html'); await sleep(2000);
  check('Googlebot não conta', t.take(), []); await t.c.close();
  t = await ctx(b, { ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0 Safari/537.36' }); await t.p.goto(U + 'a.html'); await sleep(2000);
  check('HeadlessChrome não conta', t.take(), []); await t.c.close();
  t = await ctx(b, { hidden: true }); await t.p.goto(U + 'a.html'); await sleep(2000);
  check('aba em segundo plano não conta', t.take(), []); await t.c.close();
  t = await ctx(b); await t.p.goto(U + 'a.html'); await sleep(500); await t.p.goto('about:blank'); await sleep(1500);
  check('saiu antes de 1,5 s não conta', t.take(), []); await t.c.close();
  t = await ctx(b); await t.p.goto(U + 'a.html'); await sleep(2000);
  check('visita real conta 1 visita e 1 visualização', t.take(), ['dia-D', 'pg-a', 'pv-total', 'total', 'visita-dia-D-src-direto', 'visita-pg-a-src-direto', 'visita-src-direto']);
  await t.p.reload(); await sleep(2000);
  check('recarregar não conta de novo', t.take(), []);
  await t.p.goto(U + 'b.html'); await sleep(2000);
  check('segunda página na mesma sessão: só visualização', t.take(), ['pg-b', 'pv-total', 'visita-pg-b-src-direto']);
  await t.p.goto(U + 'a.html'); await sleep(2000);
  check('voltar à página a: nada', t.take(), []);
  await t.p.click('#amz'); await sleep(800);
  check('clique na Amazon conta o clique', t.take(), ['amazon-b0hhhdl9tb', 'amazon-dia-D', 'amazon-dia-D-b0hhhdl9tb', 'amazon-loja-com', 'amazon-pg-a', 'amazon-src-direto', 'amazon-total']);
  await t.c.close();
  t = await ctx(b); await t.p.goto(U + 'a.html'); await sleep(200); await t.p.mouse.click(5, 5); await sleep(300);
  check('interação antes de 1,5 s conta na hora', t.take(), ['dia-D', 'pg-a', 'pv-total', 'total', 'visita-dia-D-src-direto', 'visita-pg-a-src-direto', 'visita-src-direto']); await t.c.close();
  t = await ctx(b); await t.p.goto(U + 'a.html?nocount'); await sleep(2000);
  check('?nocount não conta', t.take(), []);
  const p2 = await t.c.newPage(); await p2.goto(U + 'b.html'); await sleep(2000);
  check('depois de ?nocount, nova aba do mesmo navegador também não conta', t.take(), []);
  await p2.goto(U + 'b.html?count=1'); await sleep(2000);
  check('?count=1 religa a contagem', t.take(), ['dia-D', 'pg-b', 'pv-total', 'total', 'visita-dia-D-src-direto', 'visita-pg-b-src-direto', 'visita-src-direto']);
  await t.c.close();
  await b.close(); srv.close();
  console.log(falhas ? `${falhas} falha(s)` : 'todos os testes passaram'); process.exit(falhas ? 1 : 0);
})();
