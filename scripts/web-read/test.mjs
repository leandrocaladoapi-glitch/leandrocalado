// node scripts/web-read/test.mjs          no private address is ever reachable, robots.txt, Markdown
// node scripts/web-read/test.mjs --live   reads real public pages
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { isPublic, checkUrl, parseUrls, robotsAllows, toMarkdown, readPages, get } from '../../api/_web-read.js';

if (process.argv.includes('--live')) {
  for (const urls of [['https://en.wikipedia.org/wiki/Data_engineering', 'https://docs.x402.org', 'https://www.postgresql.org/docs/current/datatype.html', 'https://news.ycombinator.com/', 'https://arxiv.org/abs/1706.03762'], ['http://localtest.me/', 'http://169.254.169.254.nip.io/latest/meta-data/']]) {
    const t = Date.now(), r = await readPages(urls);
    console.log(JSON.stringify({ ms: Date.now() - t, delivered: r.delivered, pages: r.body.pages.map(({ markdown, ...p }) => ({ ...p, start: markdown?.slice(0, 250), tables: (markdown?.match(/\| --- /g) || []).length })) }, null, 1));
  }
  process.exit(0);
}
for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.5.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1']) assert.equal(isPublic(ip), false, ip);
for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.equal(isPublic(ip), true, ip);
for (const u of ['file:///etc/passwd', 'ftp://a.com', 'http://localhost', 'http://127.0.0.1', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'https://a.com:8080/', 'https://u:p@a.com/', 'nope']) assert.ok(checkUrl(u).error, u);
assert.equal(parseUrls('https://a.com/x,y https://b.com').input.length, 2);
assert.ok(parseUrls(Array(6).fill('https://a.com').join(' ')).error);
assert.equal((await readPages(['http://localtest.me/'])).delivered, false, 'a public name that points inside is refused');

const robots = 'User-agent: other\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/open\nDisallow: /*.pdf$\n';
assert.equal(robotsAllows(robots, '/a'), true); assert.equal(robotsAllows(robots, '/private/x'), false);
assert.equal(robotsAllows(robots, '/private/open/1'), true); assert.equal(robotsAllows(robots, '/d/x.pdf'), false); assert.equal(robotsAllows(robots, '/d/x.pdf?a'), true);
assert.equal(robotsAllows('User-agent: LeandroCaladoWebRead\nDisallow: /\n\nUser-agent: *\nAllow: /', '/'), false);
assert.equal(robotsAllows('', '/'), true);

const p = toMarkdown(`<html lang="en"><head><title>T</title><meta name="author" content="A"></head><body><nav><a href="/m">Menu</a></nav><article><h1>Head</h1><p>${'Long readable sentence, with commas, for the extractor. '.repeat(12)}<a href="/rel">link</a> <a href="javascript:alert(1)">js</a></p><table><tr><th>a|b</th><th>c</th></tr><tr><td>1</td><td>2</td></tr></table><script>steal()</script></article></body></html>`, new URL('https://x.com/p/'));
assert.equal(p.title, 'T'); assert.equal(p.author, 'A');
assert.ok(p.markdown.includes('[link](https://x.com/rel)')); assert.ok(p.markdown.includes('| a\\|b | c |\n| --- | --- |\n| 1 | 2 |'), p.markdown);
const cells = toMarkdown(`<html><body><table><tr><td><table><tr><th>n</th></tr><tr><td><a href="/z">z</a></td></tr></table></td></tr></table><p>${'word '.repeat(60)}</p></body></html>`, new URL('https://x.com/')).markdown;
assert.ok(cells.includes('| [z](https://x.com/z) |'), cells);
assert.ok(!/steal|javascript:|Menu/.test(p.markdown));
for (const evil of ['<div>'.repeat(200000), '<b>x</b>'.repeat(100000), '<p>'.repeat(200000)]) { const t0 = Date.now(); assert.throws(() => toMarkdown(evil, new URL('https://x.com/')), /too complex/); assert.ok(Date.now() - t0 < 1000); }
for (const deep of ['<div>'.repeat(590), '<p>'.repeat(20000), '<td>'.repeat(20000), '<li>'.repeat(20000)]) { const t0 = Date.now(); try { toMarkdown(`${deep}text`, new URL('https://x.com/')); } catch { /* refused is fine */ } assert.ok(Date.now() - t0 < 8000, `${deep.slice(0, 5)} ${Date.now() - t0} ms`); console.log(deep.slice(0, 5), Date.now() - t0, 'ms'); }
// Each address gets 3 s to connect (Node's default is 250 ms, which reported slow sites as unreachable). Seen at socket creation,
// before any lookup, so no network is needed: .invalid names never resolve (RFC 6761).
for (const [agent, scheme] of [[http.globalAgent, 'http'], [https.globalAgent, 'https']]) {
  const orig = agent.createConnection, seen = [];
  agent.createConnection = function (o, cb) { seen.push(o.autoSelectFamilyAttemptTimeout); return orig.call(this, o, cb); };
  await get(new URL(`${scheme}://connect-timeout.invalid/`), Date.now() + 3000).catch(() => {});
  agent.createConnection = orig;
  assert.deepEqual(seen, [3000], `${scheme}: ${seen}`);
}
console.log('web-read: ok');
