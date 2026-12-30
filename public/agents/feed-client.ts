// Buyer client for the Agent Signal Feed (x402, USDC on Base). By Leandro Calado, MIT.
// Docs: https://leandrocaladoferreira.com/agents#agent-feed
//
//   npm i @x402/fetch@2.35.0 @x402/evm@2.35.0 viem@2.58.15 tsx
//   npx tsx feed-client.ts                          free: prints the price and what is in today's file
//   EVM_PRIVATE_KEY=0x... npx tsx feed-client.ts    pays US$0.005 once per new file, saves agent-feed.json
//
// Safe to run on a schedule: when the file on the server is the one you already saved, it stops before paying.
// The key stays on your machine: it signs one USDC authorization, it is never sent. Use a wallet that holds
// only what the agent may spend. The buyer needs USDC on Base and no ETH; the facilitator pays the gas.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme, type ClientEvmSigner } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

const URL_ = process.env.FEED_URL ?? "https://leandrocaladoferreira.com/api/agent-feed";
const PAY_TO = "0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7"; // same address as /.well-known/x402
const MAX_PRICE = "$0.005"; // the client refuses to sign anything above this
const OUT = process.env.FEED_FILE ?? "agent-feed.json";

// generated_at of the copy on disk, or null.
function savedDate(): string | null {
  try {
    return JSON.parse(readFileSync(OUT, "utf8")).generated_at ?? null;
  } catch {
    return null;
  }
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

export async function run(signer?: ClientEvmSigner) {
  // Unpaid: the 402 carries the price and a free summary.
  const free = await fetch(URL_, { signal: AbortSignal.timeout(60_000) });
  const terms = (await free.json()) as any;
  if (free.status !== 402) fail(`${free.status} ${terms.error}`);
  const a = terms.accepts[0];
  console.log(`402 ${terms.error}: ${Number(a.amount) / 1e6} USDC on ${a.network} to ${a.payTo}`);
  if (!terms.today) fail("The server has no file right now. Nothing was paid.");
  console.log(`today: ${JSON.stringify(terms.today)}`);
  if (terms.today.generated_at === savedDate()) {
    return console.log(`${OUT} already has this file. Nothing was paid.`);
  }
  if (!signer) return console.log("Nothing was paid. Set EVM_PRIVATE_KEY to buy the full feed.");

  // Signs at most one payment and never retries a paid call.
  const http = wrapFetchWithPaymentFromConfig(fetch, {
    schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(signer) }],
    spendControls: { maxAmountPerPayment: MAX_PRICE },
    policies: [(_version, reqs) => reqs.filter((r) => r.payTo.toLowerCase() === PAY_TO)],
  });
  const r = await http(URL_, { signal: AbortSignal.timeout(60_000) });
  const body = (await r.json()) as any;
  if (r.status !== 200) fail(`${r.status} ${body.error}. See the error table in the docs.`);
  const { feed } = body;
  writeFileSync(OUT, JSON.stringify(feed, null, 2));
  console.log(`paid, transaction ${body.settlement.transaction}; saved ${OUT}`);
  const byDue = [...feed.risk.kev_recent].sort((x: any, y: any) => x.due.localeCompare(y.due));
  for (const k of byDue.slice(0, 5)) console.log(`due ${k.due}  ${k.cve}  ${k.vendor} ${k.product}`);
}

async function main() {
  const key = process.env.EVM_PRIVATE_KEY;
  let signer: ClientEvmSigner | undefined;
  if (key) {
    try {
      signer = privateKeyToAccount(key as `0x${string}`);
    } catch {
      fail("EVM_PRIVATE_KEY is not a valid key: expected 0x and 64 hex characters. Nothing was sent.");
    }
  }
  await run(signer);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
