// node scripts/email-check/real.mjs — labeled addresses on real domains, over live DNS. Needs open DNS. Sends no mail and
// contacts no mail server. The labels are what we expected before the first run; the local parts are made up.
import { checkEmails } from '../../api/_email-check.js';

const CASES = {
  domain_ok: ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'proton.me', 'mail.com', 'email.com', 'github.com', 'python.org', 'debian.org', 'kernel.org', 'usp.br', 'ecb.europa.eu', 'bbc.co.uk', 'stripe.com', 'mozilla.org', 'cloudflare.com', 'wikimedia.org', 'apache.org', 'ietf.org'].map((d) => `x7f3a9c1e@${d}`),
  risky: ['mailinator.com', 'yopmail.com', 'guerrillamail.com', '10minutemail.com', 'sharklasers.com', 'temp-mail.org', 'trashmail.com', 'maildrop.cc'].map((d) => `x7f3a9c1e@${d}`),
  undeliverable: ['x@example.com', 'x@example.org', 'x@no-such-name-7f3a9c1e.com', 'x@no-such-name-7f3a9c1e.com.br', 'x@no-such-host-7f3a9c1e.github.com', 'x@company.invalid', 'x@server.test', 'plainaddress', 'a..b@gmail.com', '.a@gmail.com', 'a@b@gmail.com', 'a@gmail', `${'a'.repeat(65)}@gmail.com`, 'a@-gmail.com'],
  unknown: ['"two words"@gmail.com', 'a@[192.0.2.1]'],
};
const all = Object.entries(CASES).flatMap(([label, l]) => l.map((email) => ({ email, label }))), out = [], ms = [];
// Batches go straight to the core, so the ones with a quoted space skip the query-string parser.
for (let i = 0; i < all.length; i += 11) { const t = Date.now(); const { body } = await checkEmails(all.slice(i, i + 11).map((c) => c.email)); ms.push(Date.now() - t); out.push(...body.results); }
let same = 0;
all.forEach((c, i) => { const r = out[i]; if (r.verdict === c.label) same++; console.log(r.verdict === c.label ? 'SAME ' : 'DIFF ', c.label.padEnd(13), r.verdict.padEnd(13), c.email.slice(0, 48).padEnd(48), r.reasons.join(','), r.mail?.provider || '', JSON.stringify(r.errors || '')); });
console.log(JSON.stringify({ when: new Date().toISOString(), node: process.version, cases: all.length, same, ms_per_call: ms }));
const typos = ['gmial.com', 'gamil.com', 'gnail.com', 'hotmial.com', 'outlok.com', 'yaho.com', 'gmail.co', 'yahoo.co', 'outlook.co', 'icloud.co', 'gmail.cm', 'yahoo.cm'].map((d) => `x@${d}`);
for (const r of (await checkEmails(typos)).body.results) console.log('TYPO', r.email, r.verdict, r.reasons.join(','), r.did_you_mean);
console.log('SAMPLE', JSON.stringify((await checkEmails(['someone@example.com'])).body));
