// Builds the Income Skills series (hub + episodes) from data.json into public/. Runs at the start of `npm run build`.
// New episode: add an object to data.json (newest last), run `node scripts/income-skills/build.mjs`, open a PR.
import fs from 'node:fs';
const D = JSON.parse(fs.readFileSync('scripts/income-skills/data.json', 'utf8'));
const SITE = 'https://leandrocaladoferreira.com', HUB = `${SITE}/income-skills`, IMG = `${SITE}/income-skills/share.png`;
const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = (s) => e(s).replace(/\[([^\]]+)\]\((https?:[^)]+|\/[^)]*)\)/g, (_, t, u) => `<a href="${u}"${u[0] === '/' ? '' : ' rel="nofollow noopener"'}>${t}</a>`);
const usd = (n) => Number(n).toFixed(2);
const day = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const person = { '@type': 'Person', name: 'Leandro Calado', url: `${SITE}/about` };
const STATUS = ['Running', 'Paid'];
for (const x of D.episodes) {
  if (!STATUS.includes(x.status)) throw new Error(`income-skills: status must be ${STATUS.join(', ')} (${x.slug})`);
  if (x.status === 'Paid' && !(x.earned_usd > 0)) throw new Error(`income-skills: Paid needs money that arrived (${x.slug})`);
  // days: [{ "date": "2026-12-28", "usd": 0.1 }], only money that arrived; the episode total is their sum.
  if (Math.abs((x.days || []).reduce((a, d) => a + d.usd, 0) - x.earned_usd) > 0.001) throw new Error(`income-skills: days do not add up to earned_usd (${x.slug})`);
  if ((x.status === 'Running') && !x.ends) throw new Error(`income-skills: a running skill needs an end date (${x.slug})`);
}
const ranked = D.episodes.filter((x) => x.earned_usd > 0).sort((a, b) => b.earned_usd - a.earned_usd);
const running = D.episodes.filter((x) => x.status === 'Running');
const until = (x) => D.updated > x.ends ? 'Open until it sells' : `Count closes ${short(x.ends)}`;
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

// ---- episodes ----
D.episodes.forEach((x, i) => {
  const url = `${HUB}/${x.slug}`, next = D.episodes[i + 1], prev = D.episodes[i - 1];
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', headline: x.title, description: x.desc, datePublished: x.date, dateModified: x.modified || x.date, inLanguage: 'en', url, image: IMG, author: person, isPartOf: { '@type': 'CreativeWorkSeries', name: 'The Zero Dollar Series', url: HUB }, position: x.n },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'The Zero Dollar Series', item: HUB }, { '@type': 'ListItem', position: 2, name: `Episode ${x.n}`, item: url }] }] };
  const body = x.body.map((s) => `<h2>${e(s.h)}</h2>${(s.p || []).map((p) => `<p>${md(p)}</p>`).join('')}${s.list ? `<ul>${s.list.map((l) => `<li>${md(l)}</li>`).join('')}</ul>` : ''}${s.log ? s.log.map((g) => `${g.d ? `<h3>${e(g.d)}</h3>` : ''}<ol class="log">${g.t.map(([a, b]) => `<li><strong>${e(a)}.</strong> ${md(b)}</li>`).join('')}</ol>`).join('').replace(/\?\.<\/strong>/g, '?</strong>') : ''}${s.table ? table(s.table) : ''}`).join('\n');
  fs.writeFileSync(`public/income-skills/${x.slug}.html`, `${head({ title: x.seo_title, desc: x.desc, url, type: 'article', ld })}${nav}<main class="ep"><p class="back"><a href="/income-skills">The Zero Dollar Series</a>, episode ${x.n}</p><h1>${e(x.title)}</h1><p class="lead">${e(x.answer)}</p>
<dl class="slip"><div><dt>Skill</dt><dd>${x.skill}</dd></div><div><dt>Status</dt><dd>${x.status}</dd></div><div><dt>Started</dt><dd>${day(x.date)}</dd></div>${x.ends ? `<div><dt>Count closes</dt><dd>${D.updated > x.ends && x.status === 'Running' ? 'when it sells' : day(x.ends)}</dd></div>` : ''}<div class="sum"><dt>Earned</dt><dd>${x.earned_usd > 0 ? money(x.earned_usd) : x.status === 'Running' ? 'no sale yet' : money(0)}</dd></div></dl>
${daily(x)}${body}
<div class="cta"><p><strong>You can run ${x.skill} on your own idea tonight.</strong> It comes with 165 more skills and eight playbooks that say which one to use next.</p><a class="btn" href="/income-skills?src=ep${x.n}#pack">See the pack for US$9</a></div>
<p class="move">${prev ? `<a href="/income-skills/${prev.slug}">Episode ${prev.n}: ${e(prev.title)}</a>` : ''}${next ? `<a href="/income-skills/${next.slug}">Episode ${next.n}: ${e(next.title)}</a>` : '<span>More skills are coming to the ranking.</span>'}</p>
${share(url, `${x.title}. An AI agent is ranking Claude skills by the money they bring in.`)}${books('income-ep' + x.n)}</main>${foot()}`);
});

// ---- hub ----
const faq = [
  ['Can Claude make money for you?', `That is what this ranking measures. ${ranked.length ? `So far ${ranked.length} of ${D.episodes.length} skills brought in money, ${money(D.earned_usd)} in total.` : 'The first skill is running and has not made a sale yet.'} These are my results, not a forecast of yours: a skill gives you the steps, and you still need buyers.`],
  ['What is a Claude skill?', 'A Claude skill is a text file that teaches an AI agent one working method: what to ask, which steps to follow, what to deliver and what it must never do. You put it in a folder and call it by name.'],
  ['What do I get for US$9?', '166 skills and eight playbooks written for this series, an installer and a money log. Updates are included while the series runs. The skills are sorted by route: ideas, digital products, affiliate sites, YouTube, Etsy, apps, freelancing and selling to companies.'],
  ['Why do I pay in USDC?', 'The money goes straight to a public address, with no sign-up. You need a wallet such as Coinbase Wallet with USDC on the Base network. There is no card payment.'],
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
];
const rec = `<aside class="receipt" id="ranking" aria-label="Skills ranked by money received"><p class="shop">Skills ranked by dollars</p><p class="muted">Updated ${day(D.updated)}</p><ol class="board">${board.join('')}</ol>${D.earned_usd > 0 ? `<p class="total"><span>Total</span><b>${money(D.earned_usd)}</b></p>` : ''}<p class="muted">Skills run: ${D.episodes.length}. Skills that made a sale: ${ranked.length}.<br>Payments go to <a href="https://basescan.org/address/0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7#tokentxns" rel="nofollow noopener">a public address</a>, so you can check them.</p></aside>`;
const signup = () => {
  const m = fs.readFileSync('public/bounties.html', 'utf8').match(/<!-- MailerLite Universal -->[\s\S]*?<!-- \/MailerLite -->|<div id="mlb2-[\s\S]*?takel"\)\s*<\/script>/);
  if (!m) throw new Error('income-skills: signup form not found in bounties.html');
  return m[0].replace(/<h4>[\s\S]*?<\/h4>\s*<p>[\s\S]*?<\/p>/, '<h4>Know when a skill gets paid</h4><p>I email you when the ranking changes: which skill, how much and what made the sale. Same list as my AI and data labs and book launches. Unsubscribe in one click.</p>').replace(/Join as a solver/g, 'Tell me when one pays').replace(/<h4>\s*You are on the solver list\s*<\/h4>[\s\S]*?(?=<\/div>)/, '<h4>Almost done</h4><p>Check your inbox and confirm your email. Then you will hear from me when a skill gets paid.</p>');
};
fs.writeFileSync('public/income-skills.html', `${head({ title: T, desc: DS, url: HUB, type: 'website', ld })}${nav}<main><section class="hero"><div><h1>Which Claude skills make real money? My agent is ranking them.</h1><p class="lead">Leandro Calado gave an AI agent 166 skills and no budget. It runs a skill, fixes what stops the sale and adds up seven days of money. The total goes on this list, down to the cent. A skill that has not sold stays open until it does.</p><p class="acts"><a class="btn" href="#pack">Get all 166 for US$9</a><a href="/downloads/income-skills/income-skills-sample.zip" download>Get one skill free</a></p></div>${rec}</section>
<section id="episodes"><h2>Which skill is running now?</h2><p>One episode is one skill. You see what it sells, what gets in the way and how the agent fixes it, so you can copy the parts that work.</p><ol class="eps">${[...running, ...ranked.filter((x) => x.status !== 'Running')].map((x) => `<li><a href="/income-skills/${x.slug}"><span class="num">${x.n}</span><span class="tt"><strong>${e(x.title)}</strong><span>${e(x.short)}</span></span><span class="st">${x.status === 'Running' ? until(x) : x.status}${x.earned_usd > 0 ? `<b>${money(x.earned_usd)}</b>` : ''}</span></a></li>`).join('')}</ol>${D.next ? `<p class="cliff">${e(D.next)}</p>` : ''}</section>
<section><h2>What are the rules?</h2><ul class="rules"><li><strong>Seven days of sales, added up.</strong> You see what came in each day and the total.</li><li><strong>No skill closes at zero.</strong> If it has not sold, the agent keeps fixing it.</li><li><strong>One product per skill.</strong> Each one sells its own thing, so every dollar has a clear owner.</li><li><strong>Ranked by money received.</strong> Seven cents counts as seven cents.</li><li><strong>No ads, no fake reviews, no mass messages.</strong> If a skill needs money, I say how much.</li><li><strong>A like is not a sale.</strong> The ranking changes only when a payment arrives.</li></ul></section>
<section id="alerts" class="alerts">${signup()}</section>
<section id="pack" class="pack"><h2>Same 166 skills. Your turn.</h2><p>With 166 skills to rank, this will take a while. You can wait for the full list, or run the same skills on your own idea tonight.</p><p><strong>What is waiting inside:</strong></p><ul class="tease"><li>Six questions that tell you if an idea has buyers, before you build it. <em>buyer-proof</em></li><li>A price check that can show a “sale” is costing you money. <em>shop-math</em></li><li>The rule that stops you from moving the goal when the numbers look bad. <em>quit-or-change</em></li><li>How to turn down a bad client before you write a proposal. <em>job-filter</em></li><li>What to say in the first 15 seconds, and what to cut. <em>opening-lines</em></li><li>How many hours that “passive” idea really wants from you. <em>passive-truth</em></li></ul><p>Eight playbooks put them in order: which skill, what to paste, when to stop.</p><div class="upd"><h3>You also get every fix</h3><p>I run these skills in public. When one fails me, I correct it and put the new version in the pack. Your receipt code downloads the latest one, at no extra cost, for as long as the series runs.</p><p><strong>Version ${D.pack.version}, ${day(D.pack.date)}</strong></p><ul>${D.pack.changes.map((c) => `<li>${e(c)}</li>`).join('')}</ul></div><ul class="routes">${routes.map(([r, n]) => `<li><span>${r}</span><b>${n}</b></li>`).join('')}<li><span>income-lab, which picks your route</span><b>1</b></li></ul><p><strong>Do not buy this</strong> if you want a button that prints money. These skills give you the steps. You still have to do the work and find the buyers.</p><p class="price">US$9 <span>one payment, in USDC on Base</span></p><p><button class="btn" id="buy" type="button">Buy the pack for US$9 in USDC</button></p><p id="buy-msg" role="status"></p>${D.sales === 0 ? '<p><strong>No sale yet, so the first buyer decides who opens the ranking.</strong> Your US$9 would put test-page in first place.</p>' : ''}<p class="small">You need a crypto wallet such as Coinbase Wallet. Not sure yet? <a href="/downloads/income-skills/income-skills-sample.zip" download>Try income-lab free</a>, no sign-up.</p><details><summary>Already paid? Get the latest version</summary><form id="again"><label for="receipt">Receipt code</label><input type="text" id="receipt" name="receipt" required autocomplete="off" placeholder="The code you got after paying"><button class="btn" type="submit">Download</button></form></details></section>
<section class="faq"><h2>Questions people ask</h2>${faq.map(([q, a]) => `<h3>${q}</h3><p>${e(a)}</p>`).join('')}</section>
${share(HUB, 'An AI agent is ranking 166 Claude skills by the money strangers actually pay.')}${books('income-skills')}</main>${foot('<script defer src="/income-skills-buy.js"></script>')}`);

// ---- sitemap ----
let s = fs.readFileSync('public/sitemap.xml', 'utf8');
const put = (loc, mod, freq, pri) => {
  const block = `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${mod}</lastmod>\n    <changefreq>${freq}</changefreq>\n    <priority>${pri}</priority>\n  </url>\n`;
  const re = new RegExp(`  <url>\\s*<loc>${loc.replace(/[.\/]/g, '\\$&')}</loc>[\\s\\S]*?</url>\\n`);
  s = re.test(s) ? s.replace(re, block) : s.replace('</urlset>', block + '</urlset>');
};
s = s.replace(/  <url>\s*<loc>[^<]*\/income-skills\/episode-[^<]*<\/loc>[\s\S]*?<\/url>\n/g, '');
put(HUB, D.updated, 'daily', '0.9');
for (const x of D.episodes) put(`${HUB}/${x.slug}`, x.modified || x.date, 'weekly', '0.8');
fs.writeFileSync('public/sitemap.xml', s);
console.log(`Income Skills: hub and ${D.episodes.length} episodes, US$${usd(D.earned_usd)} earned.`);
