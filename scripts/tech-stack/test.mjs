// node scripts/tech-stack/test.mjs — /api/tech-stack and /api/base64 with the network mocked: every detection rule on a
// small fixture, no false hits on a plain page, cookie values never returned, address checks, no charge when nothing is
// delivered, and both 402 answers (price, receiver, network) through data.js.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RULES, detect, parseTarget, techStack } from '../../api/_tech-stack.js';
import { parseFile, encodeFile, MAX_FILE, MAX_DATA_URI } from '../../api/_base64.js';
import data from '../../api/data.js';

const H = (h, v) => ({ headers: { [h]: v } });
const C = (...names) => ({ headers: { 'set-cookie': names.map((n) => `${n}=secret-value-123; Path=/; HttpOnly`) } });
const M = (g) => ({ html: `<html><head><meta name="generator" content="${g}"></head></html>` });
const U = (u) => ({ html: `<html><head><script src="${u}"></script></head></html>` });
const X = (h) => ({ html: `<html><body>${h}</body></html>` });
const FIX = {
  WordPress: M('WordPress 6.4.2'), Drupal: H('x-drupal-cache', 'HIT'), Joomla: M('Joomla! - Open Source Content Management'), Ghost: M('Ghost 5.80'),
  TYPO3: M('TYPO3 CMS'), Wix: H('x-wix-request-id', '1'), Squarespace: U('https://static1.squarespace.com/static/a.js'), Webflow: X('<html data-wf-page="1" data-wf-site="2">'),
  Framer: U('https://framerusercontent.com/sites/a.js'), 'HubSpot CMS': H('x-hs-hub-id', '123'), Blogger: M('blogger'), Contentful: U('https://images.ctfassets.net/a.png'),
  Sanity: U('https://cdn.sanity.io/images/a.png'), Storyblok: U('https://a.storyblok.com/f/1.png'), Shopify: U('https://cdn.shopify.com/s/files/a.js'),
  WooCommerce: U('/wp-content/plugins/woocommerce/assets/js/a.js'), Magento: H('x-magento-tags', 'a'), BigCommerce: U('https://cdn11.bigcommerce.com/s-1/a.js'),
  PrestaShop: C('PrestaShop-abc'), 'Salesforce Commerce Cloud': C('dwsid'), Ecwid: U('https://app.ecwid.com/script.js'),
  'Next.js': H('x-powered-by', 'Next.js'), Nuxt: U('/_nuxt/entry.js'), React: U('https://unpkg.com/react-dom@18/umd/react-dom.production.min.js'),
  'Vue.js': X('<div data-v-1a2b3c4d>'), Angular: X('<app-root ng-version="17.1.0">'), AngularJS: X('<html ng-app="x">'), Svelte: X('<script>__sveltekit_1</script>'),
  Remix: X('<script>window.__remixContext = {}</script>'), 'Ember.js': X('<body class="ember-application">'), 'Alpine.js': U('https://cdn.jsdelivr.net/npm/alpinejs@3/dist/cdn.min.js'),
  htmx: U('https://unpkg.com/htmx.org@1.9.10'), Qwik: X('<html q:container="paused">'), Gatsby: X('<div id="___gatsby">'), Astro: X('<astro-island uid="1">'),
  Hugo: M('Hugo 0.121.1'), Jekyll: M('Jekyll v4.3.2'), Eleventy: M('Eleventy v2.0.1'), Docusaurus: M('Docusaurus v3.1.0'), MkDocs: M('mkdocs-1.5.3, mkdocs-material-9.5'),
  Hexo: M('Hexo 7.0.0'), jQuery: U('/js/jquery-3.7.1.min.js'), Bootstrap: U('https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css'),
  'Tailwind CSS': U('https://cdn.tailwindcss.com'), GSAP: U('https://cdn.jsdelivr.net/npm/gsap@3.12/dist/gsap.min.js'), 'Font Awesome': U('https://kit.fontawesome.com/abc.js'),
  'Google Fonts': U('https://fonts.googleapis.com/css2?family=Inter'), 'Adobe Fonts': U('https://use.typekit.net/abc.css'), jsDelivr: U('https://cdn.jsdelivr.net/npm/x'),
  unpkg: U('https://unpkg.com/x'), cdnjs: U('https://cdnjs.cloudflare.com/ajax/libs/x.js'), 'Google Analytics': U('https://www.googletagmanager.com/gtag/js?id=G-1'),
  'Google Tag Manager': U('https://www.googletagmanager.com/gtm.js?id=GTM-1'), 'Adobe Experience Platform Tags': U('https://assets.adobedtm.com/launch-1.min.js'),
  Plausible: U('https://plausible.io/js/script.js'), Fathom: U('https://cdn.usefathom.com/script.js'), Matomo: X('<script>_paq.push(["trackPageView"])</script>'),
  Mixpanel: X('<script>mixpanel.init("x")</script>'), Segment: U('https://cdn.segment.com/analytics.js/v1/x/analytics.min.js'), Amplitude: U('https://cdn.amplitude.com/libs/a.js'),
  Heap: U('https://cdn.heapanalytics.com/js/heap-1.js'), Hotjar: U('https://static.hotjar.com/c/hotjar-1.js'), 'Microsoft Clarity': X('<script>"https://www.clarity.ms/tag/"+i</script>'),
  PostHog: X('<script>posthog.init("phc")</script>'), 'Vercel Analytics': U('/_vercel/insights/script.js'), 'Cloudflare Web Analytics': U('https://static.cloudflareinsights.com/beacon.min.js'),
  'Yandex Metrica': X('<script>"https://mc.yandex.ru/metrika/tag.js"</script>'), 'Meta Pixel': X("<script>fbq('init', '1')</script>"), 'LinkedIn Insight Tag': X('<script>_linkedin_partner_id = "1"</script>'),
  'TikTok Pixel': X('<script>"https://analytics.tiktok.com/i18n/pixel/events.js"</script>'), 'Google AdSense': U('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'),
  'Google Ads': U('https://www.googleadservices.com/pagead/conversion.js'), Cloudflare: H('cf-ray', '1-GRU'), 'Amazon CloudFront': H('x-amz-cf-id', 'x'), Fastly: H('x-served-by', 'cache-gru1'),
  Akamai: H('server', 'AkamaiGHost'), 'Bunny CDN': H('server', 'BunnyCDN-DE1'), Vercel: H('x-vercel-id', 'gru1::x'), Netlify: H('server', 'Netlify'), 'GitHub Pages': H('server', 'GitHub.com'),
  Heroku: H('via', '1.1 vegur'), 'Fly.io': H('fly-request-id', 'x'), Render: H('rndr-id', 'x'), 'Google Cloud': H('server', 'Google Frontend'), 'Microsoft Azure': H('x-azure-ref', 'x'),
  'Amazon S3': H('server', 'AmazonS3'), 'AWS Elastic Load Balancing': C('AWSALB'), Nginx: H('server', 'nginx/1.25.3'), 'Apache HTTP Server': H('server', 'Apache/2.4.58 (Ubuntu)'),
  'Microsoft IIS': H('server', 'Microsoft-IIS/10.0'), LiteSpeed: H('server', 'LiteSpeed'), Caddy: H('server', 'Caddy'), OpenResty: H('server', 'openresty/1.21.4.3'), Envoy: H('server', 'envoy'),
  Varnish: H('x-varnish', '123'), PHP: H('x-powered-by', 'PHP/8.2.12'), 'ASP.NET': H('x-aspnet-version', '4.0.30319'), Express: H('x-powered-by', 'Express'),
  'Ruby on Rails': { html: '<meta name="csrf-param" content="authenticity_token" />' }, Django: X('<input type="hidden" name="csrfmiddlewaretoken" value="x">'), Laravel: C('laravel_session'),
  Java: C('JSESSIONID'), Stripe: U('https://js.stripe.com/v3/'), PayPal: U('https://www.paypal.com/sdk/js?client-id=x'), Braintree: U('https://js.braintreegateway.com/web/3/js/client.min.js'),
  Adyen: U('https://checkoutshopper-live.adyen.com/x.js'), Klarna: U('https://x.klarnaservices.com/lib.js'), Paddle: U('https://cdn.paddle.com/paddle/v2/paddle.js'),
  'Lemon Squeezy': U('https://app.lemonsqueezy.com/js/lemon.js'), Square: U('https://web.squarecdn.com/v1/square.js'), HubSpot: U('https://js.hs-scripts.com/1.js'),
  Mailchimp: U('https://chimpstatic.com/mcjs-connected/js/users/x.js'), Marketo: U('https://munchkin.marketo.net/munchkin.js'), Klaviyo: U('https://static.klaviyo.com/onsite/js/klaviyo.js'),
  'Salesforce Pardot': X('<script>"https://pi.pardot.com/pd.js"</script>'), Intercom: U('https://widget.intercom.io/widget/x'), Drift: U('https://js.driftt.com/include/x.js'),
  Zendesk: U('https://static.zdassets.com/ekr/snippet.js'), Crisp: U('https://client.crisp.chat/l.js'), 'Tawk.to': U('https://embed.tawk.to/x/default'), LiveChat: U('https://cdn.livechatinc.com/tracking.js'),
  Optimizely: U('https://cdn.optimizely.com/js/1.js'), VWO: X('<script>"https://dev.visualwebsiteoptimizer.com/j.php"</script>'), OneTrust: U('https://cdn.cookielaw.org/scripttemplates/otSDKStub.js'),
  Cookiebot: U('https://consent.cookiebot.com/uc.js'), CookieYes: U('https://cdn-cookieyes.com/client_data/x/script.js'), Sentry: U('https://browser.sentry-cdn.com/7.0.0/bundle.min.js'),
  'Datadog RUM': U('https://www.datadoghq-browser-agent.com/us1/v5/datadog-rum.js'), 'New Relic': X('<script>window.NREUM||(NREUM={})</script>'), LogRocket: U('https://cdn.logrocket.io/LogRocket.min.js'),
  FullStory: X("<script>window['_fs_namespace'] = 'FS'</script>"), reCAPTCHA: U('https://www.google.com/recaptcha/api.js'), hCaptcha: U('https://js.hcaptcha.com/1/api.js'),
  'Cloudflare Turnstile': U('https://challenges.cloudflare.com/turnstile/v0/api.js'), YouTube: { html: '<iframe src="https://www.youtube.com/embed/abc"></iframe>' }, Vimeo: { html: '<iframe src="https://player.vimeo.com/video/1"></iframe>' },
  Wistia: U('https://fast.wistia.com/assets/external/E-v1.js'), 'Google Maps': U('https://maps.googleapis.com/maps/api/js?key=x'), Mapbox: U('https://api.mapbox.com/mapbox-gl-js/v3.0.0/mapbox-gl.js'),
  Algolia: U('https://cdn.jsdelivr.net/npm/algoliasearch@4/dist/algoliasearch-lite.umd.js'),
};
assert.ok(RULES.length >= 60, `${RULES.length} rules`);
assert.equal(new Set(RULES.map((r) => r.name)).size, RULES.length, 'rule names are unique');
for (const r of RULES) {
  assert.ok(FIX[r.name], `fixture missing for ${r.name}`);
  const out = detect(FIX[r.name]);
  assert.ok(out.technologies.some((t) => t.name === r.name), `${r.name} not detected: ${JSON.stringify(out.technologies.map((t) => t.name))}`);
}
// Versions when the page shows them.
const ver = (fx, name) => detect(fx).technologies.find((t) => t.name === name)?.version;
assert.equal(ver(M('WordPress 6.4.2'), 'WordPress'), '6.4.2');
assert.equal(ver(H('server', 'nginx/1.25.3'), 'Nginx'), '1.25.3');
assert.equal(ver(X('<app-root ng-version="17.1.0">'), 'Angular'), '17.1.0');
assert.equal(ver(U('/js/jquery-3.7.1.min.js'), 'jQuery'), '3.7.1');
assert.equal(ver(H('x-powered-by', 'PHP/8.2.12'), 'PHP'), '8.2.12');
// A plain page finds nothing; a page about a tool (text, not code) does not count as using it.
const plain = detect({ html: '<html><head><title>Hi</title><link rel="stylesheet" href="/site.css"></head><body><p>We compare WordPress, Shopify, Stripe and React here.</p><script src="/app.js"></script></body></html>', headers: { 'content-type': 'text/html' } });
assert.equal(plain.technologies_detected, 0, JSON.stringify(plain.technologies));
// Cookie names only: the value never leaves.
const ck = detect(C('PHPSESSID', 'laravel_session'));
assert.deepEqual(ck.signals.cookie_names, ['PHPSESSID', 'laravel_session']);
assert.ok(!JSON.stringify(ck).includes('secret-value-123'));
// Several on one real-looking page.
const many = detect({ html: '<meta name="generator" content="WordPress 6.4"><script src="/wp-content/plugins/woocommerce/a.js"></script><script src="https://js.stripe.com/v3/"></script><script src="https://www.googletagmanager.com/gtm.js?id=GTM-X"></script>', headers: { server: 'cloudflare', 'cf-ray': 'x', 'x-powered-by': 'PHP/8.1.2' } });
assert.deepEqual(many.technologies.map((t) => t.name).sort(), ['Cloudflare', 'Google Tag Manager', 'PHP', 'Stripe', 'WooCommerce', 'WordPress'].sort());
assert.deepEqual(many.by_category.CMS, ['WordPress']);

// Address checks: nothing private, no ports or credentials, one URL per call; bare domains read as https.
for (const bad of ['', 'http://127.0.0.1/', 'localhost', 'http://[::1]/', 'http://169.254.169.254/latest/', 'ftp://a.com', 'https://a.com https://b.com', 'http://user:pw@a.com', 'https://a.com:8080/']) assert.ok(parseTarget(bad).error, bad);
assert.equal(parseTarget('example.com').input, 'https://example.com/');
const noRobots = () => () => async () => {};
const page = (r) => ({ get: async (u) => { if (r instanceof Error) throw r; return { status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from(''), url: u, ...r }; }, robots: noRobots });
let t = await techStack('https://a.com/', page({ headers: { 'content-type': 'text/html', server: 'nginx' }, body: Buffer.from('<meta name="generator" content="Hugo 0.120">') }));
assert.equal(t.delivered, true); assert.deepEqual(t.body.technologies.map((x) => x.name), ['Hugo', 'Nginx']);
t = await techStack('https://a.com/', page(new Error('address is not public'))); assert.equal(t.delivered, false); assert.match(t.body.error, /not public/);
t = await techStack('https://a.com/', page(new Error('robots.txt does not allow this page'))); assert.equal(t.delivered, false);
t = await techStack('https://a.com/', page(new Error('ECONNRESET'))); assert.equal(t.delivered, false); assert.equal(t.body.error, 'the site could not be reached');
t = await techStack('https://a.com/', page({ status: 503, headers: { 'content-type': 'text/html' }, body: Buffer.from('<p>down</p>') })); assert.equal(t.delivered, false, 'error page with nothing found: not charged');
t = await techStack('https://a.com/', page({ status: 403, headers: { 'content-type': 'text/html', server: 'cloudflare', 'cf-ray': 'x' }, body: Buffer.from('blocked') }));
assert.equal(t.delivered, true); assert.match(t.body.warnings[0], /HTTP 403/);
// The robots check runs with the real cache: a disallowed path is refused before the page is read.
{
  const seen = [];
  const get = async (u, d, allowed) => { if (allowed) await allowed(u); seen.push(u.pathname); return { status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from(''), url: u }; };
  const robots = () => () => async (u) => { if (u.pathname.startsWith('/private')) throw new Error('robots.txt does not allow this page'); };
  t = await techStack('https://a.com/private/x', { get, robots }); assert.equal(t.delivered, false); assert.deepEqual(seen, []);
}

// Base64
for (const bad of ['', 'http://10.0.0.1/a.png', 'file:///etc/passwd', 'https://a.com/a.png https://b.com/b.png', 'http://[fe80::1]/x']) assert.ok(parseFile(bad).error, bad);
const q = (o) => new URLSearchParams(o);
assert.equal(parseFile('https://a.com/x.png', q({})).input.max, MAX_FILE);
assert.equal(parseFile('https://a.com/x.png', q({ max_bytes: '1000' })).input.max, 1000);
assert.equal(parseFile('https://a.com/x.png', q({ max_bytes: String(10 * MAX_FILE) })).input.max, MAX_FILE);
assert.ok(parseFile('https://a.com/x.png', q({ max_bytes: '-1' })).error);
assert.equal(parseFile('https://a.com/x.png', q({ data_uri: '0' })).input.dataUri, false);
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const file = (r) => ({ get: async (u, d, allowed, opts) => { if (r instanceof Error) throw r; if ((r.body || png).length > opts.maxBytes) throw new Error(opts.tooLarge); return { status: 200, headers: { 'content-type': 'image/png' }, body: png, url: u, ...r }; } });
let b = await encodeFile({ url: 'https://a.com/x.png', max: MAX_FILE, dataUri: true }, file({}));
assert.equal(b.delivered, true);
const it = b.body.items[0];
assert.deepEqual([b.body.count, it.type, it.mime, it.size_bytes, it.base64, it.data_uri], [1, 'base64_encoded_url', 'image/png', png.length, png.toString('base64'), `data:image/png;base64,${png.toString('base64')}`]);
assert.equal(it.sha256, createHash('sha256').update(png).digest('hex'));
b = await encodeFile({ url: 'https://a.com/x', max: MAX_FILE, dataUri: true }, file({ headers: { 'content-type': 'application/pdf; name=a.pdf' } }));
assert.equal(b.body.items[0].mime, 'application/pdf'); assert.equal(b.body.items[0].content_type, 'application/pdf; name=a.pdf');
b = await encodeFile({ url: 'https://a.com/x', max: MAX_FILE, dataUri: false }, file({})); assert.equal(b.body.items[0].data_uri, null);
const big = Buffer.alloc(MAX_DATA_URI + 1, 7);
b = await encodeFile({ url: 'https://a.com/x', max: MAX_FILE, dataUri: true }, file({ body: big })); assert.equal(b.body.items[0].data_uri, null); assert.ok(b.body.items[0].data_uri_note);
b = await encodeFile({ url: 'https://a.com/x', max: 10, dataUri: true }, file({})); assert.equal(b.delivered, false); assert.match(b.body.error, /larger/);
b = await encodeFile({ url: 'https://a.com/x', max: MAX_FILE, dataUri: true }, file({ status: 404 })); assert.equal(b.delivered, false); assert.match(b.body.error, /HTTP 404/);
b = await encodeFile({ url: 'https://a.com/x', max: MAX_FILE, dataUri: true }, file(new Error('redirect refused: the host is not public'))); assert.equal(b.delivered, false);
// The biggest file still fits the 4.5 MB answer cap.
assert.ok(Math.ceil(MAX_FILE / 3) * 4 + 2000 < 4.5e6);

// Both 402 answers through data.js: full price, our receiver, Base. ?domain= works as ?url= for tech-stack.
let facilitator = 0;
globalThis.fetch = async (u) => { if (/verify|settle/.test(u)) facilitator++; throw new Error(`unexpected fetch ${u}`); };
const call = async (url) => { const out = { headers: {} }; const res = { setHeader(k, v) { out.headers[k] = v; return res; }, status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, end() { return res; } }; await data({ method: 'GET', url, headers: {}, query: {} }, res); return out; };
for (const [url, name] of [['/api/tech-stack', 'Tech Stack Detect'], ['/api/tech-stack?domain=example.com', 'Tech Stack Detect'], ['/api/data?service=base64', 'URL to Base64'], ['/api/base64?url=https://example.com/a.png', 'URL to Base64']]) {
  const r = await call(url);
  assert.equal(r.status, 402, url);
  assert.equal(r.json.resource.serviceName, name);
  const a = r.json.accepts.find((x) => x.network === 'eip155:8453');
  assert.equal(a.amount, '20000', url); assert.equal(a.payTo, '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7');
  assert.ok(r.json.resource.description.length <= 500);
  assert.ok(r.json.resource.description.includes('US$0.02 per call'));
  assert.equal(r.json.promo, undefined, 'outside any launch price');
}
assert.equal((await call('/api/tech-stack?url=http://127.0.0.1/')).status, 400, 'private address: free 400');
assert.equal((await call('/api/base64?url=http://10.0.0.1/a.png')).status, 400);
assert.equal(facilitator, 0);
console.log(`tech-stack: ok (${RULES.length} technologies)`);
