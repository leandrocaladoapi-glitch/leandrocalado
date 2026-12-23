// MCP buyer client for the SQL Write Gate (x402, USDC on Base). By Leandro Calado, MIT.
// Docs: https://leandrocaladoferreira.com/agents
//
//   npm i @x402/mcp@2.35.0 @x402/evm@2.35.0 @modelcontextprotocol/sdk@1.32.3 viem@2.58.15 tsx
//   npx tsx gate-mcp-client.ts                          free: lists the tools and the price, pays nothing
//   EVM_PRIVATE_KEY=0x... npx tsx gate-mcp-client.ts    pays US$0.005 and prints the verdict
//
// The key stays on your machine: it signs one USDC authorization, it is never sent.
import { pathToFileURL } from "node:url";
import { createx402MCPClient } from "@x402/mcp";
import { ExactEvmScheme, type ClientEvmSigner } from "@x402/evm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { privateKeyToAccount } from "viem/accounts";

const MCP_URL = process.env.MCP_URL ?? "https://leandrocaladoferreira.com/api/mcp";
const PAY_TO = "0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7"; // same address as /.well-known/x402
const MAX_PRICE = "$0.005"; // get_attention_forecast costs $0.01: raise this to buy it
const CALL = {
  sql: "DELETE FROM orders WHERE status = 'test'",
  writable_tables: ["orders"],
  max_rows: 20,
};

export async function buy(tool: string, args: Record<string, unknown>, signer: ClientEvmSigner) {
  const client = createx402MCPClient({
    name: "sql-write-gate-buyer",
    version: "1.0.0",
    schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(signer) }],
    spendControls: { maxAmountPerPayment: MAX_PRICE },
    policies: [(_version, reqs) => reqs.filter((r) => r.payTo.toLowerCase() === PAY_TO)],
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP_URL)));
  try {
    return await client.callTool(tool, args);
  } finally {
    await client.close();
  }
}

async function terms() {
  const client = new Client({ name: "sql-write-gate-buyer", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP_URL)));
  const { tools } = await client.listTools();
  console.log(`tools: ${tools.map((t) => t.name).join(", ")}`);
  const r = await client.callTool({ name: "sql_write_gate", arguments: CALL });
  const { accepts } = r.structuredContent as any;
  console.log(`sql_write_gate: ${Number(accepts[0].amount) / 1e6} USDC on ${accepts[0].network} to ${accepts[0].payTo}`);
  console.log("Nothing was paid. Set EVM_PRIVATE_KEY to buy the verdict.");
  await client.close();
}

async function main() {
  const key = process.env.EVM_PRIVATE_KEY;
  if (!key) return terms();
  let signer: ClientEvmSigner;
  try {
    signer = privateKeyToAccount(key as `0x${string}`);
  } catch {
    console.error("EVM_PRIVATE_KEY is not a valid key: expected 0x and 64 hex characters. Nothing was sent.");
    process.exit(1);
  }
  const r = await buy("sql_write_gate", CALL, signer);
  console.log((r.content[0] as any).text);
  if (r.isError || !r.paymentResponse) {
    console.error("No verdict. See the error table in the docs.");
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
