// Buyer client for the SQL Write Gate (x402, USDC on Base). By Leandro Calado, MIT.
// Docs: https://leandrocaladoferreira.com/agents
//
//   npm i @x402/fetch@2.35.0 @x402/evm@2.35.0 viem@2.58.15 tsx
//   npx tsx gate-client.ts                          free: prints the price and terms, pays nothing
//   EVM_PRIVATE_KEY=0x... npx tsx gate-client.ts    pays US$0.005 and prints the verdict
//
// The key stays on your machine: it signs one USDC authorization, it is never sent. Use a wallet that holds
// only what the agent may spend. The buyer needs USDC on Base and no ETH; the facilitator pays the gas.
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme, type ClientEvmSigner } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

const URL_ = process.env.GATE_URL ?? "https://leandrocaladoferreira.com/api/sql-write-gate";
const PAY_TO = "0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7"; // same address as /.well-known/x402
const MAX_PRICE = "$0.005"; // the client refuses to sign anything above this
const CALL = {
  sql: "DELETE FROM orders WHERE status = 'test'",
  writable_tables: ["orders"],
  max_rows: 20,
};

// Signs at most one payment and never retries a paid call.
export async function checkSql(call: typeof CALL, signer?: ClientEvmSigner) {
  const http = signer
    ? wrapFetchWithPaymentFromConfig(fetch, {
        schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(signer) }],
        spendControls: { maxAmountPerPayment: MAX_PRICE },
        policies: [(_version, reqs) => reqs.filter((r) => r.payTo.toLowerCase() === PAY_TO)],
      })
    : fetch;
  const r = await http(URL_, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(call),
    signal: AbortSignal.timeout(60_000),
  });
  return { status: r.status, body: (await r.json()) as any };
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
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

  const { status, body } = await checkSql(CALL, signer);
  if (status === 402) {
    const a = body.accepts[0];
    console.log(`402 ${body.error}: ${Number(a.amount) / 1e6} USDC on ${a.network} to ${a.payTo}`);
    if (signer) fail("The payment was refused, so there is no verdict. See the error table in the docs.");
    console.log("Nothing was paid. Set EVM_PRIVATE_KEY to buy the verdict.");
    return;
  }
  if (status !== 200) fail(`${status} ${body.error}`);

  // The verdict is only valid for the exact text that was checked.
  if (body.sql_sha256 !== createHash("sha256").update(CALL.sql, "utf8").digest("hex")) {
    fail("sql_sha256 does not match: do not run the statement.");
  }
  console.log(JSON.stringify(body, null, 2));
  if (body.unverified_functions) {
    console.log(`Check first: ${body.unverified_functions.join(", ")} may write. The gate does not know them.`);
  }
  if (body.verdict === "needs_count") {
    console.log(`Next: run "${body.preflight_sql}" and refuse the write if the count is above ${CALL.max_rows}.`);
  }
  if (body.cascade_sql) {
    console.log(`Postgres: run "${body.cascade_sql}" too. Each row is another table this DELETE changes.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
