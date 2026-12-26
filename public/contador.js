// Loja da Amazon do país do leitor (link universal de livro, sem conta e sem serviço externo).
// O Kindle só vende pela loja do país da conta: quem está no Brasil, na Alemanha ou no Reino Unido e cai
// no amazon.com precisa procurar o livro de novo na loja local. Aqui o link amazon.com/dp/ASIN vira o
// mesmo ASIN na loja do país, deduzido só do fuso horário do navegador (nada sai do navegador).
// Fora da tabela (EUA e o resto), o link continua no amazon.com.
// Cópia idêntica em public/amazon-loja.js (usada por /go); scripts/validate-amazon-loja.mjs confere.
// Índia: a loja Kindle do amazon.in fecha depois de 26/02/2027 e as compras passam ao amazon.com.
(function () {
  var FUSO_LOJA = {
    "Europe/London": "co.uk", "Europe/Berlin": "de", "Europe/Vienna": "de", "Europe/Paris": "fr",
    "Europe/Madrid": "es", "Atlantic/Canary": "es", "Europe/Rome": "it", "Europe/Amsterdam": "nl",
    "Europe/Brussels": "com.be", "Asia/Tokyo": "co.jp", "Asia/Kolkata": "in", "Asia/Calcutta": "in",
    "America/Toronto": "ca", "America/Vancouver": "ca", "America/Edmonton": "ca", "America/Winnipeg": "ca",
    "America/Halifax": "ca", "America/St_Johns": "ca", "America/Regina": "ca", "America/Moncton": "ca",
    "America/Mexico_City": "com.mx", "America/Monterrey": "com.mx", "America/Tijuana": "com.mx",
    "America/Cancun": "com.mx", "America/Merida": "com.mx", "America/Chihuahua": "com.mx", "America/Hermosillo": "com.mx"
  };
  var loja = null;
  try {
    var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (/^America\/(Sao_Paulo|Fortaleza|Recife|Bahia|Belem|Maceio|Araguaina|Santarem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Rio_Branco|Eirunepe|Noronha)$/.test(tz)) loja = "com.br";
    else if (/^Australia\//.test(tz)) loja = "com.au";
    else loja = FUSO_LOJA[tz] || null;
    if (loja === "in" && new Date() >= new Date("2027-02-27T00:00:00+05:30")) loja = null;
  } catch (e) { loja = null; }
  // Troca só links de livro em amazon.com/dp/ (ou /gp/product/); amazon.com.br e outras lojas ficam como estão.
  var local = function (href) {
    if (!loja || !href) return href;
    var m = String(href).match(/^https?:\/\/(?:www\.)?amazon\.com\/(?:[^\/?#]+\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
    return m ? "https://www.amazon." + loja + "/dp/" + m[1].toUpperCase() : href;
  };
  window.lcAmazonLoja = { loja: loja || "com", local: local };
  if (!loja) return;
  var troca = function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (a) { var novo = local(a.href); if (novo !== a.href) a.href = novo; }
  };
  ["pointerdown", "focusin", "click"].forEach(function (t) { document.addEventListener(t, troca, true); });
})();

// Contador de visitas sem cookies e sem conta (Abacus, API pública de contadores).
// Conta visitas por página, por dia e no total, e cliques em links da Amazon e do Hugging Face.
// Cliques para a Amazon também são contados por página de origem e por canal de chegada
// (utm_source da visita ou o site de onde ela veio), para o time saber o que traz leitores aos livros.
// Não grava nada no navegador e não envia dados pessoais: só incrementa contadores.
(function () {
  try {
    if (navigator.webdriver) return;
    try { if (localStorage.getItem("lc-nocount") === "1") return; } catch (e) {}
    var NS = "leandrocaladoferreira-com";
    var BASE = "https://abacus.jasoncameron.dev/hit/" + NS + "/";
    var limpa = function (key) {
      return String(key).toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
    };
    var hit = function (key) {
      // GET com keepalive: o endpoint de hit só aceita GET, e keepalive garante o envio em cliques que saem da página.
      fetch(BASE + limpa(key), { method: "GET", mode: "no-cors", keepalive: true, credentials: "omit" }).catch(function () {});
    };
    var dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD em Brasília
    var caminho = location.pathname.replace(/\.html$/, "").replace(/\/index$/, "").replace(/^\/+|\/+$/g, "");
    var pagina = caminho || "home";
    // Canal de chegada: utm_source da URL; senão o site externo de onde a visita veio; senão "site" (navegação interna ou direta).
    var canal = "site";
    try {
      var utm = new URLSearchParams(location.search).get("utm_source");
      if (utm) canal = utm;
      else if (document.referrer) {
        var ref = new URL(document.referrer).hostname.replace(/^www\./, "");
        if (ref && ref !== location.hostname.replace(/^www\./, "")) canal = ref;
      } else canal = "direto";
    } catch (e) {}
    // Chaves do Abacus são cortadas em 64 caracteres: encurta a parte da página,
    // nunca o canal (sufixo), para o canal não sumir em página de nome longo.
    var chavePg = function (prefixo, sufixo) {
      sufixo = sufixo || "";
      var espaco = 64 - prefixo.length - sufixo.length;
      return prefixo + pagina.slice(0, Math.max(0, espaco)) + sufixo;
    };
    hit("total");
    hit("dia-" + dia);
    hit(chavePg("pg-"));
    // Visita por canal de chegada (utm_source ou referrer), mesmo padrão dos cliques da Amazon.
    hit("visita-src-" + canal);
    hit("visita-dia-" + dia + "-src-" + canal);
    hit(chavePg("visita-pg-", "-src-" + canal));
    // Cadastro só conta quando o MailerLite aceita: bloco de sucesso visível
    // ("Your kit is ready" na página do kit). Envio sem reCAPTCHA ou recusado
    // não conta. No máximo 1 vez por carregamento de página. Envio aceito ainda
    // não é inscrito confirmado: o confirmado (double opt-in) vem do painel.
    // Sem dado pessoal.
    var cadastroContado = false;
    var sucessoMailerLite = function () {
      var els = document.querySelectorAll(".ml-form-successBody");
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        var cs = getComputedStyle(el); if (cs.display !== "none" && cs.visibility !== "hidden") return true;
      }
      return false;
    };
    var contarCadastro = function () {
      if (cadastroContado || !sucessoMailerLite()) return;
      cadastroContado = true;
      hit("cadastro-envio-total");
      hit("cadastro-envio-dia-" + dia);
      hit("cadastro-envio-src-" + canal);
      hit(chavePg("cadastro-envio-pg-"));
      hit(chavePg("cadastro-envio-pg-", "-src-" + canal));
      try { document.dispatchEvent(new CustomEvent("lc-newsletter-success")); } catch (e) {}
    };
    try {
      new MutationObserver(contarCadastro).observe(document.documentElement,
        { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
    } catch (e) {}
    setInterval(contarCadastro, 1000);
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      var m = a.href.match(/amazon\.[a-z.]+\/(?:[^\/]+\/)?dp\/([A-Z0-9]{10})/i);
      var autor = /amazon\.[a-z.]+\/(?:-\/[a-z]+\/)?(?:author|stores)\//i.test(a.href);
      if (m || autor) {
        hit("amazon-total");
        hit("amazon-dia-" + dia);
        hit(m ? "amazon-" + m[1] : "amazon-autor");
        hit(m ? "amazon-dia-" + dia + "-" + m[1] : "amazon-dia-" + dia + "-autor");
        hit(chavePg("amazon-pg-"));
        hit("amazon-src-" + canal);
        hit("amazon-loja-" + ((window.lcAmazonLoja && window.lcAmazonLoja.loja) || "com"));
        return;
      }
      if (/huggingface\.co|hf\.space/.test(a.href)) { hit("hf-clique-total"); }
    }, true);
  } catch (err) { /* nunca quebra a página */ }
})();

// Rastreadores profissionais: Google Analytics 4 (G-0FWK7WG2SB) e Umami Cloud (sem cookies).
// 1. Garante que os dois estão carregados em TODAS as páginas (as estáticas de public/ não tinham o GA4).
// 2. Manda eventos para os dois: amazon-click (livro, página, canal), huggingface-click e newsletter-signup.
// 3. Checagens do time: abrir qualquer página com ?nocount desliga Abacus, GA4 e Umami neste navegador;
//    ?count=1 religa. Assim as visitas do próprio time não inflam os números.
(function () {
  try {
    var GA = "G-0FWK7WG2SB";
    var UMAMI = "de44af2a-4e8f-485e-a3f8-59cd9f1dfa7d";
    var q = location.search + location.hash;
    try {
      if (/[?&#]count=1\b/.test(q)) { localStorage.removeItem("lc-nocount"); localStorage.removeItem("umami.disabled"); }
      else if (/[?&#]nocount\b/.test(q)) { localStorage.setItem("lc-nocount", "1"); localStorage.setItem("umami.disabled", "1"); }
      if (localStorage.getItem("lc-nocount") === "1") { window["ga-disable-" + GA] = true; return; }
    } catch (e) {}

    if (!document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", GA);
      var g = document.createElement("script");
      g.async = true;
      g.src = "https://www.googletagmanager.com/gtag/js?id=" + GA;
      document.head.appendChild(g);
    }
    if (!document.querySelector('script[src*="cloud.umami.is/script.js"]')) {
      var u = document.createElement("script");
      u.defer = true;
      u.src = "https://cloud.umami.is/script.js";
      u.setAttribute("data-website-id", UMAMI);
      document.head.appendChild(u);
    }

    var pagina = location.pathname.replace(/\.html$/, "").replace(/\/index$/, "") || "/";
    var canal = "direto";
    try {
      var utm = new URLSearchParams(location.search).get("utm_source");
      if (utm) canal = utm;
      else if (document.referrer) {
        var ref = new URL(document.referrer).hostname.replace(/^www\./, "");
        canal = ref === location.hostname.replace(/^www\./, "") ? "site" : ref;
      }
    } catch (e) {}

    var evento = function (nome, dados) {
      dados = dados || {};
      dados.page = pagina;
      dados.channel = canal;
      try { if (window.gtag) window.gtag("event", nome.replace(/-/g, "_"), Object.assign({ transport_type: "beacon" }, dados)); } catch (e) {}
      try { if (window.umami && window.umami.track) window.umami.track(nome, dados); } catch (e) {}
    };

    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      var m = a.href.match(/amazon\.[a-z.]+\/(?:[^\/]+\/)?dp\/([A-Z0-9]{10})/i);
      if (m || /amazon\.[a-z.]+\/(?:-\/[a-z]+\/)?(?:author|stores)\//i.test(a.href)) {
        evento("amazon-click", { book: m ? m[1].toUpperCase() : "author-page" });
      } else if (/huggingface\.co|hf\.space/.test(a.href)) {
        evento("huggingface-click", { target: a.href.replace(/^https?:\/\//, "").slice(0, 100) });
      }
    }, true);
    // Mesmo critério do contador: só quando o MailerLite aceita (bloco de sucesso
    // visível), sinalizado pelo evento lc-newsletter-success. Envio recusado ou
    // sem reCAPTCHA não gera newsletter-signup.
    document.addEventListener("lc-newsletter-success", function () {
      evento("newsletter-signup", {});
    });
  } catch (err) { /* nunca quebra a página */ }
})();
