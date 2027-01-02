// GET /api/token-risk?token=0x...&chain=base — public on-chain facts about one ERC-20 token on Base. Core in _token-risk.js.
// Full price (US$0.02), outside the launch offer. Served by data.js through a rewrite in vercel.json.
import { paidGet } from './_sell.js';
import { parseToken, parseChain, tokenRisk } from './_token-risk.js';

export const DESCRIPTION = 'Token risk facts for one ERC-20 token on Base, read live from public on-chain data. GET ?token=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913. Returns name, symbol, supply, holders, verified source, upgradeable proxy, owner() state, contract age, mint, pause, blacklist, fee and limit functions in the ABI, top 10 holder share, and flag codes with evidence. Facts, not advice. US$0.02 per call in USDC on Base.';
export const PARAM = { type: 'string', description: 'One ERC-20 contract address on Base: 0x followed by 40 hex characters. Optional chain=base (the only chain in this version)' };
const paid = paidGet({
  service: 'token-risk', name: 'Token Risk', amount: '20000', description: DESCRIPTION, param: 'token', paramSchema: PARAM,
  tags: ['token security check', 'erc20 risk', 'base token', 'contract check', 'token due diligence'], example: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  // Real answer for USDC on Base from the recorded explorer responses in scripts/token-risk (2026-12-30), top 10 cut to 2.
  exampleOut: {"paid":true,"chain":"base","network":"eip155:8453","token":"0x833589fcd6edb6e08f4c7c32d4f71b54bda02913","name":"USDC","symbol":"USDC","decimals":6,"total_supply":"4225084999051317","holders_count":16455369,"contract":{"verified":true,"name":"FiatTokenProxy","verified_at":"2023-08-21T16:57:38.826228Z","proxy":{"type":"eip1967_oz","implementation":"0x2ce6311ddae708829bc0784c967b7d77d19fd779","implementation_verified":true,"admin":null},"owner":"0x3abd6f64a422225e61e435bae41db12096106df7","owner_state":"active","created_at":"2023-08-18T18:36:29.000000Z","age_days":1229,"creator":"0x6aaff8af0ae8017725312c388ba3745dfe91185b"},"functions":{"mint":["configureMinter","mint","updateMasterMinter"],"pause":["pause","unpause","updatePauser"],"blacklist":["blacklist","unBlacklist","updateBlacklister"],"fee":[],"limits":[],"trading_switch":[],"upgrade":["changeAdmin","upgradeTo","upgradeToAndCall"],"ownership":["transferOwnership"]},"holders":{"top10_pct":24.7106,"top10_contracts":1,"burned_pct_in_top50":0,"top10":[{"address":"0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb","pct":3.9715,"is_contract":true,"label":"Morpho Markets Router"},{"address":"0xb026ba5501c9fcdb5b4b746c37e349cd61b81b22","pct":3.7563,"is_contract":false}]},"flags":[{"code":"upgradeable_proxy","evidence":"Proxy type eip1967_oz; implementation 0x2ce6311ddae708829bc0784c967b7d77d19fd779. The code can be replaced"},{"code":"owner_active","evidence":"owner() returns 0x3abd6f64a422225e61e435bae41db12096106df7"},{"code":"owner_can_mint","evidence":"configureMinter, mint, updateMasterMinter in the verified ABI; owner 0x3abd6f64a422225e61e435bae41db12096106df7"},{"code":"pause_function","evidence":"pause, unpause, updatePauser in the verified ABI"},{"code":"blacklist_function","evidence":"blacklist, unBlacklist, updateBlacklister in the verified ABI"}],"flag_codes":["upgradeable_proxy","owner_active","owner_can_mint","pause_function","blacklist_function"],"sources":["https://base.blockscout.com/token/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913","https://base.blockscout.com/address/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913?tab=contract","https://mainnet.base.org (eth_call owner(), eth_getStorageAt EIP-1967 admin slot)"],"checked_at":"2026-12-30T12:29:41.000Z","note":"Facts read from public on-chain data. Not financial advice."},
  parse: parseToken, run: (token) => tokenRisk(token),
  ready: async () => { const r = await tokenRisk('0x4200000000000000000000000000000000000006'); return { source_ok: r.delivered, probe: 'WETH', flags: r.body.flag_codes || r.body.reason, unavailable: r.body.unavailable || [] }; },
});

// chain is checked before anything else, so a wrong chain is a free 400.
async function handler(req, res) {
  const q = new URL(req.url || '/', 'https://leandrocaladoferreira.com').searchParams;
  const chain = parseChain(q.get('chain'));
  if (chain.error) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: `${chain.error}; nothing was charged`, charged: false, usage: 'GET /api/token-risk?token=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', docs: 'https://leandrocaladoferreira.com/agents#token-risk' });
  }
  return paid(req, res);
}
export default handler;
