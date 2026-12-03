// Contador de visitas sem cookies e sem conta (Abacus, API pública de contadores).
// Conta visitas por página, por dia e no total, e cliques em links da Amazon e do Hugging Face.
// Não grava nada no navegador e não envia dados pessoais: só incrementa contadores.
(function () {
  try {
    if (navigator.webdriver) return;
    var NS = "leandrocaladoferreira-com";
    var BASE = "https://abacus.jasoncameron.dev/hit/" + NS + "/";
    var hit = function (key) {
      key = key.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
      // GET com keepalive: o endpoint de hit só aceita GET, e keepalive garante o envio em cliques que saem da página.
      fetch(BASE + key, { method: "GET", mode: "no-cors", keepalive: true, credentials: "omit" }).catch(function () {});
    };
    var dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD em Brasília
    var caminho = location.pathname.replace(/\.html$/, "").replace(/\/index$/, "").replace(/^\/+|\/+$/g, "");
    hit("total");
    hit("dia-" + dia);
    hit("pg-" + (caminho || "home"));
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      var m = a.href.match(/amazon\.[a-z.]+\/(?:[^\/]+\/)?dp\/([A-Z0-9]{10})/i);
      if (m) { hit("amazon-total"); hit("amazon-" + m[1]); hit("amazon-dia-" + dia); return; }
      if (/huggingface\.co|hf\.space/.test(a.href)) { hit("hf-clique-total"); }
    }, true);
  } catch (err) { /* nunca quebra a página */ }
})();
