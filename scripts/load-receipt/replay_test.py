# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb==1.5.6", "psycopg[binary]==3.3.11"]
# ///
"""uv run scripts/load-receipt/replay_test.py [--write] [postgresql://...]
Five ways to write a batch into a table, each fed a clean batch and a batch with one event delivered twice, then
loaded a second time into a copy, in DuckDB. The evidence is measured by public/agents/load_receipt_client.py.
--write saves the evidence to replay_runs.json; without it the run must match that file. test.mjs sends it to the check.
"right" compares the table with the correct one after the load and after the second load of the same batch.
With a Postgres URL, the same loads also run there (one schema per run, dropped at the end) and the verdict fields
must match DuckDB; hashes differ between engines, so only whether two hashes are equal is compared.
Synthetic data. Late and out-of-order events: order_test.py."""
import argparse
import json
import os
import sys
import tempfile

import duckdb

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "public", "agents"))
sys.dont_write_bytecode = True
import load_receipt_client as client
from order_test import Engine

PLAIN = "CREATE TABLE {t} (event_id INTEGER, amount DECIMAL(10,2))"
KEYED = "CREATE TABLE {t} (event_id INTEGER PRIMARY KEY, amount DECIMAL(10,2))"
LOADS = {
    "append": (PLAIN, ["INSERT INTO {t} SELECT event_id, amount FROM batch"]),
    "insert_where_not_exists": (PLAIN, ["INSERT INTO {t} SELECT event_id, amount FROM batch b WHERE NOT EXISTS (SELECT 1 FROM {t} x WHERE x.event_id = b.event_id)"]),
    "delete_then_insert": (PLAIN, ["DELETE FROM {t} WHERE event_id IN (SELECT event_id FROM batch)", "INSERT INTO {t} SELECT event_id, amount FROM batch"]),
    "insert_on_conflict_do_nothing": (KEYED, ["INSERT INTO {t} SELECT event_id, amount FROM batch ON CONFLICT DO NOTHING"]),
    "dedupe_then_not_exists": (PLAIN, ["INSERT INTO {t} SELECT DISTINCT event_id, amount FROM batch b WHERE NOT EXISTS (SELECT 1 FROM {t} x WHERE x.event_id = b.event_id)"]),
}
BATCHES = {"clean": "(2, 50.00), (3, 75.00)", "event_twice": "(2, 50.00), (2, 50.00), (3, 75.00)"}
RIGHT = [(1, 100), (2, 50), (3, 75)]


def run(load, batch, folder, url=None):
    ddl, steps = LOADS[load]
    e = Engine(url, folder, f"{load}_{batch}")
    p = e.prefix
    e.q(f"CREATE TABLE {p}batch (file TEXT, event_id INTEGER, amount DECIMAL(10,2))")
    e.q(f"INSERT INTO {p}batch SELECT 'day2.csv', * FROM (VALUES {BATCHES[batch]}) v")
    for table, times in (("fact_events", 1), ("fact_events_reloaded", 2)):
        e.q(ddl.format(t=p + table))
        e.q(f"INSERT INTO {p}{table} VALUES (1, 100.00)")
        for _ in range(times):
            for sql in steps:
                e.q(sql.format(t=p + table).replace(" FROM batch", f" FROM {p}batch"))
    state = lambda t: [tuple(int(v) for v in r) for r in e.q(f"SELECT event_id, amount FROM {p}{t} ORDER BY 1, 2", rows=True)]
    right = {"after_load": state("fact_events") == RIGHT, "after_reload": state("fact_events_reloaded") == RIGHT}
    e.close()
    args = argparse.Namespace(source=p + "batch", key="event_id", target=p + "fact_events", file_column="file", rejected=0,
                              max_rejected_pct=None, one_row_per_key=True, replay=[f"{p}fact_events={p}fact_events_reloaded"],
                              reorder=None, spec=None, waive=["untouched", "spec_diff"], snapshot=os.path.join(folder, "none.json"), db=e.db)
    evidence = client.measure(client.Warehouse(e.db), args)
    e.drop()
    for t in evidence["replay"]:
        t["table"] = t["table"].removeprefix(p)
    return {"load": load, "batch": batch, "right": right, "evidence": evidence}


def shape(r):
    ev = r["evidence"]
    return (r["load"], r["batch"], r["right"], ev["files"], ev["keys"], [t["after_load"] == t["after_reload"] for t in ev["replay"]])

url = next((a for a in sys.argv[1:] if a.startswith(("postgres://", "postgresql://"))), None)
with tempfile.TemporaryDirectory() as d:
    runs = [run(load, batch, d) for load in LOADS for batch in BATCHES]
    pg = [run(load, batch, d, url) for load in LOADS for batch in BATCHES] if url else None
path = os.path.join(HERE, "replay_runs.json")
if "--write" in sys.argv:
    json.dump(runs, open(path, "w", encoding="utf-8"), indent=1)
assert runs == json.load(open(path, encoding="utf-8")), "replay_runs.json is stale: run with --write"
if pg:
    assert [shape(r) for r in pg] == [shape(r) for r in runs], "Postgres and DuckDB disagree"
    print("postgres: same evidence shape as duckdb in", len(pg), "runs")
for r in runs:
    print(r["load"], r["batch"], r["right"])
