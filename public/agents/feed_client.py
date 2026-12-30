# /// script
# requires-python = ">=3.10"
# dependencies = ["x402[evm,requests]==2.32.0"]
# ///
"""Buyer client for the Agent Signal Feed (x402, USDC on Base). By Leandro Calado, MIT.
Docs: https://leandrocaladoferreira.com/agents#agent-feed

  uv run feed_client.py                             free: prints the price and what is in today's file
  EVM_PRIVATE_KEY=0x... uv run feed_client.py       pays US$0.005 once per new file, saves agent-feed.json

Safe to run on a schedule: when the file on the server is the one you already saved, it stops before paying.
The key stays on your machine: it signs one USDC authorization, it is never sent. Use a wallet that holds
only what the agent may spend. The buyer needs USDC on Base and no ETH; the facilitator pays the gas.
"""
import json
import os
import sys
from pathlib import Path

import requests

URL = os.environ.get("FEED_URL", "https://leandrocaladoferreira.com/api/agent-feed")
PAY_TO = "0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7"  # same address as /.well-known/x402
MAX_PRICE = "$0.005"  # the client refuses to sign anything above this
OUT = Path(os.environ.get("FEED_FILE", "agent-feed.json"))


def paying_session(signer):
    from x402 import x402ClientSync
    from x402.http.clients.requests import x402_requests
    from x402.mechanisms.evm.exact import ExactEvmScheme

    client = x402ClientSync()
    client.register("eip155:8453", ExactEvmScheme(signer))
    client.set_spend_controls({"max_amount_per_payment": MAX_PRICE})
    client.register_policy(lambda version, reqs: [r for r in reqs if r.pay_to.lower() == PAY_TO])
    return x402_requests(client)


def saved_date():
    """generated_at of the copy on disk, or None."""
    try:
        return json.loads(OUT.read_text())["generated_at"]
    except (OSError, ValueError, KeyError, TypeError):
        return None


def run(signer=None):
    r = requests.get(URL, timeout=60)  # unpaid: the 402 carries the price and a free summary
    terms = r.json()
    if r.status_code != 402:
        sys.exit(f"{r.status_code} {terms.get('error')}")
    a = terms["accepts"][0]
    print(f"402 {terms['error']}: {int(a['amount']) / 1e6} USDC on {a['network']} to {a['payTo']}")
    today = terms.get("today")
    if not today:
        sys.exit("The server has no file right now. Nothing was paid.")
    print("today:", json.dumps(today))
    if today["generated_at"] == saved_date():
        print(f"{OUT} already has this file. Nothing was paid.")
        return
    if not signer:
        print("Nothing was paid. Set EVM_PRIVATE_KEY to buy the full feed.")
        return

    r = paying_session(signer).get(URL, timeout=60)  # signs at most one payment, never retries a paid call
    body = r.json()
    if r.status_code != 200:
        sys.exit(f"{r.status_code} {body.get('error')}. See the error table in the docs.")
    feed = body["feed"]
    OUT.write_text(json.dumps(feed, indent=2))
    print(f"paid, transaction {body['settlement']['transaction']}; saved {OUT}")
    for k in sorted(feed["risk"]["kev_recent"], key=lambda k: k["due"])[:5]:
        print(f"due {k['due']}  {k['cve']}  {k['vendor']} {k['product']}")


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
    run(signer)


if __name__ == "__main__":
    main()
