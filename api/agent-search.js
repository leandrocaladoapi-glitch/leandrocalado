// x402 v2 agent-payable feed. Public payTo only; no private key/seed on seller side.
// Price: US$0.005/request (5000 USDC atomic, 6dp) = published US$5/1000 toll.
// 20/12 canary hardening: a facilitator's decided refusal (HTTP 200 with isValid:false /
// success:false) now falls through to the next facilitator instead of returning 402 to a
// paying robot; each facilitator call has a timeout; the feed is fetched before settlement;
// v1 payloads (X-PAYMENT, scheme/network at top level) are accepted and settled as v1.
import { PAY_TO, USDC_BASE, verifyPayment, settlePayment, logPaidCall, priceNow, pricedText, promoInfo, usdOf } from './_x402.js';
import { counted } from './_count.js';
import { latestFile } from './_agent-signal.js';
// Facilitator order, timeouts and fallback live in _x402.js.
const REGULAR = process.env.X402_AMOUNT_ATOMIC || '5000';
const AMOUNT_NOW = () => priceNow(REGULAR);
const RESOURCE = 'https://leandrocaladoferreira.com/api/agent-search';
const DESCRIPTION = 'Topic search for AI agents: GET ?q=words over about 180 tracked topics (AI tools, data tools, coins, stocks, apps, games). Returns up to 10 ranked matches, each with name, category, score and a link to its 28-day attention forecast, plus CISA KEV and OSV agent-package counts. This catalog only, not the open web. US$0.005 per call in USDC on Base via x402. No results, no charge.';
// The x402 Bazaar drops a serviceName over 32 characters or outside ASCII, and keeps only the first 5 tags.
const requirement = () => ({ scheme:'exact', network:'eip155:8453', asset:USDC_BASE, amount:AMOUNT_NOW(), payTo:PAY_TO, maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
const requirementV1 = () => ({ scheme:'exact', network:'base', maxAmountRequired:AMOUNT_NOW(), asset:USDC_BASE, payTo:PAY_TO, resource:RESOURCE, description:pricedText(DESCRIPTION, REGULAR), mimeType:'application/json', maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
function challenge(res, error='Payment Required', inputRequired) {
  const body = { x402Version:2, error, ...(promoInfo(REGULAR) ? { promo: promoInfo(REGULAR) } : {}), resource:{url:RESOURCE, description:pricedText(DESCRIPTION, REGULAR), serviceName:'Agent Topic Search', tags:['search','ai-agents','trends','forecast','ai-tools'], mimeType:'application/json'}, accepts:[requirement()], extensions:{bazaar:{"info": {"input": {"type": "http", "method": "GET", "queryParams": {"q": "databricks"}}, "output": {"type": "json", "example": {"paid": true, "feed": {"query": "databricks", "count": 1, "results": [{"title": "Databricks", "category": "Data and AI engineering", "url": "https://leandrocaladoferreira.com/trend-radar/databricks", "forecast": "https://leandrocaladoferreira.com/api/attention-forecast?item=databricks", "score": 1}]}}}}, "schema": {"type": "object", "properties": {"input": {"type": "object", "properties": {"type": {"type": "string"}, "method": {"type": "string"}, "queryParams": {"type": "object", "properties": {"q": {"type": "string", "description": "Search words, matched against topic names and categories"}}, "required": ["q"]}}, "required": ["type", "method"]}, "output": {"type": "object", "properties": {"type": {"type": "string"}, "example": {"type": "object"}}, "required": ["type", "example"]}}, "required": ["input", "output"]}}}, pricing:'https://leandrocaladoferreira.com/licensing/agent-pricing.json', sample:'https://leandrocaladoferreira.com/licensing/sample.json' };
  if (inputRequired) body.input_required = inputRequired;
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}

async function runSearch(q){
  const terms=q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const score=t=>terms.reduce((a,w)=>a+(t.toLowerCase().includes(w)?1:0),0);
  let items=[]; try{const r=await fetch('https://leandrocaladoferreira.com/api/attention-forecast?list=1',{signal:AbortSignal.timeout(8000)}); if(r.ok){const j=await r.json(); items=j.items||[];}}catch{}
  const results=items.map(i=>({title:i.name,category:i.category,url:'https://leandrocaladoferreira.com/trend-radar/'+i.item,forecast:'https://leandrocaladoferreira.com/api/attention-forecast?item='+i.item,score:score(i.name+' '+i.item+' '+i.category)})).filter(r=>r.score>0).sort((a,b)=>b.score-a.score).slice(0,10);
  const feed=(await latestFile()).file;
  return {available:items.length>0,query:q,count:results.length,results,agent_security:feed?{kev_total:feed.risk?.kev_total,agent_packages_osv:feed.risk?.agent_packages_osv}:null};
}

async function handler(req, res) {
  if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');res.status(405).json({error:'Method not allowed. Use GET with ?q=your+query; nothing was charged.',usage:'GET /api/agent-search?q=ai+agent'});return;}
  const q=String((req.query&&req.query.q)||'').trim();
  if(req.query&&req.query.list){res.status(200).json({free:true,service:'Agent Search',usage:'GET /api/agent-search?q=ai+agent',price_usd:usdOf(AMOUNT_NOW()),no_results:'not charged',sample_query:'ai agent'});return;}
  // No q and no payment is a price check (directories open the bare URL): show the 402 terms and what to add.
  // No q with a payment attached is refused as a free 400, before any facilitator is called.
  if(!q&&!req.x402Channel&&!req.headers['payment-signature']&&!req.headers['x-payment']) return challenge(res,'Payment Required. Add ?q=your+query; a call without q is refused and never charged',['q']);
  if(!q){res.status(400).json({error:'Missing q. Refused before payment, no charge.',charged:false,usage:'GET /api/agent-search?q=ai+agent',price_usd:usdOf(AMOUNT_NOW())});return;}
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
      reqs=requirement();
      const a=payload.accepted||{};
      if (a.scheme!=='exact' || a.network!==reqs.network || String(a.asset).toLowerCase()!==USDC_BASE.toLowerCase() || String(a.amount)!==AMOUNT_NOW() || String(a.payTo).toLowerCase()!==PAY_TO.toLowerCase()) return challenge(res,'Payment terms do not match current requirements');
    } else {
      reqs=requirementV1();
      const az=(payload.payload||{}).authorization||{};
      if (payload.scheme!=='exact' || payload.network!=='base' || String(az.to||'').toLowerCase()!==PAY_TO.toLowerCase() || String(az.value)!==AMOUNT_NOW()) return challenge(res,'Payment terms do not match current requirements');
    }
    const verify=await verifyPayment(payload,reqs,version);
    if (!verify.isValid) return challenge(res, verify.invalidReason||verify.errorReason||verify.error||'Payment verification failed');
    // Run the resource before settling (x402 authorization flow): never take the money
    // and then fail to deliver the product in the same response.
    const feed=await runSearch(q);
    if (!feed.available) { res.status(503).json({error:'Topic index temporarily unavailable. Nothing was charged.'}); return; }
    if (!feed.count) { res.status(200).json({paid:false, charged:false, message:'No results. Nothing was charged.', query:q, count:0, topics:'https://leandrocaladoferreira.com/api/attention-forecast?list=1'}); return; }
    settlement=await settlePayment(payload,reqs,version,verify.base);
    if (settlement.success) logPaidCall({ endpoint: '/api/agent-search', req, payload, settlement, amount: AMOUNT_NOW() });
    if (!settlement.success) return challenge(res, settlement.errorReason||settlement.invalidReason||settlement.error||'Payment settlement failed');
    const receipt={success:true,transaction:settlement.transaction||settlement.txHash||null,network:settlement.network||reqs.network,payer:settlement.payer||null,amount:AMOUNT_NOW(),asset:USDC_BASE,payTo:PAY_TO};
    res.setHeader(version===1?'X-PAYMENT-RESPONSE':'PAYMENT-RESPONSE', Buffer.from(JSON.stringify(receipt)).toString('base64'));
    res.status(200).json({paid:true, settlement:receipt, feed, sample:'https://leandrocaladoferreira.com/licensing/sample.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
    return;
  }
  const feed=await runSearch(q);
  res.status(200).json({paid:false, settlement:null, feed, sample:'https://leandrocaladoferreira.com/licensing/sample.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
}

export default counted('agent-search', handler);
