// Core of GET /api/tech-stack. Not a route. Reads one public page (HTML, response headers, cookie names) and matches it
// against the rules below. Cookie values are never read or returned. Same address checks and robots.txt as web-read.
// No JavaScript runs, so a tool injected only after the page loads can be missed; the answer says so.
import { checkUrl, get, robotsCache } from './_web-read.js';

const UA = 'Mozilla/5.0 (compatible; LeandroCaladoTechStack/1.0; +https://leandrocaladoferreira.com/agents#tech-stack)';
const MAX_HTML = 3e6, BUDGET_MS = 15000;

// One rule per technology. Fields, all optional: header {name: regex on the value}, cookie (regex on cookie names),
// meta (regex on <meta name="generator">), url (regex on src/href addresses), html (regex on the raw HTML).
// A capture group in the regex, when present, is the version.
const R = (name, category, rule) => ({ name, category, ...rule });
export const RULES = [
  // CMS and site builders
  R('WordPress', 'CMS', { meta: /WordPress\s*([\d.]+)?/i, url: /\/wp-(?:content|includes)\//, header: { link: /rel="https:\/\/api\.w\.org\/"/ } }),
  R('Drupal', 'CMS', { meta: /Drupal\s*([\d.]+)?/i, header: { 'x-drupal-cache': /./, 'x-generator': /Drupal/i, 'x-drupal-dynamic-cache': /./ }, html: /Drupal\.settings|data-drupal-selector/ }),
  R('Joomla', 'CMS', { meta: /Joomla!?\s*([\d.]+)?/i, url: /\/media\/jui\/|\/components\/com_/ }),
  R('Ghost', 'CMS', { meta: /Ghost\s*([\d.]+)?/i, header: { 'x-ghost-cache-status': /./ } }),
  R('TYPO3', 'CMS', { meta: /TYPO3\s*([\d.]+)?/i, url: /\/typo3(?:conf|temp)\// }),
  R('Wix', 'CMS', { meta: /Wix\.com/i, header: { 'x-wix-request-id': /./ }, url: /static\.wixstatic\.com|static\.parastorage\.com/ }),
  R('Squarespace', 'CMS', { header: { server: /Squarespace/i }, url: /static1\.squarespace\.com|assets\.squarespace\.com/, html: /Static\.SQUARESPACE_CONTEXT/ }),
  R('Webflow', 'CMS', { meta: /Webflow/i, html: /data-wf-(?:page|site)=/ }),
  R('Framer', 'CMS', { meta: /Framer\s*([\w.]+)?/i, url: /framerusercontent\.com|framer\.com\/m\// }),
  R('HubSpot CMS', 'CMS', { header: { 'x-hs-hub-id': /./, 'x-hs-content-id': /./ } }),
  R('Blogger', 'CMS', { meta: /^blogger$/i, url: /\.blogger\.com\/|blogblog\.com/ }),
  R('Contentful', 'Headless CMS', { url: /images\.ctfassets\.net|cdn\.contentful\.com/ }),
  R('Sanity', 'Headless CMS', { url: /cdn\.sanity\.io/ }),
  R('Storyblok', 'Headless CMS', { url: /a\.storyblok\.com/ }),
  // Ecommerce
  R('Shopify', 'Ecommerce', { header: { 'x-shopid': /./, 'x-shopify-stage': /./, 'powered-by': /Shopify/i }, url: /cdn\.shopify\.com/, html: /Shopify\.theme/ }),
  R('WooCommerce', 'Ecommerce', { url: /\/wp-content\/plugins\/woocommerce\//, html: /class="[^"]*woocommerce/ }),
  R('Magento', 'Ecommerce', { header: { 'x-magento-tags': /./, 'x-magento-cache-debug': /./ }, url: /\/static\/version\d+\/frontend\//, html: /Mage\.Cookies|"Magento_[A-Z]/ }),
  R('BigCommerce', 'Ecommerce', { url: /cdn\d*\.bigcommerce\.com/ }),
  R('PrestaShop', 'Ecommerce', { meta: /PrestaShop/i, cookie: /^PrestaShop-/ }),
  R('Salesforce Commerce Cloud', 'Ecommerce', { cookie: /^dwsid$/, url: /demandware\.static|\/on\/demandware\./ }),
  R('Ecwid', 'Ecommerce', { url: /app\.ecwid\.com/ }),
  // JavaScript frameworks
  R('Next.js', 'JavaScript framework', { header: { 'x-powered-by': /Next\.js\s*([\d.]+)?/, 'x-nextjs-cache': /./ }, url: /\/_next\/static\//, html: /id="__NEXT_DATA__"|self\.__next_f/ }),
  R('Nuxt', 'JavaScript framework', { url: /\/_nuxt\//, html: /window\.__NUXT__|id="__nuxt"/ }),
  R('React', 'JavaScript framework', { url: /react(?:-dom)?(?:\.production)?(?:\.min)?\.js/, html: /data-reactroot|id="__NEXT_DATA__"|self\.__next_f|___gatsby|__remixContext/ }),
  R('Vue.js', 'JavaScript framework', { url: /\/vue(?:@([\d.]+))?(?:\/dist\/vue)?(?:\.global|\.runtime)?(?:\.prod)?(?:\.min)?\.js/, html: /data-v-[0-9a-f]{8}|id="__nuxt"|window\.__NUXT__/ }),
  R('Angular', 'JavaScript framework', { html: /ng-version="([\d.]+)"/ }),
  R('AngularJS', 'JavaScript framework', { html: /\sng-app(?:=|\s|>)/, url: /angular(?:\.min)?\.js/ }),
  R('Svelte', 'JavaScript framework', { html: /__sveltekit|data-sveltekit|class="[^"]*svelte-[a-z0-9]{6}/ }),
  R('Remix', 'JavaScript framework', { html: /__remixContext/ }),
  R('Ember.js', 'JavaScript framework', { html: /class="[^"]*ember-application|id="ember\d+"/ }),
  R('Alpine.js', 'JavaScript framework', { url: /alpinejs|alpine(?:\.min)?\.js/ }),
  R('htmx', 'JavaScript framework', { url: /htmx\.org(?:@([\d.]+))?|htmx(?:\.min)?\.js/, html: /\shx-(?:get|post|target|swap)=/ }),
  R('Qwik', 'JavaScript framework', { html: /q:container=/ }),
  R('Gatsby', 'Static site generator', { meta: /Gatsby\s*([\d.]+)?/i, html: /id="___gatsby"/ }),
  R('Astro', 'Static site generator', { meta: /Astro\s*v?([\d.]+)?/i, html: /<astro-island/ }),
  R('Hugo', 'Static site generator', { meta: /Hugo\s*([\d.]+)?/i }),
  R('Jekyll', 'Static site generator', { meta: /Jekyll\s*v?([\d.]+)?/i }),
  R('Eleventy', 'Static site generator', { meta: /Eleventy\s*v?([\d.]+)?/i }),
  R('Docusaurus', 'Static site generator', { meta: /Docusaurus\s*v?([\d.]+)?/i }),
  R('MkDocs', 'Static site generator', { meta: /mkdocs-?([\d.]+)?/i }),
  R('Hexo', 'Static site generator', { meta: /Hexo\s*([\d.]+)?/i }),
  // JavaScript and CSS libraries
  R('jQuery', 'JavaScript library', { url: /jquery[-.]?([\d]+\.[\d.]+)?(?:\.slim)?(?:\.min)?\.js/i }),
  R('Bootstrap', 'UI framework', { url: /bootstrap(?:@([\d.]+))?[^"']*?(?:\.min)?\.(?:css|js)/ }),
  R('Tailwind CSS', 'UI framework', { url: /cdn\.tailwindcss\.com|tailwind(?:css)?[^"']*\.css/ }),
  R('GSAP', 'JavaScript library', { url: /gsap(?:@([\d.]+))?[^"']*\.js|greensock/i }),
  R('Font Awesome', 'Font', { url: /font-?awesome|kit\.fontawesome\.com/i }),
  R('Google Fonts', 'Font', { url: /fonts\.googleapis\.com|fonts\.gstatic\.com/ }),
  R('Adobe Fonts', 'Font', { url: /use\.typekit\.net/ }),
  R('jsDelivr', 'CDN', { url: /cdn\.jsdelivr\.net/ }),
  R('unpkg', 'CDN', { url: /unpkg\.com\// }),
  R('cdnjs', 'CDN', { url: /cdnjs\.cloudflare\.com/ }),
  // Analytics and tag managers
  R('Google Analytics', 'Analytics', { url: /google-analytics\.com\/(?:analytics|ga)\.js|googletagmanager\.com\/gtag\/js/, html: /gtag\(\s*['"]config['"]\s*,\s*['"](?:G|UA)-|ga\(\s*['"]create['"]/ }),
  R('Google Tag Manager', 'Tag manager', { url: /googletagmanager\.com\/gtm\.js/, html: /googletagmanager\.com\/(?:gtm\.js|ns\.html)\?id=GTM-/ }),
  R('Adobe Experience Platform Tags', 'Tag manager', { url: /assets\.adobedtm\.com/ }),
  R('Plausible', 'Analytics', { url: /plausible\.io\/js\// }),
  R('Fathom', 'Analytics', { url: /cdn\.usefathom\.com/ }),
  R('Matomo', 'Analytics', { url: /matomo\.js|piwik\.js/, html: /_paq\.push\(/ }),
  R('Mixpanel', 'Analytics', { url: /cdn\.mxpnl\.com|mixpanel/, html: /mixpanel\.init\(/ }),
  R('Segment', 'Analytics', { url: /cdn\.segment\.com\/analytics\.js/, html: /cdn\.segment\.com\/analytics\.js/ }),
  R('Amplitude', 'Analytics', { url: /cdn\.amplitude\.com/, html: /amplitude\.getInstance\(\)\.init|amplitude\.init\(/ }),
  R('Heap', 'Analytics', { url: /cdn\.heapanalytics\.com/, html: /heap\.load\(/ }),
  R('Hotjar', 'Analytics', { url: /static\.hotjar\.com/, html: /static\.hotjar\.com|_hjSettings/ }),
  R('Microsoft Clarity', 'Analytics', { url: /clarity\.ms\/tag/, html: /clarity\.ms\/tag/ }),
  R('PostHog', 'Analytics', { url: /posthog/, html: /posthog\.init\(/ }),
  R('Vercel Analytics', 'Analytics', { url: /\/_vercel\/insights\/script\.js/ }),
  R('Cloudflare Web Analytics', 'Analytics', { url: /static\.cloudflareinsights\.com\/beacon/ }),
  R('Yandex Metrica', 'Analytics', { url: /mc\.yandex\.ru\/metrika/, html: /mc\.yandex\.ru\/metrika/ }),
  R('Meta Pixel', 'Advertising', { url: /connect\.facebook\.net\/[^"']*\/fbevents\.js/, html: /fbq\(\s*['"]init['"]/ }),
  R('LinkedIn Insight Tag', 'Advertising', { url: /snap\.licdn\.com/, html: /_linkedin_partner_id/ }),
  R('TikTok Pixel', 'Advertising', { url: /analytics\.tiktok\.com/, html: /analytics\.tiktok\.com/ }),
  R('Google AdSense', 'Advertising', { url: /pagead2\.googlesyndication\.com/ }),
  R('Google Ads', 'Advertising', { url: /googleadservices\.com/, html: /gtag\(\s*['"]config['"]\s*,\s*['"]AW-/ }),
  // Hosting, CDN, servers
  R('Cloudflare', 'CDN', { header: { server: /^cloudflare$/i, 'cf-ray': /./ }, cookie: /^__cf_bm$|^__cflb$|^cf_clearance$/ }),
  R('Amazon CloudFront', 'CDN', { header: { 'x-amz-cf-id': /./, via: /cloudfront/i } }),
  R('Fastly', 'CDN', { header: { 'x-fastly-request-id': /./, 'fastly-debug-digest': /./, 'x-served-by': /^cache-[a-z0-9-]+/ } }),
  R('Akamai', 'CDN', { header: { server: /AkamaiGHost|AkamaiNetStorage/i, 'x-akamai-transformed': /./, 'akamai-grn': /./ } }),
  R('Bunny CDN', 'CDN', { header: { server: /BunnyCDN/i } }),
  R('Vercel', 'Hosting', { header: { server: /^Vercel$/i, 'x-vercel-id': /./ } }),
  R('Netlify', 'Hosting', { header: { server: /^Netlify$/i, 'x-nf-request-id': /./ } }),
  R('GitHub Pages', 'Hosting', { header: { server: /^GitHub\.com$/i } }),
  R('Heroku', 'Hosting', { header: { via: /vegur/i } }),
  R('Fly.io', 'Hosting', { header: { 'fly-request-id': /./, server: /^Fly\// } }),
  R('Render', 'Hosting', { header: { 'rndr-id': /./, 'x-render-origin-server': /./ } }),
  R('Google Cloud', 'Hosting', { header: { server: /Google Frontend/i, via: /1\.1 google/i } }),
  R('Microsoft Azure', 'Hosting', { header: { 'x-azure-ref': /./, 'x-ms-request-id': /./ } }),
  R('Amazon S3', 'Hosting', { header: { server: /^AmazonS3$/i, 'x-amz-request-id': /./ } }),
  R('AWS Elastic Load Balancing', 'Hosting', { cookie: /^AWSALB(?:CORS)?$|^AWSELB$/ }),
  R('Nginx', 'Web server', { header: { server: /nginx(?:\/([\d.]+))?/i } }),
  R('Apache HTTP Server', 'Web server', { header: { server: /Apache(?:\/([\d.]+))?/ } }),
  R('Microsoft IIS', 'Web server', { header: { server: /Microsoft-IIS(?:\/([\d.]+))?/ } }),
  R('LiteSpeed', 'Web server', { header: { server: /LiteSpeed/i } }),
  R('Caddy', 'Web server', { header: { server: /^Caddy/i } }),
  R('OpenResty', 'Web server', { header: { server: /openresty(?:\/([\d.]+))?/i } }),
  R('Envoy', 'Web server', { header: { server: /^envoy$/i } }),
  R('Varnish', 'Cache', { header: { 'x-varnish': /./, via: /varnish/i } }),
  // Back end
  R('PHP', 'Programming language', { header: { 'x-powered-by': /PHP(?:\/([\d.]+))?/ }, cookie: /^PHPSESSID$/ }),
  R('ASP.NET', 'Web framework', { header: { 'x-powered-by': /ASP\.NET/, 'x-aspnet-version': /([\d.]+)/ }, cookie: /^ASP\.NET_SessionId$|^\.AspNetCore\./, html: /name="__VIEWSTATE"/ }),
  R('Express', 'Web framework', { header: { 'x-powered-by': /^Express$/ } }),
  R('Ruby on Rails', 'Web framework', { html: /<meta name="csrf-param" content="authenticity_token"/, header: { 'x-powered-by': /Phusion Passenger/ } }),
  R('Django', 'Web framework', { html: /name="csrfmiddlewaretoken"/, cookie: /^django_language$/ }),
  R('Laravel', 'Web framework', { cookie: /^laravel_session$/ }),
  R('Java', 'Programming language', { cookie: /^JSESSIONID$/ }),
  // Payments
  R('Stripe', 'Payments', { url: /js\.stripe\.com/, html: /js\.stripe\.com/ }),
  R('PayPal', 'Payments', { url: /paypal\.com\/sdk\/js|paypalobjects\.com/ }),
  R('Braintree', 'Payments', { url: /js\.braintreegateway\.com/ }),
  R('Adyen', 'Payments', { url: /checkoutshopper-[a-z]+\.adyen\.com/ }),
  R('Klarna', 'Payments', { url: /klarna(?:cdn|services)?\.(?:com|net)/i }),
  R('Paddle', 'Payments', { url: /cdn\.paddle\.com/ }),
  R('Lemon Squeezy', 'Payments', { url: /lemonsqueezy\.com\/js/ }),
  R('Square', 'Payments', { url: /squarecdn\.com/ }),
  // Marketing, chat, consent, monitoring, media
  R('HubSpot', 'Marketing automation', { url: /js\.hs-scripts\.com|js\.hsforms\.net|js\.hs-analytics\.net|js\.hscollectedforms\.net/, cookie: /^hubspotutk$|^__hstc$/ }),
  R('Mailchimp', 'Marketing automation', { url: /chimpstatic\.com|list-manage\.com/ }),
  R('Marketo', 'Marketing automation', { url: /munchkin\.marketo\.net/ }),
  R('Klaviyo', 'Marketing automation', { url: /static\.klaviyo\.com/ }),
  R('Salesforce Pardot', 'Marketing automation', { url: /pi\.pardot\.com/, html: /pi\.pardot\.com/ }),
  R('Intercom', 'Live chat', { url: /widget\.intercom\.io|js\.intercomcdn\.com/, html: /widget\.intercom\.io/ }),
  R('Drift', 'Live chat', { url: /js\.driftt\.com/, html: /js\.driftt\.com/ }),
  R('Zendesk', 'Live chat', { url: /static\.zdassets\.com/ }),
  R('Crisp', 'Live chat', { url: /client\.crisp\.chat/, html: /client\.crisp\.chat/ }),
  R('Tawk.to', 'Live chat', { url: /embed\.tawk\.to/, html: /embed\.tawk\.to/ }),
  R('LiveChat', 'Live chat', { url: /cdn\.livechatinc\.com/, html: /cdn\.livechatinc\.com/ }),
  R('Optimizely', 'A/B testing', { url: /cdn\.optimizely\.com/ }),
  R('VWO', 'A/B testing', { url: /visualwebsiteoptimizer\.com/, html: /visualwebsiteoptimizer\.com/ }),
  R('OneTrust', 'Cookie consent', { url: /cdn\.cookielaw\.org|optanon/i }),
  R('Cookiebot', 'Cookie consent', { url: /consent\.cookiebot\.com/ }),
  R('CookieYes', 'Cookie consent', { url: /cdn-cookieyes\.com/ }),
  R('Sentry', 'Error monitoring', { url: /browser\.sentry-cdn\.com|js\.sentry-cdn\.com/, html: /Sentry\.init\(/ }),
  R('Datadog RUM', 'Error monitoring', { url: /datadoghq-browser-agent\.com/, html: /DD_RUM/ }),
  R('New Relic', 'Error monitoring', { url: /js-agent\.newrelic\.com/, html: /NREUM/ }),
  R('LogRocket', 'Session replay', { url: /cdn\.logrocket\.io|cdn\.lr-ingest\.(?:io|com)/ }),
  R('FullStory', 'Session replay', { url: /fullstory\.com\/s\/fs\.js|edge\.fullstory\.com/, html: /_fs_namespace/ }),
  R('reCAPTCHA', 'Security', { url: /google\.com\/recaptcha|recaptcha\/api\.js|gstatic\.com\/recaptcha/ }),
  R('hCaptcha', 'Security', { url: /hcaptcha\.com\/1\/api\.js|js\.hcaptcha\.com/ }),
  R('Cloudflare Turnstile', 'Security', { url: /challenges\.cloudflare\.com\/turnstile/ }),
  R('YouTube', 'Video', { url: /youtube(?:-nocookie)?\.com\/(?:embed|iframe_api)/ }),
  R('Vimeo', 'Video', { url: /player\.vimeo\.com/ }),
  R('Wistia', 'Video', { url: /fast\.wistia\.(?:com|net)/ }),
  R('Google Maps', 'Maps', { url: /maps\.googleapis\.com|google\.com\/maps\/embed/ }),
  R('Mapbox', 'Maps', { url: /api\.mapbox\.com/ }),
  R('Algolia', 'Search', { url: /algolia(?:net)?\.(?:com|net)|algoliasearch/ }),
];

// What the page shows, ready for the rules. headers: lower-case names. cookieNames: names only, values dropped here.
export function signalsOf({ html = '', headers = {} }) {
  const setCookie = [].concat(headers['set-cookie'] || []);
  const cookieNames = [...new Set(setCookie.map((c) => String(c).split('=')[0].trim()).filter((n) => n && n.length <= 100))];
  const generator = [];
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\bname\s*=\s*["']?generator\b/i.test(tag)) continue;
    const c = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (c) generator.push((c[1] ?? c[2]).trim().slice(0, 200));
  }
  const urls = [];
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"'\s>]{1,600})["']/gi)) urls.push(m[1]);
  return { headers, cookieNames, generator, urls };
}

export function detect({ html = '', headers = {} }) {
  const s = signalsOf({ html, headers });
  const found = [];
  for (const rule of RULES) {
    const evidence = []; let version = null;
    const hit = (kind, what, m) => { evidence.push(`${kind}: ${what}`); if (!version && m && m[1]) version = m[1]; };
    for (const [h, re] of Object.entries(rule.header || {})) {
      const v = headers[h]; if (v === undefined) continue;
      const m = String([].concat(v)[0]).match(re); if (m) hit('header', h, m);
    }
    if (rule.cookie) for (const n of s.cookieNames) if (rule.cookie.test(n)) hit('cookie', n);
    if (rule.meta) for (const g of s.generator) { const m = g.match(rule.meta); if (m) { hit('meta generator', g.slice(0, 80), m); break; } }
    if (rule.url) for (const u of s.urls) { const m = u.match(rule.url); if (m) { hit('asset', u.slice(0, 120), m); break; } }
    if (rule.html && !evidence.length) { const m = html.match(rule.html); if (m) hit('html', m[0].slice(0, 80), m); }
    if (!evidence.length) continue;
    const strong = evidence.some((e) => !e.startsWith('html'));
    found.push({ name: rule.name, category: rule.category, version, confidence: strong ? 'high' : 'medium', evidence: evidence.slice(0, 3) });
  }
  const by_category = {};
  for (const t of found) (by_category[t.category] ||= []).push(t.name);
  return {
    technologies: found, by_category, technologies_detected: found.length,
    signals: {
      server: headers.server ? String(headers.server).slice(0, 100) : null,
      x_powered_by: headers['x-powered-by'] ? String(headers['x-powered-by']).slice(0, 100) : null,
      generator: s.generator, cookie_names: s.cookieNames.slice(0, 50),
      hsts: Boolean(headers['strict-transport-security']), csp: Boolean(headers['content-security-policy']),
    },
  };
}

// ?url=https://example.com or ?domain=example.com (bare domains are read as https).
export function parseTarget(value) {
  const v = String(value || '').trim();
  if (!v) return { error: 'url is empty (send url=https://example.com or domain=example.com)' };
  if (/\s/.test(v)) return { error: 'url takes one address per call' };
  const c = checkUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`);
  return c.error ? c : { input: c.url.href };
}

const COVERAGE = `Rules over the first HTML response, its headers and cookie names (${RULES.length} technologies). No JavaScript is run, so tools that only load after the page starts can be missed, and a tool can be present without being named here.`;

export async function techStack(href, io = {}) {
  const fetcher = io.get || get, robots = (io.robots || robotsCache)();
  const deadline = Date.now() + BUDGET_MS;
  let r;
  try {
    r = await fetcher(new URL(href), deadline, robots(deadline), { maxBytes: MAX_HTML, tooLarge: 'page is larger than 3 MB', headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'accept-encoding': 'gzip, br', 'accept-language': 'en' } });
  } catch (e) {
    const reason = /not public|robots|redirect|timed out|larger|encoding/.test(e.message) ? e.message : 'the site could not be reached';
    return { delivered: false, body: { url: href, ok: false, error: reason } };
  }
  const type = String(r.headers['content-type'] || '').toLowerCase();
  const html = /html|xml|text\//.test(type) || !type ? r.body.toString('utf8') : '';
  const out = detect({ html, headers: r.headers });
  const warnings = [];
  if (r.status !== 200) warnings.push(`the site answered HTTP ${r.status}; detection used what that answer showed`);
  if (!html) warnings.push(`content type ${type.slice(0, 60)} is not HTML; only headers and cookies were checked`);
  if (html && html.length < 2000 && /<script/i.test(html)) warnings.push('very short HTML that loads scripts: the page may be built in the browser, so results can be partial');
  // Nothing found on an error page is not worth a charge.
  if (r.status !== 200 && !out.technologies_detected) return { delivered: false, body: { url: href, ok: false, error: `the site answered HTTP ${r.status} and showed nothing to detect` } };
  return { delivered: true, body: { url: href, final_url: r.url.href, status: r.status, ...out, warnings, coverage_note: COVERAGE, checked_at: new Date().toISOString() } };
}
