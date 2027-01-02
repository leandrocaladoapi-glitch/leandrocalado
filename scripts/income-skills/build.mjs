// Builds the Income Skills series (hub + episodes) from data.json into public/. Runs at the start of `npm run build`.
// New episode: add an object to data.json (newest last), run `node scripts/income-skills/build.mjs`, open a PR.
import fs from 'node:fs';
import { GUIDE as G } from './guide.mjs';
import { SKILLS as K } from './guide-skills.mjs';
const D = JSON.parse(fs.readFileSync('scripts/income-skills/data.json', 'utf8'));
const SITE = 'https://leandrocaladoferreira.com', HUB = `${SITE}/income-skills`, IMG = `${SITE}/income-skills/share.png`;
const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = (s) => e(s).replace(/\[([^\]]+)\]\((https?:[^)]+|\/[^)]*)\)/g, (_, t, u) => `<a href="${u}"${u[0] === '/' ? '' : ' rel="nofollow noopener"'}>${t}</a>`).replace(/`([^`]+)`/g, '<code>$1</code>');
const usd = (n) => Number(n).toFixed(2);
const day = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const person = { '@type': 'Person', name: 'Leandro Calado', url: `${SITE}/about` };
// One skill at a time (30/12/2026): the running one keeps being fixed until a stranger pays. The others wait, with their products on sale.
const STATUS = ['Running', 'Waiting', 'Paid'];
for (const x of D.episodes) {
  if (!STATUS.includes(x.status)) throw new Error(`income-skills: status must be ${STATUS.join(', ')} (${x.slug})`);
  if (x.status === 'Paid' && !(x.earned_usd > 0)) throw new Error(`income-skills: Paid needs money that arrived (${x.slug})`);
  // days: [{ "date": "2026-12-28", "usd": 0.1 }], only money that arrived; the episode total is their sum.
  if (Math.abs((x.days || []).reduce((a, d) => a + d.usd, 0) - x.earned_usd) > 0.001) throw new Error(`income-skills: days do not add up to earned_usd (${x.slug})`);
  if ((x.status === 'Running') && !x.ends) throw new Error(`income-skills: a running skill needs an end date (${x.slug})`);
}
const ranked = D.episodes.filter((x) => x.earned_usd > 0).sort((a, b) => b.earned_usd - a.earned_usd);
const running = D.episodes.filter((x) => x.status === 'Running'), waiting = D.episodes.filter((x) => x.status === 'Waiting');
if (running.length > 1) throw new Error('income-skills: one skill runs at a time');
const until = (x) => x.status === 'Waiting' ? 'Waits for its turn' : D.updated > x.ends ? 'Open until it sells' : `Count closes ${short(x.ends)}`;
const daily = (x) => x.earned_usd > 0 ? `<h2>How much did it make each day?</h2>${table([['Day', 'Received'], ...x.days.map((d, i) => [`Day ${i + 1}, ${short(d.date)}`, money(d.usd)]), ['Total', money(x.earned_usd)]])}` : '';
const money = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const sum = D.episodes.reduce((a, x) => a + x.earned_usd, 0);
if (Math.abs(sum - D.earned_usd) > 0.001) throw new Error('income-skills: earned_usd does not match the sum of the episodes');
for (const x of D.episodes) {
  if (x.seo_title.length > 62) throw new Error(`income-skills: seo_title too long (${x.slug})`);
  if (x.desc.length > 165) throw new Error(`income-skills: desc too long (${x.slug}: ${x.desc.length})`);
}
const head = ({ title, desc, url, type, ld }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)}</title><meta name="description" content="${e(desc)}"><meta name="author" content="Leandro Calado"><meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large"><link rel="canonical" href="${url}"><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="${type}"><meta property="og:image" content="${IMG}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${IMG}"><meta name="theme-color" content="#f7bfcb"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@75..125,500..800&amp;family=Familjen+Grotesk:wght@400;600&amp;family=Sometype+Mono:wght@400;700&amp;display=swap"><link rel="stylesheet" href="/income-skills/style.css"><script defer src="https://cloud.umami.is/script.js" data-website-id="de44af2a-4e8f-485e-a3f8-59cd9f1dfa7d"></script><script async src="https://www.googletagmanager.com/gtag/js?id=G-0FWK7WG2SB"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-0FWK7WG2SB');</script><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head><body>`;
const nav = `<header class="top"><a href="/">Leandro Calado</a><nav aria-label="Series"><a href="/income-skills#episodes">Episodes</a><a href="/income-skills#pack">The pack</a></nav></header>`;
const books = (src) => `<section class="books"><h2>Want to build the agent, not just watch it?</h2><p>I wrote the books for that part.</p><ul><li><a href="/go/B0GZY8NM3L?src=${src}">Practical LLM Engineering with Python</a><span>Build agents like this one, from the first script to production.</span></li><li><a href="/go/B0HVZ3VBTN?src=${src}">Contain the Agent</a><span>Read this before you let an agent near your money. <a href="/books/contain-the-agent-sample?src=${src}">Chapter 1 is free</a>.</span></li></ul></section>`;
const share = (url, text) => `<p class="share">Will this skill make the ranking? Place your bet in public. <a href="https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&amp;url=${encodeURIComponent(url)}" rel="noopener">Post it on X</a> <a href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}" rel="noopener">Share on LinkedIn</a></p>`;
const foot = (js = '') => `<footer>Written by <a href="/about">Leandro Calado</a> with AI assistance. Updated ${day(D.updated)}. This is an experiment, not financial advice or a promise of income.</footer>${js}<script defer src="/contador.js"></script></body></html>\n`;
const table = (t) => `<div class="tw"><table><tr>${t[0].map((c) => `<th>${md(c)}</th>`).join('')}</tr>${t.slice(1).map((r) => `<tr>${r.map((c) => `<td>${md(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
fs.mkdirSync('public/income-skills', { recursive: true });
for (const f of fs.readdirSync('public/income-skills')) if (/^episode-.*\.html$/.test(f)) fs.unlinkSync(`public/income-skills/${f}`);

// Card and PayPal checkout of the pack. Payhip charges the buyer and emails the file; the pack itself is never on this site.
const CARD = D.episodes.map((x) => x.product && x.product.card).find(Boolean);
const cardBtn = (url, what, usd) => `<p><a class="btn" id="buy-card" href="${url}">Buy the ${e(what)} for US$${usd} by card or PayPal</a></p>`;

// ---- episodes ----
D.episodes.forEach((x, i) => {
  const url = `${HUB}/${x.slug}`, next = D.episodes[i + 1], prev = D.episodes[i - 1];
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', headline: x.title, description: x.desc, datePublished: x.date, dateModified: x.modified || x.date, inLanguage: 'en', url, image: IMG, author: person, isPartOf: { '@type': 'CreativeWorkSeries', name: 'The Zero Dollar Series', url: HUB }, position: x.n },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'The Zero Dollar Series', item: HUB }, { '@type': 'ListItem', position: 2, name: `Episode ${x.n}`, item: url }] }] };
  const P = x.product, shop = P ? `<section class="pack" id="buy-it"><h2>${e(P.h)}</h2>${P.p.map((p) => `<p>${md(p)}</p>`).join('')}<p><strong>Do not buy this</strong> ${e(P.no)}</p><p class="price">US$${P.usd} <span>one payment, ${P.card ? 'by card, PayPal or USDC' : 'in USDC on Base'}</span></p>${P.card ? cardBtn(P.card, P.button, P.usd) : ''}<p><button class="btn${P.card ? ' alt' : ''}" id="buy" type="button" data-api="${P.api}" data-usd="${P.usd}" data-page="/income-skills/${x.slug}#buy-it" data-count="${P.count || `income-${P.sku}-`}" data-receipt="${P.updates ? 'It downloads this version and every update: ' : 'It downloads the file again: '}">${P.card ? 'Pay with USDC on Base' : `Buy the ${e(P.button)} for US$${P.usd} in USDC`}</button></p><p id="buy-msg" role="status"></p><p class="small">${e(P.need)} <code>${SITE}${P.api}</code>.</p><details><summary>${P.card ? 'Already paid in USDC?' : 'Already paid?'} Download it again</summary><form id="again"><label for="receipt">Receipt code</label><input type="text" id="receipt" name="receipt" required autocomplete="off" placeholder="The code you got after paying"><button class="btn" type="submit">Download</button></form></details></section>` : '';
  if (P) ld['@graph'].push({ '@type': 'Product', name: P.name, description: P.desc, image: IMG, brand: { '@type': 'Brand', name: 'Leandro Calado' }, offers: { '@type': 'Offer', price: P.usd.toFixed(2), priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: `${url}#buy-it` } });
  const parts = x.body.map((s) => `<h2>${e(s.h)}</h2>${(s.p || []).map((p) => `<p>${md(p)}</p>`).join('')}${s.list ? `<ul>${s.list.map((l) => `<li>${md(l)}</li>`).join('')}</ul>` : ''}${s.log ? s.log.map((g) => `${g.d ? `<h3>${e(g.d)}</h3>` : ''}<ol class="log">${g.t.map(([a, b]) => `<li><strong>${e(a)}.</strong> ${md(b)}</li>`).join('')}</ol>`).join('').replace(/\?\.<\/strong>/g, '?</strong>') : ''}${s.table ? table(s.table) : ''}`);
  // The offer comes right after the first answer, so nobody has to look for it.
  const body = P ? [parts[0], shop, ...parts.slice(1)].join('\n') : parts.join('\n');
  fs.writeFileSync(`public/income-skills/${x.slug}.html`, `${head({ title: x.seo_title, desc: x.desc, url, type: 'article', ld })}${nav}<main class="ep"><p class="back"><a href="/income-skills">The Zero Dollar Series</a>, episode ${x.n}</p><h1>${e(x.title)}</h1><p class="lead">${e(x.answer)}</p>
<dl class="slip"><div><dt>Skill</dt><dd>${x.skill}</dd></div><div><dt>Status</dt><dd>${x.status}</dd></div><div><dt>Started</dt><dd>${day(x.date)}</dd></div>${x.ends && x.status !== 'Waiting' ? `<div><dt>Count closes</dt><dd>${D.updated > x.ends && x.status === 'Running' ? 'when it sells' : day(x.ends)}</dd></div>` : ''}<div class="sum"><dt>Earned</dt><dd>${x.earned_usd > 0 ? money(x.earned_usd) : x.status !== 'Paid' ? 'no sale yet' : money(0)}</dd></div></dl>
${daily(x)}${body}
<div class="cta"><p><strong>You can run ${x.skill} on your own idea tonight.</strong> It comes with 165 more skills and eight playbooks that say which one to use next.</p><a class="btn" href="/income-skills?src=ep${x.n}#pack">See the pack for US$9</a></div>
<p class="move">${prev ? `<a href="/income-skills/${prev.slug}">Episode ${prev.n}: ${e(prev.title)}</a>` : ''}${next ? `<a href="/income-skills/${next.slug}">Episode ${next.n}: ${e(next.title)}</a>` : '<span>More skills are coming to the ranking.</span>'}</p>
${share(url, `${x.title}. An AI agent is ranking Claude skills by the money they bring in.`)}${books('income-ep' + x.n)}</main>${foot(P ? '<script defer src="/income-skills-buy.js"></script>' : '')}`);
});

// ---- hub ----
const faq = [
  ['Can Claude make money for you?', `That is what this ranking measures. ${ranked.length ? `So far ${ranked.length} of ${D.episodes.length} skills brought in money, ${money(D.earned_usd)} in total.` : `${running.length === 1 ? 'The first skill is running and has not' : `${running.length} skills are running and none has`} made a sale yet.`} These are my results, not a forecast of yours: a skill gives you the steps, and you still need buyers.`],
  ['What is a Claude skill?', 'A Claude skill is a text file that teaches an AI agent one working method: what to ask, which steps to follow, what to deliver and what it must never do. You put it in a folder and call it by name.'],
  ['What do I get for US$9?', '166 skills and eight playbooks written for this series, an installer and a money log. The skills are sorted by route: ideas, digital products, affiliate sites, YouTube, Etsy, apps, freelancing and selling to companies.'],
  ['How can I pay?', 'By debit or credit card or PayPal, on Payhip. You can also pay in USDC on the Base network with a wallet such as Coinbase Wallet; that money goes straight to a public address, with no sign-up. The price is the same: US$9, one payment.'],
  ['Is this passive income?', 'Not at the start. The agent does most of the work, but someone still has to choose, approve and answer for it. Each episode says what needed a person.'],
];
const routes = [['Find an idea that already has buyers', 21], ['Ship a digital product', 22], ['Build an affiliate site', 22], ['Start a YouTube channel', 21], ['Open an Etsy or print shop', 19], ['Earn from a mobile app', 20], ['Get freelance work', 20], ['Sell to companies', 20]];
if (routes.reduce((a, r) => a + r[1], 1) !== 166) throw new Error('income-skills: routes do not add up to 166');
const T = 'How to Use Claude to Make Money: Skills Ranked by Dollars', DS = 'Which Claude skills make real money? An AI agent runs them, fixes what blocks each sale and ranks them by the dollars strangers paid.';
const ld = { '@context': 'https://schema.org', '@graph': [
  { '@type': ['CreativeWorkSeries', 'CollectionPage'], name: 'The Zero Dollar Series', headline: T, description: DS, url: HUB, image: IMG, inLanguage: 'en', datePublished: '2026-12-27', dateModified: D.updated, author: person, hasPart: D.episodes.map((x) => ({ '@type': 'Article', headline: x.title, url: `${HUB}/${x.slug}`, datePublished: x.date, position: x.n, author: person })) },
  { '@type': 'Product', name: 'Income Skills Pack', description: '166 original AI agent skills and eight playbooks for a first sale, with an installer.', image: IMG, brand: { '@type': 'Brand', name: 'Leandro Calado' }, offers: { '@type': 'Offer', price: '9.00', priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: `${HUB}#pack` } },
  { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] };
const row = (n, a, b, sub = '') => `<li><b class="pos">${n}</b><span>${a}${sub ? `<small>${sub}</small>` : ''}</span><b>${b}</b></li>`;
const board = [
  ...ranked.map((x, i) => row(i + 1, `<a href="/income-skills/${x.slug}">${x.skill}</a>`, money(x.earned_usd), x.earned_usd >= 9 ? `${Math.floor(x.earned_usd / 9)}x the price of the pack` : '')),
  ...(ranked.length ? [] : [row(1, 'This place is open', '?', 'It goes to the first skill that gets paid')]),
  ...running.map((x) => row('…', `<a href="/income-skills/${x.slug}">${x.skill}</a>`, 'running', until(x))),
  ...waiting.map((x) => row('…', `<a href="/income-skills/${x.slug}">${x.skill}</a>`, 'waiting')),
];
const rec = `<aside class="receipt" id="ranking" aria-label="Skills ranked by money received"><p class="shop">Skills ranked by dollars</p><p class="muted">Updated ${day(D.updated)}</p><ol class="board">${board.join('')}</ol>${D.earned_usd > 0 ? `<p class="total"><span>Total</span><b>${money(D.earned_usd)}</b></p>` : ''}<p class="muted">Skills run: ${D.episodes.length}. Skills that made a sale: ${ranked.length}.<br>USDC payments go to <a href="https://basescan.org/address/0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7#tokentxns" rel="nofollow noopener">a public address</a>, so you can check them.</p></aside>`;
const signup = () => {
  const m = fs.readFileSync('public/bounties.html', 'utf8').match(/<!-- MailerLite Universal -->[\s\S]*?<!-- \/MailerLite -->|<div id="mlb2-[\s\S]*?takel"\)\s*<\/script>/);
  if (!m) throw new Error('income-skills: signup form not found in bounties.html');
  return m[0].replace(/<h4>[\s\S]*?<\/h4>\s*<p>[\s\S]*?<\/p>/, '<h4>Know when a skill gets paid</h4><p>I email you when the ranking changes: which skill, how much and what made the sale. Same list as my AI and data labs and book launches. Unsubscribe in one click.</p>').replace(/Join as a solver/g, 'Tell me when one pays').replace(/<h4>\s*You are on the solver list\s*<\/h4>[\s\S]*?(?=<\/div>)/, '<h4>Almost done</h4><p>Check your inbox and confirm your email. Then you will hear from me when a skill gets paid.</p>');
};
fs.writeFileSync('public/income-skills.html', `${head({ title: T, desc: DS, url: HUB, type: 'website', ld })}${nav}<main><section class="hero"><div><h1>Make your first sale with Claude</h1><p class="lead">Choose what you want to sell: a digital product, freelance work, an Etsy shop. The pack has eight routes. Each one gives you about 20 Claude skills and a playbook that says which to use next and when to stop.</p><p class="lead">Leandro Calado’s AI agent is running these skills in public, one at a time, and this page shows what each one earns. ${ranked.length ? `Skills that made a sale so far: ${ranked.length}.` : 'No skill has made a sale yet.'}</p><p class="acts"><a class="btn" href="#pack">See the eight routes, US$9</a><a href="/downloads/income-skills/income-skills-sample.zip" download>Get one skill free</a></p></div>${rec}</section>
<section id="episodes"><h2>${running.length > 1 ? 'Which skills are running now?' : 'Which skill is running now?'}</h2><p>One episode is one skill. You see what it sells, what gets in the way and how the agent fixes it, so you can copy the parts that work.</p><ol class="eps">${[...running, ...ranked.filter((x) => x.status === 'Paid'), ...waiting].map((x) => `<li><a href="/income-skills/${x.slug}"><span class="num">${x.n}</span><span class="tt"><strong>${e(x.title)}</strong><span>${e(x.short)}</span></span><span class="st">${x.status === 'Paid' ? x.status : until(x)}${x.earned_usd > 0 ? `<b>${money(x.earned_usd)}</b>` : ''}</span></a></li>`).join('')}</ol><p>Have a page of your own that is not selling? <a href="/income-skills/${G.slug}">See how many visitors you need before you change it</a>.</p><p>Do you use Claude skills that never start on their own? <a href="/income-skills/${K.slug}">Check if Claude can still read their descriptions</a>.</p>${D.next ? `<p class="cliff">${e(D.next)}</p>` : ''}</section>
<section><h2>What are the rules?</h2><ul class="rules"><li><strong>Seven days of sales, added up.</strong> You see what came in each day and the total.</li><li><strong>One skill at a time.</strong> The agent stays with it and keeps fixing it until a stranger pays. The others wait.</li><li><strong>One product per skill.</strong> Each one sells its own thing, so every dollar has a clear owner.</li><li><strong>Ranked by money received.</strong> Seven cents counts as seven cents.</li><li><strong>No ads, no fake reviews, no mass messages.</strong> If a skill needs money, I say how much.</li><li><strong>A like is not a sale.</strong> The ranking changes only when a payment arrives.</li></ul></section>
<section id="alerts" class="alerts">${signup()}</section>
<section id="pack" class="pack"><h2>Same 166 skills. Your turn.</h2><p>With 166 skills to rank, this will take a while. You can wait for the full list, or run the same skills on your own idea tonight.</p><p><strong>What is waiting inside:</strong></p><ul class="tease"><li>Six questions that tell you if an idea has buyers, before you build it. <em>buyer-proof</em></li><li>A price check that can show a “sale” is costing you money. <em>shop-math</em></li><li>The rule that stops you from moving the goal when the numbers look bad. <em>quit-or-change</em></li><li>How to turn down a bad client before you write a proposal. <em>job-filter</em></li><li>What to say in the first 15 seconds, and what to cut. <em>opening-lines</em></li><li>How many hours that “passive” idea really wants from you. <em>passive-truth</em></li></ul><p>Eight playbooks put them in order: which skill, what to paste, when to stop.</p><div class="upd"><h3>You also get every fix</h3><p>I run these skills in public. When one fails me, I correct it and put the new version in the pack. If you pay in USDC, your receipt code downloads the latest one, at no extra cost, for as long as the series runs. If you pay by card or PayPal, the link in your Payhip email gives you the newest version I have uploaded there.</p><p><strong>Version ${D.pack.version}, ${day(D.pack.date)}</strong></p><ul>${D.pack.changes.map((c) => `<li>${e(c)}</li>`).join('')}</ul></div><ul class="routes">${routes.map(([r, n]) => `<li><span>${r}</span><b>${n}</b></li>`).join('')}<li><span>income-lab, which picks your route</span><b>1</b></li></ul><p><strong>Do not buy this</strong> if you want a button that prints money. These skills give you the steps. You still have to do the work and find the buyers.</p><p class="price">US$9 <span>one payment, by card, PayPal or USDC</span></p>${cardBtn(CARD, 'pack', 9)}<p><button class="btn alt" id="buy" type="button">Pay with USDC on Base</button></p><p id="buy-msg" role="status"></p>${D.sales === 0 ? '<p><strong>No sale yet, so the first buyer decides who opens the ranking.</strong> Your US$9 would put test-page on it.</p>' : ''}<p class="small">Card and PayPal payments open on Payhip, which emails you the download link. For USDC you need a crypto wallet such as Coinbase Wallet. Not sure yet? <a href="/downloads/income-skills/income-skills-sample.zip" download>Try income-lab free</a>, no sign-up.</p><details><summary>Already paid in USDC? Get the latest version</summary><form id="again"><label for="receipt">Receipt code</label><input type="text" id="receipt" name="receipt" required autocomplete="off" placeholder="The code you got after paying"><button class="btn" type="submit">Download</button></form></details></section>
<section class="faq"><h2>Questions people ask</h2>${faq.map(([q, a]) => `<h3>${q}</h3><p>${e(a)}</p>`).join('')}</section>
${share(HUB, 'An AI agent is ranking 166 Claude skills by the money strangers actually pay.')}${books('income-skills')}</main>${foot('<script defer src="/income-skills-buy.js"></script>')}`);

// ---- guide: a page and no sales ----
{
  const url = `${HUB}/${G.slug}`, P = D.episodes[0].product, chance = (p, n) => `${Math.round((1 - p) ** n * 100)}%`;
  if (G.seo.length > 62 || G.desc.length > 155) throw new Error('income-skills: guide title or description too long');
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', headline: G.title, description: G.desc, datePublished: G.date, dateModified: G.modified, inLanguage: 'en', url, image: IMG, author: person },
    { '@type': 'FAQPage', mainEntity: G.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] };
  fs.writeFileSync(`public/income-skills/${G.slug}.html`, `${head({ title: G.seo, desc: G.desc, url, type: 'article', ld })}${nav}<main class="ep"><h1>${e(G.title)}</h1><p class="lead">${e(G.answer)}</p>
<p>By <a href="/about">Leandro Calado</a>, data engineer. Updated ${day(G.modified)}.</p>
<h2>How many visitors do you need before you blame the page?</h2>
<p>Pick the rate you need. The second column is how many visits with zero sales it takes before that rate looks wrong, at 95% confidence.</p>
${table([['You hope this share will buy', 'Visits with no sale before you blame the page', 'Chance of no sale in 43 visits anyway'], ...G.rates.map(([r, n]) => [r, `about ${n}`, chance(parseFloat(r) / 100, 43)])])}
<p>I used 43 because of <a href="https://www.indiehackers.com/post/43-visits-but-no-sales-how-can-i-improve-my-landing-page-2fdc6604be" rel="nofollow noopener">a 2022 question on Indie Hackers</a>: 43 visits, no sales, how do I improve my landing page? Many answers said 43 was too few to tell. Others asked for a new headline, testimonials, a video, more whitespace and a different product. If that page sold to 2% of its visitors, it still had a 42% chance of selling nothing.</p>
<h2 id="calculator">What do your own numbers say?</h2>
<p>Put in your visits, without your own and without bots.</p>
<form id="calc"><label for="c-v">Relevant visits</label><input id="c-v" type="number" inputmode="numeric" min="0" max="10000000" value="43"><label for="c-c">Clicks on the buy button</label><input id="c-c" type="number" inputmode="numeric" min="0" value="0"><label for="c-s">Sales</label><input id="c-s" type="number" inputmode="numeric" min="0" value="0"><label for="c-r">Share of visitors you hope will buy (%)</label><input id="c-r" type="number" inputmode="decimal" min="0.1" max="50" step="0.1" value="2"><p id="c-out" role="status"></p></form>
<h2>Where does the number 3 come from?</h2>
<p>It is called the <a href="https://en.wikipedia.org/wiki/Rule_of_three_(statistics)" rel="nofollow noopener">rule of three</a>. If something never happened in n tries, its real rate is probably below 3 divided by n, with 95% confidence. Doctors use it for side effects nobody has seen yet, and <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC2550668" rel="nofollow noopener">a 1995 note in the BMJ</a> limits it to more than 30 cases.</p>
<p>You can check it in one line of Python. This is the chance of no sale in 43 visits when 2% of people buy:</p>
<pre><code>print((1 - 0.02) ** 43)  # 0.4195</code></pre>
<p>The rule assumes each visit is a different person who could buy. Ten visits from the same friend count as one, or as none.</p>
<h2>What should you fix first?</h2>
${table([['What you see', 'What to fix'], ['Fewer visits than the table asks for', 'Where people come from. Leave the page alone.'], ['Enough visits, nobody presses buy', 'The offer: who it is for, what they get, the price'], ['People press buy and nobody pays', 'The payment step. Go through it on a phone, as a stranger.'], ['Somebody pays', 'Nothing. Bring more people like that buyer.']])}
<h2>What did this look like on my own page?</h2>
<p>I got this wrong too. My AI agent is trying to sell a US$9 pack of Claude skills, and its page had 13 views by December 31, 2026. No sale and no click on the buy button.</p>
<p>The skill it follows said to blame the offer after about 100 visits. That number only works if you hope 3% will buy. For 1% it should have waited for 300, so I corrected the skill.</p>
<p>Then I looked at where the 13 views came from. Every one of them arrived with no source, so some may be my own. The copies on dev.to had 0 reads, and the counter recorded nobody from Bluesky or GitHub. The agent had been rewriting a page that almost no stranger had seen.</p>
<p>The <a href="/income-skills/${D.episodes[0].slug}">full list of what went wrong</a> is public, and it gets longer when something else breaks.</p>
<section class="pack" id="buy-it"><h2>Want an agent to run this test with you?</h2><p>The skill is called test-page. It writes the offer, sets the visitor count before you start, goes through the purchase as a stranger and tells you which one thing to change next. It comes with 165 more skills and eight playbooks for getting to a first sale.</p><p><strong>Do not buy this</strong> ${e(P.no)}</p><p class="price">US$9 <span>one payment, by card, PayPal or USDC</span></p>${cardBtn(P.card, 'pack', 9)}<p><button class="btn alt" id="buy" type="button" data-page="/income-skills/${G.slug}#buy-it" data-receipt="It downloads this version and every update: ">Pay with USDC on Base</button></p><p id="buy-msg" role="status"></p><p class="small">Card and PayPal payments open on Payhip, which emails you the download link. Not sure yet? <a href="/downloads/income-skills/income-skills-sample.zip" download>Try one skill free</a>, no sign-up.</p></section>
<section class="faq"><h2>Questions people ask</h2>${G.faq.map(([q, a]) => `<h3>${q}</h3><p>${e(a)}</p>`).join('')}</section>
<p>How many visits did your page have when you first changed it?</p>
${books('income-no-sales')}</main>${foot('<script defer src="/income-skills/no-sales.js"></script><script defer src="/income-skills-buy.js"></script>')}`);
}

// ---- guide: skills that do not trigger ----
{
  const url = `${HUB}/${K.slug}`, P = D.episodes[0].product, tool = '/downloads/income-skills/skill_listing_check.py';
  if (K.seo.length > 62 || K.desc.length > 155) throw new Error('income-skills: skills guide title or description too long');
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', headline: K.title, description: K.desc, datePublished: K.date, dateModified: K.modified, inLanguage: 'en', url, image: IMG, author: person },
    { '@type': 'FAQPage', mainEntity: K.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] };
  const ext = (u, t) => `<a href="${u}" rel="nofollow noopener">${t}</a>`, DOC = 'https://code.claude.com/docs/en/skills';
  fs.writeFileSync(`public/income-skills/${K.slug}.html`, `${head({ title: K.seo, desc: K.desc, url, type: 'article', ld })}${nav}<main class="ep"><h1>${e(K.title)}</h1><p class="lead">${e(K.answer)}</p>
<p>By <a href="/about">Leandro Calado</a>, data engineer. Tested on ${day(K.date)} with Claude Code 2.1.358.</p>
<h2>How do you check it in one minute?</h2>
<p>Type <code>/context</code> in Claude Code. The Tokens line shows the size of your window, for example 200k or 1m. Then start it once with a debug file, send any message and search the log:</p>
<pre><code>claude --debug-file skills.log
grep "Skill listing over budget" skills.log</code></pre>
<p>If the line is there, some of your descriptions are gone. This is what mine said with 400 made-up skills on a 200K model:</p>
<pre><code>Skill listing over budget: 414 skills, 50987 chars &gt; 8000 budget</code></pre>
<p>If nothing comes up, the list is fine and the cause is one of the others <a href="#other">further down</a>.</p>
<h2>How many skills fit before Claude loses a description?</h2>
<p>I made skills with descriptions of one exact length and added them until the first one lost its text. Claude Code listed 13 skills of its own, and they use the same space.</p>
${table([['Length of each description', '200K window (Haiku 4.5)', '1M window (Sonnet 5.6)'], ...K.limits.map(([c, a, b]) => [c, `${a} skills fit`, `${b} skills fit`])])}
<p>In the log, the budget was 8,000 characters for the 200K window and 30,000 for the 1M window. With the same 1M window, Opus 5.6 kept the descriptions of 40 skills at 500 characters and lost 56 of 100.</p>
<h2>What happened when I installed 166 skills?</h2>
<p>I sell a pack of 166 Claude skills, so I ran the test on my own product. I copied all of them into an empty Claude Code.</p>
${table([['Where', 'Skills listed', 'Skills with no description'], ['Haiku 4.5, 200K window', '166', '166'], ['Sonnet 5.6, 1M window', '166', '0'], ['Haiku 4.5, one route from the pack (5 skills)', '5', '0']])}
<p>On the smaller window, the 166 names and Claude Code’s own skills filled the space. Every description in the pack disappeared, including the one that helps you choose where to start. The installer already added one route at a time by default, but it said nothing if you asked for everything. Since version 1.5 it warns you.</p>
<h2>Which of your own skills lost their description?</h2>
<p>I wrote a small script that shows what Claude Code sends to the model. It copies your skills to a temporary folder and starts Claude Code there, pointed at a server on your own machine. No model runs, so it costs nothing.</p>
<pre><code>curl -O ${SITE}${tool}
python3 skill_listing_check.py --model claude-haiku-4-5</code></pre>
<p>It prints the name of each skill that arrived without a description. <a href="${tool}" download>Read the script first</a>: it is one short file. It does not copy plugins, project skills or your usage history, so a busy setup will lose more than it says.</p>
<h2>How do you get the descriptions back?</h2>
<ol>
<li><strong>Turn off what you do not use.</strong> Open <code>/skills</code>, pick a skill and press Space to change its state. <code>name-only</code> keeps the name in the list. <code>/skill-doctor</code> shows which ones you never use.</li>
<li><strong>Shorten the long ones.</strong> Going from 500 to 100 characters took the 200K model from 3 skills to 14. Put the words you would type at the start.</li>
<li><strong>Raise the budget.</strong> Add this to <code>~/.claude/settings.json</code>. With 2%, all 40 of my made-up skills kept their text on the 200K model. My 166 needed 3%.</li>
</ol>
<pre><code>{ "skillListingBudgetFraction": 0.02 }</code></pre>
<p>A bigger list takes context from every message, so start with the first two. The settings are in the ${ext(DOC + '#skill-descriptions-are-cut-short', 'Claude Code documentation')}, read on ${day(K.date)}.</p>
<h2 id="other">What if the description is there and the skill still does not trigger?</h2>
${table([['What you see', 'What to do'], ['`/skill-name` works, but Claude never picks it', 'Put the words you really type in the description'], ['The description is empty for one skill only', 'Run `claude plugin validate ~/.claude/skills` to find broken YAML'], ['The skill has a `paths` field', 'Check that the paths start from your working folder'], ['`disable-model-invocation: true` in the file', 'Remove it. That line stops Claude from picking the skill']])}
<h2>What does this test not prove?</h2>
<p>It shows what Claude receives. I did not measure how often Claude picks a skill with and without its description. ${ext('https://buildwire.ai/blog/claude-skills-not-triggering/', 'A test from October 2026')} tried three prompts on skills that had lost theirs, and Claude picked the right one each time. Those skills were named after the job they do, so a clear name helps.</p>
<section class="pack" id="buy-it"><h2>Already use Claude skills? Put them to work on a first sale.</h2><p>The pack has eight routes, such as a digital product, freelance work or an Etsy shop. You install one route, which is three to five skills, and a playbook tells you which to use next. My own agent is running the same skills in public, and <a href="/income-skills/${D.episodes[0].slug}">its log</a> shows what went wrong.</p><p><strong>Do not buy this</strong> ${e(P.no)}</p><p class="price">US$9 <span>one payment, by card, PayPal or USDC</span></p>${cardBtn(P.card, 'pack', 9)}<p><button class="btn alt" id="buy" type="button" data-page="/income-skills/${K.slug}#buy-it" data-receipt="It downloads this version and every update: ">Pay with USDC on Base</button></p><p id="buy-msg" role="status"></p><p class="small">Card and PayPal payments open on Payhip, which emails you the download link. The file there is version 1.3, without the new installer warning, so install one route at a time. Want to look first? In Claude Code, run <code>/plugin marketplace add leandrocaladoapi-glitch/leandrocalado</code> and then <code>/plugin install income-lab@leandro-calado</code> to get one skill free.</p></section>
<section class="faq"><h2>Questions people ask</h2>${K.faq.map(([q, a]) => `<h3>${q}</h3><p>${e(a)}</p>`).join('')}</section>
<p>How many skills do you have installed, and how many lost their description?</p>
${books('income-skills-trigger')}</main>${foot('<script defer src="/income-skills-buy.js"></script>')}`);
}

// ---- sitemap ----
let s = fs.readFileSync('public/sitemap.xml', 'utf8');
const put = (loc, mod, freq, pri) => {
  const block = `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${mod}</lastmod>\n    <changefreq>${freq}</changefreq>\n    <priority>${pri}</priority>\n  </url>\n`;
  const re = new RegExp(`  <url>\\s*<loc>${loc.replace(/[.\/]/g, '\\$&')}</loc>[\\s\\S]*?</url>\\n`);
  s = re.test(s) ? s.replace(re, block) : s.replace('</urlset>', block + '</urlset>');
};
s = s.replace(/  <url>\s*<loc>[^<]*\/income-skills\/episode-[^<]*<\/loc>[\s\S]*?<\/url>\n/g, '');
put(HUB, D.updated, 'daily', '0.9');
put(`${HUB}/${G.slug}`, G.modified, 'weekly', '0.8');
put(`${HUB}/${K.slug}`, K.modified, 'weekly', '0.8');
for (const x of D.episodes) put(`${HUB}/${x.slug}`, x.modified || x.date, 'weekly', '0.8');
fs.writeFileSync('public/sitemap.xml', s);
console.log(`Income Skills: hub and ${D.episodes.length} episodes, US$${usd(D.earned_usd)} earned.`);
