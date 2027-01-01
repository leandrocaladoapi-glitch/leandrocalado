// Calculator of the no-sales guide. Runs in the browser; nothing is sent anywhere.
(function () {
  var f = document.getElementById('calc'), out = document.getElementById('c-out');
  if (!f) return;
  function num(id) { var v = parseFloat(document.getElementById(id).value); return isFinite(v) && v >= 0 ? v : NaN; }
  function pct(x) { return (x < 0.0005 ? '<0.1' : String(Number((x * 100).toFixed(x < 0.1 ? 1 : 0)))) + '%'; }
  function run() {
    var v = num('c-v'), c = num('c-c'), s = num('c-s'), r = num('c-r') / 100;
    if ([v, c, s, r].some(isNaN) || r <= 0 || r > 0.5) { out.textContent = 'Fill in all four numbers. The share goes from 0.1 to 50.'; return; }
    if (s > v || c > v) { out.textContent = 'You have more sales or clicks than visits. Check the numbers.'; return; }
    if (s > 0) { out.textContent = s + (s === 1 ? ' sale' : ' sales') + ' in ' + v + ' visits is ' + pct(s / v) + '. Leave the page alone and bring more people like the buyer.'; return; }
    var need = Math.ceil(Math.log(0.05) / Math.log(1 - r)), zero = Math.pow(1 - r, v);
    var t = 'If ' + pct(r) + ' of visitors buy, you get no sale in ' + v + ' visits ' + pct(zero) + ' of the time. ';
    if (c > 0) t += 'But ' + c + (c === 1 ? ' person' : ' people') + ' pressed buy and nobody paid, so start with the payment step: go through it on a phone.';
    else if (v < need) t += 'You need about ' + need + ' visits before you can blame the page. Bring ' + (need - v) + ' more of the right people first.';
    else t += 'That is enough visits. Your page probably sells to fewer than ' + pct(r) + ', so change the offer.';
    out.textContent = t;
  }
  f.addEventListener('input', run);
  f.addEventListener('submit', function (e) { e.preventDefault(); run(); });
  run();
})();
