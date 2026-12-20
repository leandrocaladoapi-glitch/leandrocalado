// x402 v2 agent-payable feed. Public payTo only; no private key/seed on seller side.
// Price: US$0.005/request (5000 USDC atomic, 6dp) = published US$5/1000 toll.
// Facilitator: Coinbase CDP first when CDP_API_KEY_ID/CDP_API_KEY_SECRET exist (settlements there get indexed in the x402 Bazaar / Agentic.Market),
// then PayAI (account-less; its /discovery/resources catalog indexes settled payments), then 0xGasless. Settle always goes to the facilitator that verified.
import { generateJwt } from '@coinbase/cdp-sdk/auth';
const CDP_HOST = 'api.cdp.coinbase.com';
const CDP_BASE = `https://${CDP_HOST}/platform/v2/x402`;
// Accept the names Coinbase has used over time (CDP_API_KEY_ID/SECRET, CDP_API_KEY_NAME/PRIVATE_KEY, COINBASE_*).
const pick = (...names) => { for (const n of names) if (process.env[n]) return process.env[n]; return ''; };
const CDP_ID = pick('CDP_API_KEY_ID','CDP_API_KEY_NAME','COINBASE_API_KEY_ID','COINBASE_API_KEY_NAME','CDP_KEY_ID','CDP_API_KEY');
const CDP_SECRET = pick('CDP_API_KEY_SECRET','CDP_API_KEY_PRIVATE_KEY','COINBASE_API_KEY_SECRET','COINBASE_API_PRIVATE_KEY','CDP_KEY_SECRET','CDP_PRIVATE_KEY','CDP_SECRET');
const CDP_ON = Boolean(CDP_ID && CDP_SECRET);
const PAY_TO = process.env.X402_PAY_TO || '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7';
const USDC_BASE = '0x833589fCD6eDb6E08f4c7c32d4f71b54bdA02913';
const AMOUNT = process.env.X402_AMOUNT_ATOMIC || '5000';
const RESOURCE = 'https://leandrocaladoferreira.com/api/agent-feed';
const FACILITATORS = [...(CDP_ON ? [CDP_BASE] : []), ...(process.env.X402_FACILITATOR_URLS || 'https://facilitator.payai.network,https://x402.0xgasless.com').split(',').map(s=>s.trim()).filter(Boolean)];
async function headersFor(base, path) {
  const h = {'content-type':'application/json'};
  if (base === CDP_BASE) {
    const jwt = await generateJwt({ apiKeyId: CDP_ID, apiKeySecret: CDP_SECRET.replace(/\\n/g, '\n'), requestMethod: 'POST', requestHost: CDP_HOST, requestPath: `/platform/v2/x402${path}`, expiresIn: 120 });
    h.authorization = `Bearer ${jwt}`;
  }
  return h;
}
const requirement = () => ({ scheme:'exact', network:'eip155:8453', asset:USDC_BASE, amount:AMOUNT, payTo:PAY_TO, maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
function challenge(res, error='Payment Required') {
  const body = { x402Version:2, error, resource:{url:RESOURCE, description:'Daily cross-signal data feed for AI agents: CISA KEV exploited vulnerabilities, OSV advisories for agent packages (langchain, transformers, mcp), arXiv agent papers, Hugging Face momentum and Trend Radar attention forecasts for 180+ topics. JSON, updated daily, US$0.005 per call in USDC on Base.', serviceName:'Agent Signal Feed', tags:['data','security','cve','kev','osv','arxiv','ai-agents','trend-forecast','mcp'], mimeType:'application/json'}, accepts:[requirement()], extensions:{bazaar:{"info": {"input": {"type": "http", "method": "GET"}, "output": {"type": "json", "example": {"paid": true, "feed": {"feed": "agent-signal-feed", "risk": {"kev_total": 1861, "agent_packages_osv": [{"package": "mcp", "advisories": 17}]}, "research": {"hf_own_downloads_total": 1074}, "attention": {"quality": {"median_error_pct": 9.4}}}}}}, "schema": {"type": "object", "properties": {"input": {"type": "object", "properties": {"type": {"type": "string"}, "method": {"type": "string"}}, "required": ["type", "method"]}, "output": {"type": "object", "properties": {"type": {"type": "string"}, "example": {"type": "object"}}, "required": ["type", "example"]}}, "required": ["input", "output"]}}}, pricing:'https://leandrocaladoferreira.com/licensing/agent-pricing.json', sample:'https://leandrocaladoferreira.com/licensing/sample.json' };
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}
async function facilitator(path, payload, reqs, only) {
  let last;
  for (const base of (only ? [only] : FACILITATORS)) {
    try {
      const r = await fetch(base+path, {method:'POST', headers: await headersFor(base, path), body:JSON.stringify({x402Version:2, paymentPayload:payload, paymentRequirements:reqs})});
      const j = await r.json().catch(()=>({}));
      if (r.ok) return {base, ...j};
      last = {base, status:r.status, ...j};
    } catch(e){ last={base,error:String(e)}; }
  }
  return last || {error:'no facilitator'};
}
async function health(res){
  // Public health check: says whether the Coinbase facilitator is configured and accepts our key. Never returns secrets.
  let cdpAuthOk = null;
  if (CDP_ON) {
    try {
      const jwt = await generateJwt({ apiKeyId: CDP_ID, apiKeySecret: CDP_SECRET.replace(/\\n/g, '\n'), requestMethod: 'GET', requestHost: CDP_HOST, requestPath: '/platform/v2/x402/supported', expiresIn: 120 });
      const r = await fetch(`${CDP_BASE}/supported`, { headers: { authorization: `Bearer ${jwt}` } });
      cdpAuthOk = r.ok;
    } catch { cdpAuthOk = false; }
  }
  // Names only (never values) of env vars that look like Coinbase/x402 settings, to diagnose naming mistakes.
  const envNames = Object.keys(process.env).filter(k => /CDP|COINBASE|X402/i.test(k)).sort();
  res.status(200).json({ service:'agent-feed', payTo:PAY_TO, facilitators:FACILITATORS.map(u=>new URL(u).host), cdpConfigured:CDP_ON, cdpAuthOk, envNames, vercelEnv: process.env.VERCEL_ENV || null });
}
export default async function handler(req,res){
  if (String(req.url||'').includes('health=1')) return health(res);
  const keys=(process.env.AGENT_FEED_KEYS||'').split(',').map(s=>s.trim()).filter(Boolean);
  const auth=req.headers.authorization||'';
  const licensed = keys.length && keys.some(k=>auth===`Bearer ${k}`);
  const header = req.headers['payment-signature'] || req.headers['x-payment'];
  if (!licensed && !header) return challenge(res);
  let settlement=null;
  if (!licensed) {
    let payload;
    try { payload=JSON.parse(Buffer.from(String(header),'base64').toString('utf8')); } catch { return challenge(res,'Invalid payment header encoding'); }
    const reqs=requirement();
    // Reject mismatched accepted terms before facilitator call
    const a=payload.accepted||{};
    if (payload.x402Version!==2 || a.scheme!=='exact' || a.network!==reqs.network || String(a.asset).toLowerCase()!==USDC_BASE.toLowerCase() || String(a.amount)!==AMOUNT || String(a.payTo).toLowerCase()!==PAY_TO.toLowerCase()) return challenge(res,'Payment terms do not match current requirements');
    const verify=await facilitator('/verify',payload,reqs);
    if (!verify.isValid) return challenge(res, verify.invalidReason||verify.errorReason||'Payment verification failed');
    settlement=await facilitator('/settle',payload,reqs,verify.base);
    if (!settlement.success) return challenge(res, settlement.errorReason||settlement.invalidReason||'Payment settlement failed');
    res.setHeader('PAYMENT-RESPONSE', Buffer.from(JSON.stringify(settlement)).toString('base64'));
  }
  let feed=null;
  try { const r=await fetch('https://leandrocaladoferreira.com/agent-signal/feed.json'); if(r.ok) feed=await r.json(); } catch {}
  res.status(200).json({paid:!licensed, settlement: settlement?{success:true,transaction:settlement.transaction,network:settlement.network,payer:settlement.payer,amount:AMOUNT,asset:USDC_BASE,payTo:PAY_TO}:null, feed, sample:'https://leandrocaladoferreira.com/licensing/sample.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
}
