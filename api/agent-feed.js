// x402 v2 agent-payable feed. Public payTo only; no private key/seed on seller side.
// Price: US$0.005/request (5000 USDC atomic, 6dp) = published US$5/1000 toll.
// Facilitator: public account-less 0xGasless (Base mainnet exact), fallback PayAI free allowance.
const PAY_TO = process.env.X402_PAY_TO || '0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7';
const USDC_BASE = '0x833589fCD6eDb6E08f4c7c32d4f71b54bdA02913';
const AMOUNT = process.env.X402_AMOUNT_ATOMIC || '5000';
const RESOURCE = 'https://leandrocaladoferreira.com/api/agent-feed';
const FACILITATORS = (process.env.X402_FACILITATOR_URLS || 'https://x402.0xgasless.com,https://facilitator.payai.network').split(',').map(s=>s.trim()).filter(Boolean);
const requirement = () => ({ scheme:'exact', network:'eip155:8453', asset:USDC_BASE, amount:AMOUNT, payTo:PAY_TO, maxTimeoutSeconds:300, extra:{name:'USD Coin', version:'2'} });
function challenge(res, error='Payment Required') {
  const body = { x402Version:2, error, resource:{url:RESOURCE, description:'Agent Signal + Trend Radar licensed feed, per request', mimeType:'application/json'}, accepts:[requirement()], pricing:'https://leandrocaladoferreira.com/licensing/agent-pricing.json', sample:'https://leandrocaladoferreira.com/licensing/sample.json' };
  res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify(body)).toString('base64'));
  res.status(402).json(body);
}
async function facilitator(path, payload, reqs) {
  let last;
  for (const base of FACILITATORS) {
    try {
      const r = await fetch(base+path, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({x402Version:2, paymentPayload:payload, paymentRequirements:reqs})});
      const j = await r.json().catch(()=>({}));
      if (r.ok) return {base, ...j};
      last = {base, status:r.status, ...j};
    } catch(e){ last={base,error:String(e)}; }
  }
  return last || {error:'no facilitator'};
}
export default async function handler(req,res){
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
    settlement=await facilitator('/settle',payload,reqs);
    if (!settlement.success) return challenge(res, settlement.errorReason||settlement.invalidReason||'Payment settlement failed');
    res.setHeader('PAYMENT-RESPONSE', Buffer.from(JSON.stringify(settlement)).toString('base64'));
  }
  let feed=null;
  try { const r=await fetch('https://leandrocaladoferreira.com/agent-signal/feed.json'); if(r.ok) feed=await r.json(); } catch {}
  res.status(200).json({paid:!licensed, settlement: settlement?{success:true,transaction:settlement.transaction,network:settlement.network,payer:settlement.payer,amount:AMOUNT,asset:USDC_BASE,payTo:PAY_TO}:null, feed, sample:'https://leandrocaladoferreira.com/licensing/sample.json', docs:'https://leandrocaladoferreira.com/licensing.html', rights:'Non-exclusive internal training/RAG/grounding/answer display with attribution. No raw-feed redistribution.'});
}
