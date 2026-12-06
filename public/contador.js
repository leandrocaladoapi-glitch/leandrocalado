// Contador de visitas sem cookies e sem conta (Abacus, API pública de contadores).
// Conta visitas (sessões) no total e por dia, visualizações por página e cliques em links da Amazon e do Hugging Face.
// Não usa cookies e não envia dados pessoais: só incrementa contadores. Guarda no sessionStorage
// (apagado ao fechar a aba) quais contadores esta aba já incrementou, para contar no máximo uma visita por sessão.
//
// O que NÃO é contado:
// - robôs e navegadores automatizados (navigator.webdriver, user-agent de robô, headless, Lighthouse);
// - páginas pré-carregadas ou abertas em segundo plano que ninguém chegou a ver;
// - recarregar a mesma página na mesma sessão;
// - checagens do próprio time: abrir qualquer página com ?nocount (ou #nocount) desliga a contagem
//   neste navegador de vez (localStorage "lc-nocount"); ?count=1 religa.
//
// Chaves: total e dia-AAAA-MM-DD = visitas (1 por sessão); pv-total e pg-<caminho> = visualizações
// (1 por página por sessão). A soma dos pg-* nunca pode passar de pv-total; se passar, alguém
// incrementou contadores sem abrir o site.
(function () {
  try {
    var NS = "leandrocaladoferreira-com";
    var BASE = "https://abacus.jasoncameron.dev/hit/" + NS + "/";
    var ROBO = /(?:bot|crawler|spider)[\/;)-]|\bbot\b|crawl|slurp|scrap|headless|phantom|puppeteer|playwright|selenium|webdriver|lighthouse|pagespeed|gtmetrix|pingdom|uptime|preview|facebookexternalhit|embedly|curl\/|wget|python|httpx|axios|node-fetch|go-http|java\/|okhttp|libwww|apache-httpclient|google-inspectiontool|mediapartners|feedfetcher|semrush|ahrefs|bytespider|chatgpt|claude|anthropic|perplexity|ccbot|meta-external/i;

    // Checagens do time: liga e desliga a contagem neste navegador.
    var q = location.search + location.hash;
    try {
      if (/[?&#]count=1\b/.test(q)) localStorage.removeItem("lc-nocount");
      else if (/[?&#]nocount\b/.test(q)) localStorage.setItem("lc-nocount", "1");
      if (localStorage.getItem("lc-nocount") === "1") return;
    } catch (e) { /* sem localStorage: segue */ }

    var ua = navigator.userAgent || "";
    if (navigator.webdriver || ROBO.test(ua) || !ua) return;
    if (!navigator.languages || navigator.languages.length === 0) return; // headless antigo
    if (window.outerWidth === 0 && window.outerHeight === 0) return;    // headless antigo

    var marcado = function (k) { try { return sessionStorage.getItem("lc-" + k) === "1"; } catch (e) { return false; } };
    var marcar = function (k) { try { sessionStorage.setItem("lc-" + k, "1"); } catch (e) {} };
    var hit = function (key) {
      key = key.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
      // GET com keepalive: o endpoint de hit só aceita GET, e keepalive garante o envio em cliques que saem da página.
      fetch(BASE + key, { method: "GET", mode: "no-cors", keepalive: true, credentials: "omit" }).catch(function () {});
    };
    var umaVez = function (key) { if (!marcado(key)) { marcar(key); hit(key); } };

    var dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD em Brasília
    var caminho = location.pathname.replace(/\.html$/, "").replace(/\/index$/, "").replace(/^\/+|\/+$/g, "");
    var pg = "pg-" + (caminho || "home");

    var contado = false;
    var contar = function () {
      if (contado) return;
      contado = true;
      if (!marcado("visita")) { marcar("visita"); hit("total"); hit("dia-" + dia); }
      if (!marcado(pg)) { marcar(pg); hit("pv-total"); hit(pg); }
    };
    // Só conta depois que a página ficou visível por 1,5 s (corta pré-carregamento, abas em segundo plano
    // e robôs que fecham a página logo após renderizar). Um clique ou tecla antes disso conta na hora.
    var timer = null;
    var agendar = function () {
      if (contado || timer) return;
      if (document.prerendering || document.visibilityState !== "visible") return;
      timer = setTimeout(contar, 1500);
    };
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") agendar();
      else if (timer) { clearTimeout(timer); timer = null; }
    });
    document.addEventListener("prerenderingchange", agendar);
    ["pointerdown", "keydown", "scroll", "touchstart"].forEach(function (ev) {
      window.addEventListener(ev, function () { if (document.visibilityState === "visible") contar(); }, { passive: true, once: true });
    });
    agendar();

    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      contar(); // quem clica viu a página
      var m = a.href.match(/amazon\.[a-z.]+\/(?:[^\/]+\/)?dp\/([A-Z0-9]{10})/i);
      if (m) { hit("amazon-total"); hit("amazon-" + m[1]); hit("amazon-dia-" + dia); return; }
      if (/huggingface\.co|hf\.space/.test(a.href)) { hit("hf-clique-total"); }
    }, true);
  } catch (err) { /* nunca quebra a página */ }
})();
