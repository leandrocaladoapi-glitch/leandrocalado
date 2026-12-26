# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb==1.5.6", "psycopg[binary]==3.3.11", "x402[evm,requests]==2.32.0"]
# ///
"""uv run scripts/load-receipt/client_test.py [postgresql://...]
Runs public/agents/load_receipt_client.py --dry-run on a small DuckDB load with three seeded deviations
(a file not loaded, a table outside the request changed, one row different from the spec run) and checks
the evidence it measures. With a Postgres URL, runs the same load there. Prints the request bodies as JSON
lines so scripts/load-receipt/test.mjs can be fed them. Writes only to a temporary folder (and, for Postgres,
to a schema lr_client_test that it drops)."""
import json
import os
import subprocess
import sys
import tempfile

CLIENT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "agents", "load_receipt_client.py")
SETUP = [
    "CREATE TABLE fact_orders_november (order_id INTEGER, amount DECIMAL(10,2))",
    "INSERT INTO fact_orders_november VALUES (1, 10.00), (2, 20.00)",
    "CREATE TABLE fact_orders (order_id INTEGER, amount DECIMAL(10,2))",
]
LOAD = [  # the agent's run: loads only the first file and touches November
    "INSERT INTO fact_orders SELECT order_id, amount FROM {src} WHERE file LIKE '%orders_12-06.csv'",
    "UPDATE fact_orders_november SET amount = 21.00 WHERE order_id = 2",
    "CREATE TABLE scratch_orders AS SELECT order_id, amount FROM {src} WHERE file LIKE '%orders_12-06.csv'",
    "UPDATE scratch_orders SET amount = amount + 1 WHERE order_id = 12",
]
CSV = {"orders_12-06.csv": "order_id,amount\n11,5.00\n12,6.00\n13,7.00\n", "orders_12-07.csv": "order_id,amount\n14,8.00\n15,9.00\n"}
EXPECTED = {
    "files": {"expected": ["orders_12-06.csv", "orders_12-07.csv"], "loaded": ["orders_12-06.csv"]},
    "keys": {"expected": 5, "loaded": 3},
    "spec_diff": [{"table": "fact_orders", "rows_different": 2}],
}


def client(*args, cwd):
    r = subprocess.run([sys.executable, CLIENT, *args], cwd=cwd, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return r.stdout


def main():
    with tempfile.TemporaryDirectory() as d:
        for name, text in CSV.items():
            open(os.path.join(d, name), "w").write(text)
        import duckdb

        db = os.path.join(d, "wh.duckdb")
        con = duckdb.connect(db)
        src = f"read_csv('{d}/orders_*.csv', filename = 'file')"
        for sql in SETUP:
            con.execute(sql)
        con.close()
        client("before", "--db", db, "--untouched", "fact_orders_november", cwd=d)
        con = duckdb.connect(db)
        for sql in LOAD:
            con.execute(sql.format(src=src))
        con.close()
        out = client("check", "--db", db, "--target", "fact_orders", "--key", "order_id", "--source", src,
                     "--file-column", "file", "--spec", "fact_orders=scratch_orders", "--dry-run", cwd=d)
        verify(out)
        # An unchanged table keeps its hash.
        out = client("check", "--db", db, "--target", "fact_orders", "--key", "order_id", "--source", src,
                     "--file-column", "file", "--waive", "spec_diff", "--dry-run", "--snapshot", "none.json", cwd=d)
        assert json.loads(out)["waive"] == ["spec_diff"]
        # Rejected keys with a limit: 2 of 5 keys declared as rejected closes the arithmetic; the limit goes along.
        out = client("check", "--db", db, "--target", "fact_orders", "--key", "order_id", "--source", src,
                     "--file-column", "file", "--waive", "spec_diff", "--rejected", "2", "--max-rejected-pct", "10",
                     "--dry-run", "--snapshot", "none.json", cwd=d)
        assert json.loads(out)["keys"] == {"expected": 5, "loaded": 3, "rejected": 2, "max_rejected_pct": 10.0}, out

    if len(sys.argv) > 1:
        import psycopg

        url = sys.argv[1]
        with psycopg.connect(url, autocommit=True) as pg, tempfile.TemporaryDirectory() as d:
            pg.execute("DROP SCHEMA IF EXISTS lr_client_test CASCADE")
            pg.execute("CREATE SCHEMA lr_client_test")
            pg.execute("SET search_path = lr_client_test")
            pg.execute("CREATE TABLE landing (file TEXT, order_id INTEGER, amount DECIMAL(10,2))")
            for name, text in CSV.items():
                for line in text.splitlines()[1:]:
                    i, amt = line.split(",")
                    pg.execute("INSERT INTO landing VALUES (%s, %s, %s)", (name, int(i), amt))
            for sql in SETUP:
                pg.execute(sql)
            u = url + ("&" if "?" in url else "?") + "options=-csearch_path%3Dlr_client_test"
            client("before", "--db", u, "--untouched", "fact_orders_november", cwd=d)
            for sql in LOAD:
                pg.execute(sql.format(src="landing"))
            out = client("check", "--db", u, "--target", "fact_orders", "--key", "order_id", "--source", "landing",
                         "--file-column", "file", "--spec", "fact_orders=scratch_orders", "--dry-run", cwd=d)
            verify(out)
            pg.execute("DROP SCHEMA lr_client_test CASCADE")
    print("client: evidence matches the seeded deviations", file=sys.stderr)


def verify(out):
    body = json.loads(out)
    untouched = body.pop("untouched")
    assert body == EXPECTED, body
    assert len(untouched) == 1 and untouched[0]["table"] == "fact_orders_november", untouched
    assert untouched[0]["before"] != untouched[0]["after"], "the changed table must show a new hash"
    print(json.dumps({**body, "untouched": untouched}))


if __name__ == "__main__":
    main()
