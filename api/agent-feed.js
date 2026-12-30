// x402 v2 agent-payable feed. Public payTo only; no private key/seed on seller side.
// Price: US$0.005/request (5000 USDC atomic, 6dp) = published US$5/1000 toll.
// 20/12 canary hardening: a facilitator's decided refusal (HTTP 200 with isValid:false /
// success:false) now falls through to the next facilitator instead of returning 402 to a
// paying robot; each facilitator call has a timeout; the feed is fetched before settlement;
// v1 payloads (X-PAYMENT, scheme/network at top level) are accepted and settled as v1.
import { PAY_TO, USDC_BASE, verifyPayment, settlePayment, health, logPaidCall, priceNow, pricedText, promoInfo, usdOf, acceptsFor, matchAccepted } from './_x402.js';
import { counted } from './_count.js';
import { latestFile, freshness, feedToday, paidFeed, STALE_HOURS } from './_agent-signal.js';
// Facilitator order, timeouts and fallback live in _x402.js.
const REGULAR = process.env.X402_AMOUNT_ATOMIC || '5000';
const AMOUNT_NOW = () => priceNow(REGULAR);
const RESOURCE = 'https://leandrocaladoferreira.com/api/agent-feed';
const requirement = () => ({ scheme:'exact', network:'eip155:8453', asset:USDC_BASE, amount:AMOUNT_NOW(), payTo:PAY_TO, maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
const requirementV1 = () => ({ scheme:'exact', network:'base', maxAmountRequired:AMOUNT_NOW(), asset:USDC_BASE, payTo:PAY_TO, resource:RESOURCE, description:pricedText(DESCRIPTION, REGULAR), mimeType:'application/json', maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
// Coinbase refuses to verify or settle when this passes 500 characters, and only sales it settles enter the Bazaar.
const DESCRIPTION = 'Daily JSON for agents that watch security and AI tooling: the 15 newest CISA KEV entries (CVE, vendor, product, due date), OSV advisory IDs for 8 agent packages (langchain, llama-index, openai, anthropic, mcp, transformers and others), up to 10 new arXiv agent papers and a 28-day attention forecast for about 180 topics. Free sample, 3 rows per list: https://leandrocaladoferreira.com/agent-signal/feed.json. US$0.005 per call in USDC on Base.';
async function challenge(res, error='Payment Required') {
  const today = feedToday((await latestFile()).file);
  const body = { x402Version:2, error, ...(promoInfo(REGULAR) ? { promo: promoInfo(REGULAR) } : {}), resource:{url:RESOURCE, description:pricedText(DESCRIPTION, REGULAR), serviceName:'Agent Signal Feed', tags:['security','cve','ai-agents','arxiv','data-feed'], mimeType:'application/json'}, accepts:await acceptsFor(AMOUNT_NOW()), extensions:{bazaar:{"info": {"input": {"type": "http", "method": "GET"}, "output": {"type": "json", "example": {"paid": true, "feed": {"feed": "agent-signal-feed", "generated_at": "2026-12-25T11:55:20Z", "risk": {"kev_total": 1867, "kev_recent": [{"cve": "CVE-2026-156442", "vendor": "Quantum", "product": "CatDV", "date_added": "2026-12-23", "due": "2026-12-26"}], "agent_packages_osv": [{"ecosystem": "PyPI", "package": "mcp", "advisory_count": 17, "lookup_ok": true}]}, "research": {"arxiv_recent": [{"title": "RSIBench: Can AI Agents Improve Their Own Harnesses?", "id": "http://arxiv.org/abs/2612.41450v1", "published": "2026-12-24T18:59:37Z"}]}, "attention": {"count": 178, "topics": [{"item": "chatgpt", "change": -0.0911, "signal": "steady"}]}}}}}, "schema": {"type": "object", "properties": {"input": {"type": "object", "properties": {"type": {"type": "string"}, "method": {"type": "string"}}, "required": ["type", "method"]}, "output": {"type": "object", "properties": {"type": {"type": "string"}, "example": {"type": "object"}}, "required": ["type", "example"]}}, "required": ["input", "output"]}}}, pricing:'https://leandrocaladoferreira.com/licensing/agent-pricing.json', sample:'https://leandrocaladoferreira.com/agent-signal/feed.json', docs:'https://leandrocaladoferreira.com/agents#agent-feed', clients:{python:'https://leandrocaladoferreira.com/agents/feed_client.py', typescript:'https://leandrocaladoferreira.com/agents/feed-client.ts', mcp:'https://leandrocaladoferreira.com/api/mcp'}, ...(today ? { today } : {}) };
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}
async function handler(req, res) {
  if (/[?&]health=1(&|$)/.test(String(req.url||''))) {
    const { file, source } = await latestFile();
    const age = freshness(file);
    return health(res,'agent-feed',{feedGeneratedAt:file?.generated_at||null,feedSource:source,feedAgeHours:age?.age_hours??null,feedStale:age?age.stale:true,...(!age||age.stale?{warning:`Daily feed file is missing or older than ${STALE_HOURS} h`}:{}),topicsReady:(await paidFeed())?.attention.count||0});
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');res.status(405).json({error:'Method not allowed. Use GET; nothing was charged.',usage:'GET /api/agent-feed'});return;}
  const keys=(process.env.AGENT_FEED_KEYS||'').split(',').map(s=>s.trim()).filter(Boolean);
  const auth=req.headers.authorization||'';
  const licensed = keys.length && keys.some(k=>auth===`Bearer ${k}`);
  const header = req.headers['payment-signature'] || req.headers['x-payment'];
  if (!licensed && !header) return challenge(res);
  let settlement=null;
  if (!licensed) {
    let payload;
    try { payload=JSON.parse(Buffer.from(String(header),'base64').toString('utf8')); } catch { return challenge(res,'Invalid payment header encoding'); }
    const version = payload.x402Version===1 ? 1 : 2;
    let reqs;
    if (version===2) {
      reqs=matchAccepted(payload.accepted, await acceptsFor(AMOUNT_NOW()));
      const a=payload.accepted||{};
      if (!reqs) return challenge(res,'Payment terms do not match current requirements');
    } else {
      reqs=requirementV1();
      const az=(payload.payload||{}).authorization||{};
      if (payload.scheme!=='exact' || payload.network!=='base' || String(az.to||'').toLowerCase()!==PAY_TO.toLowerCase() || String(az.value)!==AMOUNT_NOW()) return challenge(res,'Payment terms do not match current requirements');
    }
    const verify=await verifyPayment(payload,reqs,version);
    if (!verify.isValid) return challenge(res, verify.invalidReason||verify.errorReason||verify.error||'Payment verification failed');
    // Run the resource before settling (x402 authorization flow): never take the money
    // and then fail to deliver the product in the same response.
    const feed=await paidFeed();
    if (!feed) { res.status(503).json({error:'Feed temporarily unavailable. Nothing was charged.'}); return; }
    settlement=await settlePayment(payload,reqs,version,verify.base);
    if (settlement.success) logPaidCall({ endpoint: '/api/agent-feed', req, payload, settlement, amount: AMOUNT_NOW() });
    if (!settlement.success) return challenge(res, settlement.errorReason||settlement.invalidReason||settlement.error||'Payment settlement failed');
    const receipt={success:true,transaction:settlement.transaction||settlement.txHash||null,network:settlement.network||reqs.network,payer:settlement.payer||null,amount:AMOUNT_NOW(),asset:reqs.asset,payTo:reqs.payTo};
    res.setHeader(version===1?'X-PAYMENT-RESPONSE':'PAYMENT-RESPONSE', Buffer.from(JSON.stringify(receipt)).toString('base64'));
    res.status(200).json({paid:true, settlement:receipt, feed, sample:'https://leandrocaladoferreira.com/agent-signal/feed.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
    return;
  }
  const feed=await paidFeed();
  res.status(200).json({paid:false, settlement:null, feed, sample:'https://leandrocaladoferreira.com/agent-signal/feed.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
}

export default counted('agent-feed', handler);
