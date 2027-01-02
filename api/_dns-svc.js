// GET /api/dns-lookup, full price (US$0.02). Core in _dns.js. Served by data.js through a rewrite in vercel.json.
import { paidGet } from './_sell.js';
import { parseDomains, dnsLookup } from './_dns.js';

export const DNS_DESCRIPTION = 'DNS lookup for up to 10 domains in one call. GET ?domain=example.com,github.com. Per domain: A, AAAA, CNAME, MX, NS, TXT, SOA and CAA records, with SPF and DMARC picked out and the DMARC policy, also when it comes from a parent domain. A record that does not exist is an empty list; a lookup that failed is null with the reason, never mixed up. US$0.02 per call, not per domain, in USDC on Base. No WHOIS. No key. If a domain gets no answer, no charge.';
export const DNS_PARAM = { type: 'string', description: 'One domain, or up to 10 separated by commas, e.g. example.com or example.com,github.com' };
export const dnsLookupApi = paidGet({
  service: 'dns-lookup', name: 'DNS Lookup', amount: '20000', description: DNS_DESCRIPTION, param: 'domain', paramSchema: DNS_PARAM,
  tags: ['dns lookup', 'mx records', 'spf check', 'dmarc check', 'domain dns records'], example: 'example.com',
  // Real answer for example.com on 2026-12-31.
  exampleOut: {"paid": true, "count": 1, "results": [{"domain": "example.com", "exists": true, "records": {"A": ["104.20.23.154", "172.66.147.243"], "AAAA": ["2606:4700:10::6814:179a", "2606:4700:10::ac42:93f3"], "CNAME": [], "MX": [{"priority": 0, "exchange": "."}], "NS": ["elliott.ns.cloudflare.com", "hera.ns.cloudflare.com"], "TXT": ["_k2n1y4vw3qtb4skdx9e7dxt97qrmmq9", "v=spf1 -all"], "SOA": [{"nsname": "elliott.ns.cloudflare.com", "hostmaster": "dns.cloudflare.com", "serial": 2422151317, "refresh": 10000, "retry": 2400, "expire": 604800, "minttl": 1800}], "CAA": []}, "mail": {"mx_status": "null_mx", "spf": {"present": true, "record": "v=spf1 -all", "all": "fail"}, "dmarc": {"present": true, "record": "v=DMARC1;p=reject;sp=reject;adkim=s;aspf=s", "found_at": "_dmarc.example.com", "policy": "reject", "inherited": false}}, "complete": true, "errors": {}}], "checked_at": "2026-12-31T11:00:14.000Z"},
  parse: parseDomains, run: (input) => dnsLookup(input),
  ready: async () => { const { delivered, body } = await dnsLookup(['ecb.europa.eu']); return { probe_ok: delivered, probe_complete: body.results[0].complete, probe_errors: body.results[0].errors }; },
});
export default { 'dns-lookup': dnsLookupApi };
