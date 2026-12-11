// Contador de visitas sem cookies e sem conta (Abacus, API pública de contadores).
// Conta visitas por página, por dia e no total, e cliques em links da Amazon e do Hugging Face.
// Cliques para a Amazon também são contados por página de origem e por canal de chegada
// (utm_source da visita ou o site de onde ela veio), para o time saber o que traz leitores aos livros.
// Não grava nada no navegador e não envia dados pessoais: só incrementa contadores.
(function () {
  try {
    if (navigator.webdriver) return;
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
    hit("total");
    hit("dia-" + dia);
    hit("pg-" + pagina);
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      var m = a.href.match(/amazon\.[a-z.]+\/(?:[^\/]+\/)?dp\/([A-Z0-9]{10})/i);
      var autor = /amazon\.[a-z.]+\/(?:-\/[a-z]+\/)?(?:author|stores)\//i.test(a.href);
      if (m || autor) {
        hit("amazon-total");
        hit("amazon-dia-" + dia);
        hit(m ? "amazon-" + m[1] : "amazon-autor");
        hit("amazon-pg-" + pagina);
        hit("amazon-src-" + canal);
        return;
      }
      if (/huggingface\.co|hf\.space/.test(a.href)) { hit("hf-clique-total"); }
    }, true);
  } catch (err) { /* nunca quebra a página */ }
})();
