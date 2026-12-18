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
