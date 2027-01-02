// GET /api/email-check, full price (US$0.01). Core in _email-check.js. Served by data.js through a rewrite in vercel.json.
import { paidGet } from './_sell.js';
import { parseEmails, checkEmails } from './_email-check.js';

export const EMAIL_DESCRIPTION = 'Email validation for up to 20 addresses in one call, from DNS only. GET ?email=someone@example.com. Per address: verdict (domain_ok, risky, undeliverable, unknown) with reasons, syntax, MX records, null MX, mail provider, SPF, DMARC, disposable domain, role account, free provider and common domain typos. No SMTP probe: it does not say whether the mailbox exists. US$0.01 per call, not per address, in USDC on Base. No key. If a lookup fails, no charge.';
export const EMAIL_PARAM = { type: 'string', description: 'One email address, or up to 20 separated by commas, e.g. someone@example.com. Send + as %2B' };
export const emailCheckApi = paidGet({
  service: 'email-check', name: 'Email Check', amount: '10000', description: EMAIL_DESCRIPTION, param: 'email', paramSchema: EMAIL_PARAM,
  tags: ['email validation', 'verify email address', 'mx check', 'disposable email check', 'bulk email check'], example: 'someone@example.com',
  // Real answer for someone@example.com on 2027-01-01.
  exampleOut: {"paid": true, "count": 1, "mailbox_checked": false, "summary": {"domain_ok": 0, "risky": 0, "undeliverable": 1, "unknown": 0}, "results": [{"email": "someone@example.com", "verdict": "undeliverable", "reasons": ["domain_says_it_takes_no_mail"], "syntax_valid": true, "domain": "example.com", "domain_accepts_mail": false, "disposable": false, "role_account": false, "free_provider": false, "mail": {"mx_status": "null_mx", "mx": [{"priority": 0, "exchange": "."}], "provider": null, "spf": {"present": true, "record": "v=spf1 -all", "all": "fail"}, "dmarc": {"present": true, "record": "v=DMARC1;p=reject;sp=reject;adkim=s;aspf=s", "found_at": "_dmarc.example.com", "policy": "reject", "inherited": false}}}], "disposable_list_date": "2027-01-01", "checked_at": "2027-01-01T10:53:55.940Z"},
  parse: parseEmails, run: (input) => checkEmails(input),
  ready: async () => { const { delivered, body } = await checkEmails(['postmaster@ecb.europa.eu']); return { probe_ok: delivered, probe_verdict: body.results[0].verdict }; },
});
export default { 'email-check': emailCheckApi };
