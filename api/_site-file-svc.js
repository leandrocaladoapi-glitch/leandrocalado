// GET /api/tech-stack and GET /api/base64, full price (US$0.02 each), outside any launch offer. Cores in _tech-stack.js
// and _base64.js. Served by data.js through rewrites in vercel.json (the Vercel plan allows 12 functions).
import { paidGet } from './_sell.js';
import { parseTarget, techStack, RULES } from './_tech-stack.js';
import { parseFile, encodeFile } from './_base64.js';

export const TECH_DESCRIPTION = `Detect what a website runs on from one public page: CMS, ecommerce, JavaScript framework, analytics, tag manager, CDN, hosting, web server, payments, chat and consent tools. GET ?url=https://example.com or ?domain=example.com. Returns technologies with category, version when shown, confidence and evidence. ${RULES.length} technologies; no JavaScript is run. Cookie names only, never values. robots.txt respected. US$0.02 per call in USDC on Base. Unreachable site, no charge.`;
export const TECH_PARAM = { type: 'string', description: 'One public http(s) address, e.g. https://example.com. A bare domain is read as https. You can send domain=example.com instead' };
export const techStackApi = paidGet({
  service: 'tech-stack', name: 'Tech Stack Detect', amount: '20000', description: TECH_DESCRIPTION, param: 'url', alias: 'domain', paramSchema: TECH_PARAM,
  tags: ['tech stack detection', 'website technology', 'what is a site built with', 'lead enrichment', 'cms detection'], example: 'https://vercel.com',
  // Real answer for https://vercel.com/ from a fetch of 2026-12-30.
  exampleOut: {"paid":true,"url":"https://vercel.com/","final_url":"https://vercel.com/","status":200,"technologies":[{"name":"Next.js","category":"JavaScript framework","version":null,"confidence":"high","evidence":["header: x-powered-by","asset: /vc-ap-vercel-marketing/_next/static/immutable/media/07a39a8a4660cc7c.p.1v5bejj26fx9h.woff2"]},{"name":"React","category":"JavaScript framework","version":null,"confidence":"medium","evidence":["html: self.__next_f"]},{"name":"Vercel","category":"Hosting","version":null,"confidence":"high","evidence":["header: server","header: x-vercel-id"]}],"by_category":{"JavaScript framework":["Next.js","React"],"Hosting":["Vercel"]},"technologies_detected":3,"signals":{"server":"Vercel","x_powered_by":"Next.js, Payload","generator":[],"cookie_names":["_v-consent","_v-visitor-id","_v-visitor-id-renewed"],"hsts":true,"csp":true},"warnings":[],"coverage_note":"Rules over the first HTML response, its headers and cookie names. No JavaScript is run."},
  parse: parseTarget, run: techStack,
  ready: async () => { const r = await techStack('https://www.ecb.europa.eu/'); return { probe_ok: r.delivered, detected: r.body.technologies_detected ?? null, reason: r.body.error || null }; },
});

export const BASE64_DESCRIPTION = 'Fetch one public file and get it back as base64 for a vision model, an email attachment or an inline embed. GET ?url=https://example.com/logo.png. Returns base64, a data URI, mime type, size in bytes and sha256, in the count/items shape used by other base64-encode-url APIs. Files up to 3 MB (the 4.5 MB response cap); data URI up to 1.5 MB. Public addresses only, redirects checked. Nothing is stored. US$0.02 per call in USDC on Base. Failed download, no charge.';
export const BASE64_PARAM = { type: 'string', description: 'One public http(s) URL of the file, up to 3 MB. Optional max_bytes=<n> lowers the cap; data_uri=0 leaves the data URI out' };
export const base64Api = paidGet({
  service: 'base64', name: 'URL to Base64', amount: '20000', description: BASE64_DESCRIPTION, param: 'url', paramSchema: BASE64_PARAM,
  tags: ['url to base64', 'base64 encode', 'image to base64', 'data uri', 'file encoding'], example: 'https://www.google.com/favicon.ico',
  // Size and sha256 of the real file on 2026-12-30; base64 cut.
  exampleOut: { paid: true, count: 1, items: [{ type: 'base64_encoded_url', url: 'https://www.google.com/favicon.ico', final_url: 'https://www.google.com/favicon.ico', content_type: 'image/x-icon', mime: 'image/x-icon', size_bytes: 5430, sha256: '6da5620880159634213e197fafca1dde0272153be3e4590818533fab8d040770', base64: 'AAABAAIAEBAAAAEAIABoBAAAJgAAACAgAAABACAAqBAAAI4EAAAoAAAA...', data_uri: 'data:image/x-icon;base64,AAABAAIAEBAAAAEAIABoBAAAJgAAACAg...' }] },
  parse: parseFile, run: encodeFile,
  ready: async () => { const r = await encodeFile({ url: 'https://www.ecb.europa.eu/favicon.ico', max: 200000, dataUri: false }); return { probe_ok: r.delivered, size_bytes: r.body.items?.[0]?.size_bytes ?? null, reason: r.body.error || null }; },
});

export default { 'tech-stack': techStackApi, base64: base64Api };
