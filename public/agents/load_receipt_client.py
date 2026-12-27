# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb==1.5.6", "psycopg[binary]==3.3.11", "x402[evm,requests]==2.32.0"]
# ///
"""Buyer client for the Load Receipt (x402, USDC on Base). By Leandro Calado, MIT.
Docs: https://leandrocaladoferreira.com/agents#load-receipt

It measures the evidence in your own DuckDB file or Postgres database, then asks the API for pass, fail or
needs_evidence. Only counts, hashes and file names leave your machine; no row is sent.

  uv run load_receipt_client.py before --db wh.duckdb --untouched fact_orders_november
      before the load: hashes the tables that must not change, writes .load-receipt-before.json
  uv run load_receipt_client.py check --db wh.duckdb --target fact_orders --key order_id \\
      --source "read_csv('landing/*.csv', filename = true)" --file-column filename --waive spec_diff
      after the load: measures files, keys and hashes, prints the request and the price, pays nothing
  EVM_PRIVATE_KEY=0x... uv run load_receipt_client.py check ...      pays US$0.005 and prints the verdict

--db takes a .duckdb file or a postgresql:// URL. Exit code: 0 pass, 1 fail, 2 needs_evidence, 3 not paid.
The key stays on your machine: it signs one USDC authorization, it is never sent. Use a wallet that holds
only what the agent may spend. The buyer needs USDC on Base and no ETH; the facilitator pays the gas.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sys

URL = os.environ.get("LOAD_RECEIPT_URL", "https://leandrocaladoferreira.com/api/load-receipt")
PAY_TO = "0xa7cf2bc6e24bb342e860d49b1c122a27d1d3ded7"  # same address as /.well-known/x402
MAX_PRICE = "$0.005"  # the client refuses to sign anything above this
SNAPSHOT = ".load-receipt-before.json"
NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_$]*(\.[A-Za-z_][A-Za-z0-9_$]*){0,2}$")


class Warehouse:
    """DuckDB file or Postgres URL. Read-only queries: count, distinct, hash."""

    def __init__(self, db):
        self.postgres = db.startswith(("postgres://", "postgresql://"))
        if self.postgres:
            import psycopg

            self.conn = psycopg.connect(db, autocommit=True)
            self.conn.execute("SET default_transaction_read_only = on")
        else:
            import duckdb

            self.conn = duckdb.connect(db, read_only=True)

    def rows(self, sql):
        return self.conn.execute(sql).fetchall()

    def one(self, sql):
        return self.rows(sql)[0][0]

    def table_hash(self, table):
        # Order-independent: hash each row as text, sort the hashes, hash the list.
        row = "t::text" if self.postgres else "CAST(t AS VARCHAR)"
        return self.one(f"SELECT md5(coalesce(string_agg(h, '' ORDER BY h), '')) FROM (SELECT md5({row}) AS h FROM {ident(table)} t) x")


def ident(name):
    if not NAME.match(name):
        sys.exit(f"{name!r} is not a table or column name (letters, digits, _ and up to two dots). Nothing was sent.")
    return ".".join(f'"{p}"' for p in name.split("."))


def relation(source):
    # A table name, or a FROM expression such as read_csv('landing/*.csv', filename = true).
    return ident(source) if NAME.match(source) else f"(SELECT * FROM {source})"


def measure(wh, a):
    body = {}
    if a.source:
        key, target, src = ident(a.key), ident(a.target), relation(a.source)
        if a.file_column:
            f = ident(a.file_column)
            names = lambda sql: sorted({os.path.basename(str(r[0])) for r in wh.rows(sql) if r[0] is not None})
            body["files"] = {
                "expected": names(f"SELECT DISTINCT {f} FROM {src} s"),
                "loaded": names(f"SELECT DISTINCT s.{f} FROM {src} s WHERE s.{key} IN (SELECT {key} FROM {target})"),
            }
        keys = {
            "expected": wh.one(f"SELECT count(DISTINCT {key}) FROM {src} s"),
            "loaded": wh.one(f"SELECT count(DISTINCT {key}) FROM {target} WHERE {key} IN (SELECT {key} FROM {src} s)"),
        }
        if a.rejected:
            keys["rejected"] = a.rejected
        if getattr(a, "max_rejected_pct", None) is not None:
            keys["max_rejected_pct"] = a.max_rejected_pct
        if a.one_row_per_key:
            keys["rows"] = wh.one(f"SELECT count(*) FROM {target} WHERE {key} IN (SELECT {key} FROM {src} s)")
        body["keys"] = keys
    if os.path.exists(a.snapshot):
        before = json.load(open(a.snapshot, encoding="utf-8"))
        if before.get("db") != a.db:
            sys.exit(f"{a.snapshot} was taken on {before.get('db')!r}, not {a.db!r}. Nothing was sent.")
        body["untouched"] = [{"table": t, "before": h, "after": wh.table_hash(t)} for t, h in before["tables"].items()]
    if a.spec:
        diff = []
        for pair in a.spec:
            table, _, scratch = pair.partition("=")
            t, s = ident(table), ident(scratch)
            n = wh.one(f"SELECT count(*) FROM ((SELECT * FROM {t} EXCEPT ALL SELECT * FROM {s}) UNION ALL (SELECT * FROM {s} EXCEPT ALL SELECT * FROM {t})) d")
            diff.append({"table": table, "rows_different": n})
        body["spec_diff"] = diff
    if a.replay:
        pairs = [pair.partition("=") for pair in a.replay]
        body["replay"] = [{"table": t, "after_load": wh.table_hash(t), "after_reload": wh.table_hash(copy)} for t, _, copy in pairs]
    if getattr(a, "reorder", None):
        pairs = [pair.partition("=") for pair in a.reorder]
        body["reorder"] = [{"table": t, "as_arrived": wh.table_hash(t), "reordered": wh.table_hash(copy)} for t, _, copy in pairs]
    if a.waive:
        body["waive"] = [w for w in a.waive if w not in body]
    if not any(k in body for k in ("files", "keys", "untouched", "spec_diff", "replay", "reorder")):
        sys.exit("No evidence measured: give --source and --key, a 'before' snapshot, --spec, --replay or --reorder. Nothing was sent.")
    return body


def paying_session(signer):
    from x402 import x402ClientSync
    from x402.http.clients.requests import x402_requests
    from x402.mechanisms.evm.exact import ExactEvmScheme

    client = x402ClientSync()
    client.register("eip155:8453", ExactEvmScheme(signer))
    client.set_spend_controls({"max_amount_per_payment": MAX_PRICE})
    client.register_policy(lambda version, reqs: [r for r in reqs if r.pay_to.lower() == PAY_TO])
    return x402_requests(client)


def check_load(body, signer=None):
    """Returns (http_status, answer). Signs at most one payment and never retries a paid call."""
    import requests

    http = paying_session(signer) if signer else requests.Session()
    r = http.post(URL, json=body, timeout=60)
    return r.status_code, r.json()


def signer_from_env():
    key = os.environ.get("EVM_PRIVATE_KEY")
    if not key:
        return None
    from eth_account import Account
    from x402.mechanisms.evm import EthAccountSigner

    try:
        return EthAccountSigner(Account.from_key(key))
    except Exception:
        sys.exit("EVM_PRIVATE_KEY is not a valid key: expected 0x and 64 hex characters. Nothing was sent.")


def main():
    p = argparse.ArgumentParser(description="Measure a warehouse load and get a Load Receipt (US$0.005 per call).")
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("before", help="hash the tables that must not change, before the load")
    b.add_argument("--db", required=True)
    b.add_argument("--untouched", nargs="+", required=True, metavar="TABLE")
    c = sub.add_parser("check", help="measure after the load and ask for the verdict")
    c.add_argument("--db", required=True)
    c.add_argument("--target", help="table the load wrote to")
    c.add_argument("--key", help="business key column, in both source and target")
    c.add_argument("--source", help="source table, or a FROM expression like read_csv('landing/*.csv', filename = true)")
    c.add_argument("--file-column", help="column of the source with the file each row came from")
    c.add_argument("--rejected", type=int, default=0, help="distinct source keys rejected on purpose")
    c.add_argument("--max-rejected-pct", type=float, help="fail when more than this percent of source keys are declared as rejected")
    c.add_argument("--one-row-per-key", action="store_true", help="the target should hold one row per key: also count rows, to catch duplicates")
    c.add_argument("--replay", nargs="+", metavar="TARGET=COPY", help="target table and a copy where the same batch was loaded a second time")
    c.add_argument("--reorder", nargs="+", metavar="TARGET=COPY", help="target table and a copy loaded with the same deliveries in reverse arrival order (late and out-of-order events)")
    c.add_argument("--spec", nargs="+", metavar="TARGET=SCRATCH", help="target table and the scratch table of a run done as specified")
    c.add_argument("--waive", nargs="+", choices=["files", "keys", "untouched", "spec_diff"], help="checks you skip on purpose")
    c.add_argument("--dry-run", action="store_true", help="print the request and stop, without calling the API")
    for s in (b, c):
        s.add_argument("--snapshot", default=SNAPSHOT)
    a = p.parse_args()

    if a.cmd == "before":
        wh = Warehouse(a.db)
        tables = {t: wh.table_hash(t) for t in a.untouched}
        now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
        json.dump({"db": a.db, "taken_at": now, "tables": tables}, open(a.snapshot, "w", encoding="utf-8"), indent=2)
        print(f"{len(tables)} tables hashed into {a.snapshot}. Run the load, then 'check'.")
        return
    if a.source and not (a.key and a.target):
        sys.exit("--source needs --key and --target. Nothing was sent.")

    body = measure(Warehouse(a.db), a)
    print(json.dumps(body, indent=2))
    if a.dry_run:
        return
    signer = signer_from_env()
    try:
        status, answer = check_load(body, signer)
    except Exception as e:  # network error or a body that is not JSON: no verdict, nothing to accept
        print(f"No answer from {URL}: {type(e).__name__}. Do not accept the load on this run.")
        sys.exit(3)
    if status == 402:
        t = answer["accepts"][0]
        print(f"402 {answer['error']}: {int(t['amount']) / 1e6} USDC on {t['network']} to {t['payTo']}")
        if signer:
            print("The payment was refused, so there is no verdict. See the error table in the docs.")
        else:
            print("Nothing was paid. Set EVM_PRIVATE_KEY to buy the verdict.")
        sys.exit(3)
    if status != 200:
        print(f"{status} {answer.get('error')}")
        sys.exit(3)

    # The verdict is only valid for the exact evidence that was checked.
    sent = json.dumps(body, separators=(",", ":"), ensure_ascii=False)
    if answer["input_sha256"] != hashlib.sha256(sent.encode()).hexdigest():
        sys.exit("input_sha256 does not match the evidence sent: do not accept the load.")
    print(json.dumps(answer, indent=2))
    sys.exit({"pass": 0, "fail": 1}.get(answer["verdict"], 2))


if __name__ == "__main__":
    main()
