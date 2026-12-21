// x402 v2 agent-payable feed. Public payTo only; no private key/seed on seller side.
// Price: US$0.005/request (5000 USDC atomic, 6dp) = published US$5/1000 toll.
// Facilitator: PayAI first (account-less, Base mainnet; its /discovery/resources catalog indexes settled payments), 0xGasless as fallback.
// 20/12 canary hardening: a facilitator's decided refusal (HTTP 200 with isValid:false /
// success:false) now falls through to the next facilitator instead of returning 402 to a
// paying robot; each facilitator call has a timeout; the feed is fetched before settlement;
// v1 payloads (X-PAYMENT, scheme/network at top level) are accepted and settled as v1.
const PAY_TO = process.env.X402_PAY_TO || '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7';
const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const AMOUNT = process.env.X402_AMOUNT_ATOMIC || '5000';
const RESOURCE = 'https://leandrocaladoferreira.com/api/agent-search';
const FACILITATORS = (process.env.X402_FACILITATOR_URLS || 'https://facilitator.payai.network,https://x402.0xgasless.com').split(',').map(s=>s.trim()).filter(Boolean);
const requirement = () => ({ scheme:'exact', network:'eip155:8453', asset:USDC_BASE, amount:AMOUNT, payTo:PAY_TO, maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
const requirementV1 = () => ({ scheme:'exact', network:'base', maxAmountRequired:AMOUNT, asset:USDC_BASE, payTo:PAY_TO, resource:RESOURCE, description:'Search API for AI agents: ranked JSON search over 180+ tracked topics (AI tools, data engineering, crypto, stocks, apps) with 28-day attention forecast signal, plus agent-security data (CISA KEV, OSV). GET ?q=your+query, US$0.005 per call in USDC on Base, no account or API key.', mimeType:'application/json', maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
function challenge(res, error='Payment Required') {
  const body = { x402Version:2, error, resource:{url:RESOURCE, description:'Search API for AI agents: ranked JSON search over 180+ tracked topics (AI tools, data engineering, crypto, stocks, apps) with 28-day attention forecast signal, plus agent-security data (CISA KEV, OSV). GET ?q=your+query, US$0.005 per call in USDC on Base, no account or API key.', serviceName:'Agent Search — topics, forecasts, agent security', tags:['search','web-search','data','forecast','trends','security','ai-agents','mcp'], mimeType:'application/json'}, accepts:[requirement()], extensions:{bazaar:{"info": {"input": {"type": "http", "method": "GET"}, "output": {"type": "json", "example": {"paid": true, "feed": {"feed": "agent-signal-feed", "risk": {"kev_total": 1861, "agent_packages_osv": [{"package": "mcp", "advisories": 17}]}, "research": {"hf_own_downloads_total": 1074}, "attention": {"quality": {"median_error_pct": 9.4}}}}}}, "schema": {"type": "object", "properties": {"input": {"type": "object", "properties": {"type": {"type": "string"}, "method": {"type": "string"}}, "required": ["type", "method"]}, "output": {"type": "object", "properties": {"type": {"type": "string"}, "example": {"type": "object"}}, "required": ["type", "example"]}}, "required": ["input", "output"]}}}, pricing:'https://leandrocaladoferreira.com/licensing/agent-pricing.json', sample:'https://leandrocaladoferreira.com/licensing/sample.json' };
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}
// ok(result) decides whether a facilitator's answer is final-success; a decided refusal
// (200 + isValid:false/success:false) is NOT final: try the next facilitator, because the
// signed authorization is portable and a paying robot may only attempt once per day.
async function facilitator(path, payload, reqs, version, ok) {
  let last;
  for (const base of FACILITATORS) {
    try {
      const r = await fetch(base+path, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({x402Version:version, paymentPayload:payload, paymentRequirements:reqs}), signal:AbortSignal.timeout(8000)});
      const j = await r.json().catch(()=>({}));
      if (r.ok && ok(j)) return {base, ...j};
      last = {base, status:r.status, ...j};
    } catch(e){ last={base,error:String(e)}; }
  }
  return last || {error:'no facilitator'};
}

async function runSearch(q){
  const terms=q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const score=t=>terms.reduce((a,w)=>a+(t.toLowerCase().includes(w)?1:0),0);
  let items=[]; try{const r=await fetch('https://leandrocaladoferreira.com/api/attention-forecast?list=1',{signal:AbortSignal.timeout(8000)}); if(r.ok){const j=await r.json(); items=j.items||[];}}catch{}
  const results=items.map(i=>({title:i.name,category:i.category,url:'https://leandrocaladoferreira.com/trend-radar/'+i.item,forecast:'https://leandrocaladoferreira.com/api/attention-forecast?item='+i.item,score:score(i.name+' '+i.item+' '+i.category)})).filter(r=>r.score>0).sort((a,b)=>b.score-a.score).slice(0,10);
  let feed=null; try{const r=await fetch('https://leandrocaladoferreira.com/agent-signal/feed.json',{signal:AbortSignal.timeout(8000)}); if(r.ok) feed=await r.json();}catch{}
  return {query:q,count:results.length,results,agent_security:feed?{kev_total:feed.risk?.kev_total,agent_packages_osv:feed.risk?.agent_packages_osv}:null};
}

export default async function handler(req,res){
  const q=String((req.query&&req.query.q)||'').trim();
  if(req.query&&req.query.list){res.status(200).json({free:true,service:'Agent Search',usage:'GET /api/agent-search?q=ai+agent',price_usd:'0.005',sample_query:'ai agent'});return;}
  if(!q && !(req.headers['payment-signature']||req.headers['x-payment'])) return challenge(res,'Payment Required — add ?q=your+query');
  if(!q){res.status(400).json({error:'Missing q. Refused before settlement, no charge.',usage:'GET /api/agent-search?q=ai+agent'});return;}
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
      if (a.scheme!=='exact' || a.network!==reqs.network || String(a.asset).toLowerCase()!==USDC_BASE.toLowerCase() || String(a.amount)!==AMOUNT || String(a.payTo).toLowerCase()!==PAY_TO.toLowerCase()) return challenge(res,'Payment terms do not match current requirements');
    } else {
      reqs=requirementV1();
      const az=(payload.payload||{}).authorization||{};
      if (payload.scheme!=='exact' || payload.network!=='base' || String(az.to||'').toLowerCase()!==PAY_TO.toLowerCase() || String(az.value)!==AMOUNT) return challenge(res,'Payment terms do not match current requirements');
    }
    const verify=await facilitator('/verify',payload,reqs,version,j=>j.isValid===true);
    if (!verify.isValid) return challenge(res, verify.invalidReason||verify.errorReason||verify.error||'Payment verification failed');
    // Run the resource before settling (x402 authorization flow): never take the money
    // and then fail to deliver the product in the same response.
    const feed=await runSearch(q);
    settlement=await facilitator('/settle',payload,reqs,version,j=>j.success===true);
    if (!settlement.success) return challenge(res, settlement.errorReason||settlement.invalidReason||settlement.error||'Payment settlement failed');
    const receipt={success:true,transaction:settlement.transaction||settlement.txHash||null,network:settlement.network||reqs.network,payer:settlement.payer||null,amount:AMOUNT,asset:USDC_BASE,payTo:PAY_TO};
    res.setHeader(version===1?'X-PAYMENT-RESPONSE':'PAYMENT-RESPONSE', Buffer.from(JSON.stringify(receipt)).toString('base64'));
    res.status(200).json({paid:true, settlement:receipt, feed, sample:'https://leandrocaladoferreira.com/licensing/sample.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
    return;
  }
  const feed=await runSearch(q);
  res.status(200).json({paid:false, settlement:null, feed, sample:'https://leandrocaladoferreira.com/licensing/sample.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
}
