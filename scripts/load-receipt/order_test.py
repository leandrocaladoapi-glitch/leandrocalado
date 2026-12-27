# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb==1.5.6", "psycopg[binary]==3.3.11"]
# ///
"""uv run scripts/load-receipt/order_test.py [--write] [postgresql://...]
Late and out-of-order events, the other half of ArrivalBench (https://arxiv.org/abs/2610.02363).
Four ways to apply deliveries to a table that should keep the newest version of each event (highest updated_at),
each fed two delivery sets: the newer version arrives last (in_order) or the older version arrives last (late_event).
Every load runs three times: deliveries as they arrived, the same deliveries in reverse order into a copy, and the
same deliveries loaded twice into another copy. The evidence (files, keys, rows per key, replay, reorder) is measured
by public/agents/load_receipt_client.py. "right" means the table is correct both as arrived and in reverse order.
--write saves the DuckDB evidence to order_runs.json; without it the run must match that file. test.mjs sends it to
the check. With a Postgres URL, the same loads run there (one schema per run, dropped at the end) and the verdict
fields must match DuckDB; hashes differ between engines, so only whether two hashes are equal is compared.
Synthetic data, written together with the check: it shows what the check sees, not how often loads do this."""
import argparse
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "public", "agents"))
sys.dont_write_bytecode = True
import load_receipt_client as client

PLAIN = "CREATE TABLE {t} (event_id INTEGER, amount DECIMAL(10,2), updated_at INTEGER)"
KEYED = "CREATE TABLE {t} (event_id INTEGER PRIMARY KEY, amount DECIMAL(10,2), updated_at INTEGER)"
# Each step runs once per delivery, with {d} a table holding only that delivery.
LOADS = {
    "last_arrival_wins": (PLAIN, ["DELETE FROM {t} WHERE event_id IN (SELECT event_id FROM {d})",
                                  "INSERT INTO {t} SELECT event_id, amount, updated_at FROM {d}"]),
    "first_arrival_wins": (KEYED, ["INSERT INTO {t} SELECT event_id, amount, updated_at FROM {d} ON CONFLICT DO NOTHING"]),
    "newest_version_wins": (KEYED, ["INSERT INTO {t} AS x SELECT event_id, amount, updated_at FROM {d} ON CONFLICT (event_id) DO UPDATE "
                                    "SET amount = excluded.amount, updated_at = excluded.updated_at WHERE excluded.updated_at > x.updated_at"]),
    "append": (PLAIN, ["INSERT INTO {t} SELECT event_id, amount, updated_at FROM {d}"]),
}
# Deliveries in arrival order: (file, rows of (event_id, amount, updated_at)).
DELIVERIES = {
    "in_order": [("day2.csv", [(2, 50, 10)]), ("day3.csv", [(2, 60, 15), (3, 75, 15)])],
    "late_event": [("day2.csv", [(2, 50, 10)]), ("day3.csv", [(2, 40, 5), (3, 75, 15)])],
}
START = [(1, 100, 1)]
RIGHT = {"in_order": [(1, 100, 1), (2, 60, 15), (3, 75, 15)], "late_event": [(1, 100, 1), (2, 50, 10), (3, 75, 15)]}
COPIES = {"fact_events": "arrived", "fact_events_reordered": "reversed", "fact_events_reloaded": "twice"}


class Engine:
    def __init__(self, url, folder, name):
        self.url = url
        if url:
            import psycopg

            self.schema = f"lr_order_{name}"
            self.conn = psycopg.connect(url, autocommit=True)
            self.conn.execute(f"DROP SCHEMA IF EXISTS {self.schema} CASCADE")
            self.conn.execute(f"CREATE SCHEMA {self.schema}")
            self.db, self.prefix = url, f"{self.schema}."
        else:
            import duckdb

            self.db, self.prefix = os.path.join(folder, f"{name}.duckdb"), ""
            self.conn = duckdb.connect(self.db)

    def q(self, sql, rows=False):
        cur = self.conn.execute(sql)
        return cur.fetchall() if rows else None

    def close(self):
        self.conn.close()

    def drop(self):
        if self.url:
            import psycopg

            with psycopg.connect(self.url, autocommit=True) as c:
                c.execute(f"DROP SCHEMA IF EXISTS {self.schema} CASCADE")


def values(rows):
    return ", ".join(f"({e}, {a}, {u})" for e, a, u in rows)


def run(load, deliveries, folder, url=None):
    ddl, steps = LOADS[load]
    e = Engine(url, folder, f"{load}_{deliveries}")
    p = e.prefix
    batches = DELIVERIES[deliveries]
    e.q(f"CREATE TABLE {p}deliveries (file TEXT, event_id INTEGER, amount DECIMAL(10,2), updated_at INTEGER)")
    for file, rows in batches:
        e.q(f"INSERT INTO {p}deliveries SELECT '{file}', * FROM (VALUES {values(rows)}) v")
    order = {"arrived": batches, "reversed": batches[::-1], "twice": batches + batches}
    for table, how in COPIES.items():
        e.q(ddl.format(t=p + table))
        e.q(f"INSERT INTO {p}{table} VALUES {values(START)}")
        for file, _ in order[how]:
            e.q(f"DROP TABLE IF EXISTS {p}d")
            e.q(f"CREATE TABLE {p}d AS SELECT event_id, amount, updated_at FROM {p}deliveries WHERE file = '{file}'")
            for sql in steps:
                e.q(sql.format(t=p + table, d=p + "d"))
    state = lambda t: [tuple(int(v) for v in r) for r in e.q(f"SELECT event_id, amount, updated_at FROM {p}{t} ORDER BY 1, 2, 3", rows=True)]
    right = {"as_arrived": state("fact_events") == RIGHT[deliveries], "reordered": state("fact_events_reordered") == RIGHT[deliveries]}
    e.close()
    args = argparse.Namespace(source=p + "deliveries", key="event_id", target=p + "fact_events", file_column="file", rejected=0,
                              max_rejected_pct=None, one_row_per_key=True, replay=[f"{p}fact_events={p}fact_events_reloaded"],
                              reorder=[f"{p}fact_events={p}fact_events_reordered"], spec=None, waive=["untouched", "spec_diff"],
                              snapshot=os.path.join(folder, "none.json"), db=e.db)
    evidence = client.measure(client.Warehouse(e.db), args)
    e.drop()
    for k in ("replay", "reorder"):  # report the tables by their plain name
        for t in evidence[k]:
            t["table"] = t["table"].removeprefix(p)
    return {"load": load, "deliveries": deliveries, "right": right, "evidence": evidence}


def shape(r):
    """What the verdict depends on, without engine-specific hash values."""
    ev = r["evidence"]
    return (r["load"], r["deliveries"], r["right"], ev["files"], ev["keys"],
            [t["after_load"] == t["after_reload"] for t in ev["replay"]], [t["as_arrived"] == t["reordered"] for t in ev["reorder"]])


if __name__ == "__main__":
    url = next((a for a in sys.argv[1:] if a.startswith(("postgres://", "postgresql://"))), None)
    with tempfile.TemporaryDirectory() as d:
        runs = [run(load, dl, d) for load in LOADS for dl in DELIVERIES]
        pg = [run(load, dl, d, url) for load in LOADS for dl in DELIVERIES] if url else None
    path = os.path.join(HERE, "order_runs.json")
    if "--write" in sys.argv:
        json.dump(runs, open(path, "w", encoding="utf-8"), indent=1)
    assert runs == json.load(open(path, encoding="utf-8")), "order_runs.json is stale: run with --write"
    if pg:
        assert [shape(r) for r in pg] == [shape(r) for r in runs], "Postgres and DuckDB disagree"
        print("postgres: same evidence shape as duckdb in", len(pg), "runs")
    for r in runs:
        print(r["load"], r["deliveries"], r["right"])
