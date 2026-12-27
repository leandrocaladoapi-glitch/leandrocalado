# /// script
# requires-python = ">=3.10"
# dependencies = ["x402[evm,requests]==2.32.0"]
# ///
"""Buyer client for the SQL Write Gate (x402, USDC on Base). By Leandro Calado, MIT.
Docs: https://leandrocaladoferreira.com/agents

  uv run gate_client.py                             free: prints the price and terms, pays nothing
  EVM_PRIVATE_KEY=0x... uv run gate_client.py       pays US$0.005 and prints the verdict

The key stays on your machine: it signs one USDC authorization, it is never sent. Use a wallet that holds
only what the agent may spend. The buyer needs USDC on Base and no ETH; the facilitator pays the gas.
"""
import hashlib
import json
import os
import sys

import requests

URL = os.environ.get("GATE_URL", "https://leandrocaladoferreira.com/api/sql-write-gate")
PAY_TO = "0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7"  # same address as /.well-known/x402
MAX_PRICE = "$0.005"  # the client refuses to sign anything above this
CALL = {
    "sql": "DELETE FROM orders WHERE status = 'test'",
    "writable_tables": ["orders"],
    "max_rows": 20,
}


def paying_session(signer):
    from x402 import x402ClientSync
    from x402.http.clients.requests import x402_requests
    from x402.mechanisms.evm.exact import ExactEvmScheme

    client = x402ClientSync()
    client.register("eip155:8453", ExactEvmScheme(signer))
    client.set_spend_controls({"max_amount_per_payment": MAX_PRICE})
    client.register_policy(lambda version, reqs: [r for r in reqs if r.pay_to.lower() == PAY_TO])
    return x402_requests(client)


def check_sql(call, signer=None):
    """Returns (http_status, body). Signs at most one payment and never retries a paid call."""
    http = paying_session(signer) if signer else requests.Session()
    r = http.post(URL, json=call, timeout=60)
    return r.status_code, r.json()


def main():
    key = os.environ.get("EVM_PRIVATE_KEY")
    signer = None
    if key:
        from eth_account import Account
        from x402.mechanisms.evm import EthAccountSigner

        try:
            signer = EthAccountSigner(Account.from_key(key))
        except Exception:
            sys.exit("EVM_PRIVATE_KEY is not a valid key: expected 0x and 64 hex characters. Nothing was sent.")

    status, body = check_sql(CALL, signer)
    if status == 402:
        a = body["accepts"][0]
        print(f"402 {body['error']}: {int(a['amount']) / 1e6} USDC on {a['network']} to {a['payTo']}")
        if signer:
            sys.exit("The payment was refused, so there is no verdict. See the error table in the docs.")
        print("Nothing was paid. Set EVM_PRIVATE_KEY to buy the verdict.")
        return
    if status != 200:
        sys.exit(f"{status} {body.get('error')}")

    # The verdict is only valid for the exact text that was checked.
    if body["sql_sha256"] != hashlib.sha256(CALL["sql"].encode()).hexdigest():
        sys.exit("sql_sha256 does not match: do not run the statement.")
    print(json.dumps(body, indent=2))
    if body.get("unverified_functions"):
        print(f"Check first: {body['unverified_functions']} may write. The gate does not know them.")
    if body["verdict"] == "needs_count":
        print(f"Next: run {body['preflight_sql']!r} and refuse the write if the count is above {CALL['max_rows']}.")
    if body.get("cascade_sql"):
        print(f"Postgres: run {body['cascade_sql']!r} too. Each row is another table this DELETE changes.")


if __name__ == "__main__":
    main()
