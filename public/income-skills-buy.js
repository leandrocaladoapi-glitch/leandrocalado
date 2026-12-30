// Buy button of /income-skills and of its episodes: the reader signs one USDC payment in their own wallet; nothing is
// sent before that. The button says what it sells: data-api, data-usd, data-page, data-count (defaults: the US$9 pack).
(function () {
  var b = document.getElementById('buy'), m = document.getElementById('buy-msg');
  if (!b) return;
  var D = b.dataset, API = D.api || '/api/income-skills?pack=income-skills', USD = Number(D.usd || 9), PAGE = D.page || '/income-skills#pack', COUNT = D.count || 'income-buy-';
  function say(t) { m.textContent = t; }
  // Counts each step of the purchase, once per page load: click, nowallet, connected, paid, card. Same public counter as
  // /contador.js, same opt-outs (?nocount, automated browsers). No personal data, no wallet address, no cookies.
  var seen = {}, day = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  function count(step) {
    try {
      if (seen[step] || navigator.webdriver || localStorage.getItem('lc-nocount') === '1') return;
      seen[step] = 1;
      ['', '-dia-' + day].forEach(function (x) {
        fetch('https://abacus.jasoncameron.dev/hit/leandrocaladoferreira-com/' + COUNT + step + x, { mode: 'no-cors', keepalive: true, credentials: 'omit' }).catch(function () {});
      });
    } catch (e) { /* counting never blocks a purchase */ }
  }
  // Card and PayPal buyers leave for Payhip; the click is all this page can see.
  var card = document.getElementById('buy-card');
  if (card) card.addEventListener('click', function () { count('card'); });
  function save(j) {
    var s = atob(j.zip_base64), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    var u = URL.createObjectURL(new Blob([a], { type: 'application/zip' })), l = document.createElement('a');
    l.href = u; l.download = j.filename; document.body.appendChild(l); l.click(); l.remove();
  }
  async function base(w) {
    try { await w.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] }); }
    catch (e) {
      if (e.code !== 4902) throw e;
      await w.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x2105', chainName: 'Base', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://mainnet.base.org'], blockExplorerUrls: ['https://basescan.org'] }] });
    }
  }
  b.addEventListener('click', async function () {
    var w = window.ethereum;
    count('click');
    if (!w) {
      count('nowallet');
      m.innerHTML = 'No wallet found in this browser. <a href="https://go.cb-w.com/dapp?cb_url=' + encodeURIComponent('https://leandrocaladoferreira.com' + PAGE) + '">Open this page in Coinbase Wallet</a>.';
      return;
    }
    b.disabled = true;
    try {
      say('Connecting to your wallet...');
      var from = (await w.request({ method: 'eth_requestAccounts' }))[0];
      count('connected');
      await base(w);
      var c = await (await fetch(API)).json(), a = c.accepts[0];
      if (a.amount !== String(USD * 1e6)) throw new Error('The price changed. Reload the page.');
      var now = Math.floor(Date.now() / 1000), r = crypto.getRandomValues(new Uint8Array(32));
      var az = { from: from, to: a.payTo, value: a.amount, validAfter: String(now - 60), validBefore: String(now + 280), nonce: '0x' + Array.from(r, function (x) { return x.toString(16).padStart(2, '0'); }).join('') };
      say('Approve US$' + USD + ' in USDC in your wallet.');
      var f = function (n, t) { return { name: n, type: t }; };
      var sig = await w.request({ method: 'eth_signTypedData_v4', params: [from, JSON.stringify({
        types: { EIP712Domain: [f('name', 'string'), f('version', 'string'), f('chainId', 'uint256'), f('verifyingContract', 'address')],
          TransferWithAuthorization: [f('from', 'address'), f('to', 'address'), f('value', 'uint256'), f('validAfter', 'uint256'), f('validBefore', 'uint256'), f('nonce', 'bytes32')] },
        primaryType: 'TransferWithAuthorization', domain: { name: a.extra.name, version: a.extra.version, chainId: 8453, verifyingContract: a.asset }, message: az })] });
      say('Confirming the payment...');
      var res = await fetch(API, { headers: { 'PAYMENT-SIGNATURE': btoa(JSON.stringify({ x402Version: 2, resource: c.resource, accepted: a, payload: { signature: sig, authorization: az } })) } });
      var j = await res.json();
      if (!j.paid) throw new Error(/insufficient/i.test(j.error || '') ? 'There is not enough USDC on Base in this wallet. Nothing was charged.' : 'Payment not completed: ' + (j.error || res.status));
      count('paid');
      save(j);
      say('Paid. Your download started. Save this receipt code. ' + (D.receipt || 'It downloads this version and every update: ') + j.receipt);
    } catch (e) { say(e && e.code === 4001 ? 'Canceled. Nothing was charged.' : (e && e.message) || 'Something went wrong. Check your wallet before trying again.'); }
    b.disabled = false;
  });
  var g = document.getElementById('again');
  if (g) g.addEventListener('submit', async function (e) {
    e.preventDefault(); say('Checking the receipt...');
    try { var j = await (await fetch(API.split('?')[0] + '?receipt=' + encodeURIComponent(g.elements.receipt.value.trim()))).json(); if (!j.zip_base64) throw new Error(j.error); save(j); say('Your download started.'); }
    catch (x) { say(x.message); }
  });
})();
