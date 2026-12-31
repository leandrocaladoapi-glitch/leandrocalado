// GET /api/dns-lookup, full price (US$0.02). Core in _dns.js. Served by data.js through a rewrite in vercel.json.
import { paidGet } from './_sell.js';
import { parseDomains, dnsLookup } from './_dns.js';

export const DNS_DESCRIPTION = 'DNS lookup for up to 10 domains in one call. GET ?domain=example.com,github.com. Per domain: A, AAAA, CNAME, MX, NS, TXT, SOA and CAA records, with SPF and DMARC picked out and the DMARC policy, also when it comes from a parent domain. A record that does not exist is an empty list; a lookup that failed is null with the reason, never mixed up. US$0.02 per call, not per domain, in USDC on Base. No WHOIS. No key. If a domain gets no answer, no charge.';
export const DNS_PARAM = { type: 'string', description: 'One domain, or up to 10 separated by commas, e.g. example.com or example.com,github.com' };
export const dnsLookupApi = paidGet({
  service: 'dns-lookup', name: 'DNS Lookup', amount: '20000', description: DNS_DESCRIPTION, param: 'domain', paramSchema: DNS_PARAM,
  tags: ['dns', 'mx', 'spf', 'dmarc', 'domain'], example: 'example.com',
  exampleOut: /*EX*/{},
  parse: parseDomains, run: (input) => dnsLookup(input),
  ready: async () => { const { delivered, body } = await dnsLookup(['ecb.europa.eu']); return { probe_ok: delivered, probe_complete: body.results[0].complete, probe_errors: body.results[0].errors }; },
});
export default { 'dns-lookup': dnsLookupApi };
