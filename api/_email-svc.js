// GET /api/email-check, full price (US$0.01). Core in _email-check.js. Served by data.js through a rewrite in vercel.json.
import { paidGet } from './_sell.js';
import { parseEmails, checkEmails } from './_email-check.js';

export const EMAIL_DESCRIPTION = 'Email validation for up to 20 addresses in one call, from DNS only. GET ?email=someone@example.com. Per address: verdict (domain_ok, risky, undeliverable, unknown) with reasons, syntax, MX records, null MX, mail provider, SPF, DMARC, disposable domain, role account, free provider and common domain typos. No SMTP probe: it does not say whether the mailbox exists. US$0.01 per call, not per address, in USDC on Base. No key. If a lookup fails, no charge.';
export const EMAIL_PARAM = { type: 'string', description: 'One email address, or up to 20 separated by commas, e.g. someone@example.com. Send + as %2B' };
export const emailCheckApi = paidGet({
  service: 'email-check', name: 'Email Check', amount: '10000', description: EMAIL_DESCRIPTION, param: 'email', paramSchema: EMAIL_PARAM,
  tags: ['email', 'email-validation', 'email-verification', 'mx', 'disposable'], example: 'someone@example.com',
  exampleOut: {"results": [{}]},
  parse: parseEmails, run: (input) => checkEmails(input),
  ready: async () => { const { delivered, body } = await checkEmails(['postmaster@ecb.europa.eu']); return { probe_ok: delivered, probe_verdict: body.results[0].verdict }; },
});
export default { 'email-check': emailCheckApi };
