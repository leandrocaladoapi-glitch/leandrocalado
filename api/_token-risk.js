// Token Risk: public on-chain facts about one ERC-20 token on Base, read live from the Blockscout explorer for Base
// (https://base.blockscout.com, free, no key) plus one batched read-only call to the public Base RPC (https://mainnet.base.org)
// for owner() and the EIP-1967 admin slot. The Blockscout eth-rpc endpoint answers 429 without a key, so it is not used.
// Facts only: no buy/sell opinion and no score. Nothing the caller sends is stored.
const BS = 'https://base.blockscout.com';
const RPCS = ['https://mainnet.base.org'];
const UA = 'Mozilla/5.0 (compatible; leandrocalado-token-risk/1.0; +https://leandrocaladoferreira.com/agents#token-risk)';
export const NOTE = 'Facts read from public on-chain data. Not financial advice.';
const ZERO = '0x0000000000000000000000000000000000000000';
const BURN = new Set([ZERO, '0x000000000000000000000000000000000000dead']);
const ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';

export function parseToken(value) {
  const v = String(value || '').trim();
  if (!v) return { error: 'token is required: one ERC-20 contract address on Base, 0x followed by 40 hex characters' };
  if (!/^0x[0-9a-fA-F]{40}$/.test(v)) return { error: 'token must be one contract address on Base: 0x followed by 40 hex characters' };
  if (v.toLowerCase() === ZERO) return { error: 'token cannot be the zero address' };
  return { input: v.toLowerCase() };
}
export function parseChain(value) {
  const v = String(value ?? '').trim().toLowerCase();
  return !v || v === 'base' || v === '8453' || v === 'eip155:8453' ? { input: 'base' } : { error: 'chain: only base (eip155:8453) is supported in this version' };
}

const defaultIo = {
  // The holders list of a big token takes the explorer up to ~8 s (WETH: 7.7 s on 2026-12-30), so it gets 15 s; the rest 6 s.
  get: async (url) => {
    const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': UA }, signal: AbortSignal.timeout(url.endsWith('/holders') ? 15000 : 6000) });
    return { status: r.status, json: r.ok ? await r.json() : null };
  },
  rpc: async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': UA }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    return { status: r.status, json: r.ok ? await r.json() : null };
  },
};
const safe = (p) => p.then((r) => r, () => ({ status: 0, json: null }));
const ok = (r) => r && r.status === 200 && r.json && typeof r.json === 'object';

// Function names in a verified ABI, grouped by the power they give. Matching is by name, so a function is reported
// because it exists, not because anyone can call it today.
const GROUPS = [
  ['mint', /^(mint|mintTo|mintFor|batchMint|issue|configureMinter|setMinter|addMinter|grantMinter|setMinters|updateMinter|updateMasterMinter)$/i],
  ['pause', /^(pause|unpause|setPaused|togglePause|updatePauser|pauseTransfers)$/i],
  ['blacklist', /^(blacklist|unBlacklist|addBlacklist|removeBlacklist|setBlacklist|blockAccount|unblockAccount|addToBlacklist|removeFromBlacklist|setBlocked|freeze|unfreeze|freezeAccount|setBot|setBots|addBot|setIsBot|blacklistAddress|updateBlacklister)$/i],
  ['fee', /^(set\w*(fee|fees|tax|taxes)\w*|update\w*(fee|fees|tax)\w*|excludeFromFees?|bulkExcludeFromFees|includeInFee|setTaxWallet|setMarketingWallet|setDevelopmentWallet|setLiquidityWallet|setTreasuryWallet)$/i],
  ['limits', /^(setMax\w*|updateMax\w*|removeLimits|excludeFromMax\w*|bulkExcludeFromMax\w*|setMaxWalletAndMaxTransaction|setCooldown\w*)$/i],
  ['trading_switch', /^(enableTrading|openTrading|setTradingEnabled|setTrading|startTrading|setSwapEnabled|launch)$/i],
  ['upgrade', /^(upgradeTo|upgradeToAndCall|changeAdmin|setImplementation|upgradeBeacon)$/i],
  ['ownership', /^(transferOwnership|renounceOwnership|acceptOwnership|grantRole|revokeRole)$/i],
];
export function functionsOf(abi) {
  const names = [...new Set((Array.isArray(abi) ? abi : []).filter((f) => f && f.type === 'function' && !['view', 'pure'].includes(f.stateMutability) && f.constant !== true).map((f) => String(f.name)))].sort();
  const out = Object.fromEntries(GROUPS.map(([g]) => [g, []]));
  for (const n of names) for (const [g, re] of GROUPS) if (re.test(n)) { out[g].push(n); break; }
  return out;
}

// pct of supply with 2 decimals, from integer strings, without float loss on 18-decimal numbers.
export function pct(part, total) {
  try {
    const t = BigInt(total), p = BigInt(part);
    if (t <= 0n) return null;
    return Number((p * 1000000n) / t) / 10000;
  } catch { return null; }
}
const addr20 = (word) => (typeof word === 'string' && /^0x[0-9a-fA-F]{64}$/.test(word) ? `0x${word.slice(26)}`.toLowerCase() : null);
const lc = (s) => (typeof s === 'string' ? s.toLowerCase() : null);

async function rpcRead(io, token) {
  const body = [
    { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: token, data: '0x8da5cb5b' }, 'latest'] },
    { jsonrpc: '2.0', id: 2, method: 'eth_getStorageAt', params: [token, ADMIN_SLOT, 'latest'] },
  ];
  for (const url of RPCS) {
    const r = await safe(io.rpc(url, body));
    if (r.status !== 200 || !Array.isArray(r.json)) continue;
    const by = Object.fromEntries(r.json.map((x) => [x.id, x]));
    if (!by[1] && !by[2]) continue;
    // owner(): a reverted call means the contract has no owner() function (or it is not readable): reported as null.
    const ownerWord = by[1]?.result;
    const owner = ownerWord === '0x' || by[1]?.error ? 'none' : addr20(ownerWord);
    return { source: new URL(url).host, owner, admin: addr20(by[2]?.result) };
  }
  return null;
}

export async function tokenRisk(token, io = defaultIo, now = Date.now()) {
  const [t, sc, ad, holders, rpc] = await Promise.all([
    safe(io.get(`${BS}/api/v2/tokens/${token}`)), safe(io.get(`${BS}/api/v2/smart-contracts/${token}`)),
    safe(io.get(`${BS}/api/v2/addresses/${token}`)), safe(io.get(`${BS}/api/v2/tokens/${token}/holders`)), rpcRead(io, token).catch(() => null),
  ]);
  if (t.status === 404) return { delivered: false, body: { reason: 'not_found', detail: 'Blockscout for Base has no ERC-20 token at this address', token } };
  if (!ok(t) || !(ok(ad) || ok(sc) || sc.status === 404)) return { delivered: false, body: { reason: 'source_unavailable', detail: 'The Base explorer did not answer; try again in a minute', token } };
  const tj = t.json;
  if (tj.type && tj.type !== 'ERC-20') return { delivered: false, body: { reason: 'not_erc20', detail: `This address is a ${tj.type} token, not ERC-20`, token } };
  const a = ok(ad) ? ad.json : {}, c = ok(sc) ? sc.json : {};
  const unavailable = [];
  if (!ok(ad)) unavailable.push('address');
  if (!ok(holders)) unavailable.push('holders');
  if (!rpc) unavailable.push('owner_and_admin_rpc');

  const verified = c.is_verified === true || a.is_verified === true;
  const proxyType = c.proxy_type || a.proxy_type || null;
  const impls = (c.implementations?.length ? c.implementations : a.implementations) || [];
  const impl = impls[0]?.address_hash ? lc(impls[0].address_hash) : null;
  let implSc = null;
  if (impl && impl !== token) { const r = await safe(io.get(`${BS}/api/v2/smart-contracts/${impl}`)); implSc = ok(r) ? r.json : null; if (!implSc) unavailable.push('implementation'); }
  const implVerified = impl && impl !== token ? implSc?.is_verified === true : null;
  const abi = [...(verified && Array.isArray(c.abi) ? c.abi : []), ...(implVerified && Array.isArray(implSc.abi) ? implSc.abi : [])];
  const fns = verified ? functionsOf(abi) : null;

  let created = null;
  if (a.creation_transaction_hash || a.creation_tx_hash) {
    const r = await safe(io.get(`${BS}/api/v2/transactions/${a.creation_transaction_hash || a.creation_tx_hash}`));
    if (ok(r) && r.json.timestamp) created = r.json.timestamp; else unavailable.push('creation_time');
  }
  const ageDays = created ? Math.floor((now - Date.parse(created)) / 86400000) : null;

  const supply = tj.total_supply ?? null, decimals = tj.decimals != null ? Number(tj.decimals) : null;
  let top = null;
  if (ok(holders) && Array.isArray(holders.json.items)) {
    const items = holders.json.items.map((h) => ({ address: lc(h.address?.hash), value: String(h.value ?? '0'), is_contract: h.address?.is_contract === true, label: h.address?.metadata?.tags?.find((x) => x.tagType === 'name')?.name || h.address?.name || null }));
    const real = items.filter((h) => !BURN.has(h.address));
    const top10 = real.slice(0, 10);
    const sum = top10.reduce((s, h) => s + BigInt(h.value), 0n);
    const burned = items.filter((h) => BURN.has(h.address)).reduce((s, h) => s + BigInt(h.value), 0n);
    top = {
      top10_pct: pct(sum, supply), top10_contracts: top10.filter((h) => h.is_contract).length, burned_pct_in_top50: pct(burned, supply),
      top10: top10.map((h) => ({ address: h.address, pct: pct(h.value, supply), is_contract: h.is_contract, ...(h.label ? { label: h.label } : {}) })),
    };
  }
  const owner = rpc?.owner && rpc.owner !== 'none' ? rpc.owner : null;
  const ownerState = !rpc ? 'unknown' : rpc.owner === 'none' ? 'no_owner_function' : owner === ZERO ? 'renounced' : owner ? 'active' : 'unknown';
  const admin = rpc?.admin && rpc.admin !== ZERO ? rpc.admin : null;

  const flags = [];
  const flag = (code, evidence) => flags.push({ code, evidence });
  if (!verified) flag('unverified_source', 'Source code is not verified on Blockscout for Base, so its functions cannot be read');
  if (proxyType) flag('upgradeable_proxy', `Proxy type ${proxyType}; implementation ${impl || 'unknown'}${admin ? `; EIP-1967 admin ${admin}` : ''}. The code can be replaced`);
  if (impl && implVerified === false && implSc) flag('implementation_unverified', `Implementation ${impl} is not verified`);
  if (ownerState === 'active') flag('owner_active', `owner() returns ${owner}`);
  if (fns) {
    const has = (g) => fns[g].length > 0;
    // Owner-only functions stay in the ABI after renounceOwnership; say so next to the evidence.
    const inAbi = (g) => `${fns[g].join(', ')} in the verified ABI${ownerState === 'renounced' && g !== 'mint' ? '; owner() is the zero address, so functions limited to the owner can no longer be called (other roles may still exist)' : ''}`;
    if (has('mint')) flag(ownerState === 'active' ? 'owner_can_mint' : 'mint_function', `${fns.mint.join(', ')} in the verified ABI${ownerState === 'active' ? `; owner ${owner}` : ownerState === 'renounced' ? '; owner() is the zero address, but a minter role or bridge may still call it' : ''}`);
    if (has('pause')) flag('pause_function', inAbi('pause'));
    if (has('blacklist')) flag('blacklist_function', inAbi('blacklist'));
    if (has('fee')) flag('fee_function', inAbi('fee'));
    if (has('limits')) flag('transfer_limit_function', inAbi('limits'));
    if (has('trading_switch')) flag('trading_switch_function', inAbi('trading_switch'));
  }
  if (top?.top10_pct != null && top.top10_pct > 50) flag('top10_over_50pct', `The 10 largest holders (burn addresses excluded) hold ${top.top10_pct}% of the supply; contracts among them: ${top.top10_contracts} (pools, bridges, vaults and vesting are contracts)`);
  const holdersCount = tj.holders_count != null ? Number(tj.holders_count) : tj.holders != null ? Number(tj.holders) : null;
  if (holdersCount != null && holdersCount < 100) flag('few_holders', `${holdersCount} holders`);
  if (ageDays != null && ageDays < 30) flag('new_contract', `Created ${created}, ${ageDays} days ago`);
  if (a.is_scam === true) flag('explorer_scam_label', 'Blockscout marks this address as scam');
  const rep = tj.reputation || a.reputation;
  if (rep && rep !== 'ok') flag('explorer_reputation', `Blockscout reputation: ${rep}`);

  return {
    delivered: true,
    body: {
      chain: 'base', network: 'eip155:8453', token,
      name: tj.name ?? null, symbol: tj.symbol ?? null, decimals, total_supply: supply, holders_count: holdersCount,
      contract: {
        verified, name: c.name || null, verified_at: c.verified_at || null,
        proxy: proxyType ? { type: proxyType, implementation: impl, implementation_verified: implVerified, admin } : null,
        owner, owner_state: ownerState, created_at: created, age_days: ageDays, creator: lc(a.creator_address_hash) || null,
      },
      functions: fns,
      holders: top,
      flags,
      flag_codes: flags.map((f) => f.code),
      ...(unavailable.length ? { unavailable } : {}),
      sources: [`${BS}/token/${token}`, `${BS}/address/${token}?tab=contract`, ...(rpc ? [`https://${rpc.source} (eth_call owner(), eth_getStorageAt EIP-1967 admin slot)`] : [])],
      checked_at: new Date(now).toISOString(),
      note: NOTE,
    },
  };
}
