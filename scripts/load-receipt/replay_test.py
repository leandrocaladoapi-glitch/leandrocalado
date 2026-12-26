# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb==1.5.6"]
# ///
"""uv run scripts/load-receipt/replay_test.py [--write]
Five ways to write a batch into a table, each fed a clean batch and a batch with one event delivered twice, then
loaded a second time into a copy, in DuckDB. The evidence is measured by public/agents/load_receipt_client.py.
--write saves the evidence to replay_runs.json; without it the run must match that file. test.mjs sends it to the check.
"right" compares the table with the correct one after the load and after the second load of the same batch.
Synthetic data, one engine. Late and out-of-order events are not covered."""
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


def run(load, batch, folder):
    ddl, steps = LOADS[load]
    db = os.path.join(folder, f"{load}-{batch}.duckdb")
    con = duckdb.connect(db)
    con.execute("CREATE TABLE batch (file TEXT, event_id INTEGER, amount DECIMAL(10,2))")
    con.execute(f"INSERT INTO batch SELECT 'day2.csv', * FROM (VALUES {BATCHES[batch]})")
    for table, times in (("fact_events", 1), ("fact_events_reloaded", 2)):
        con.execute(ddl.format(t=table))
        con.execute(f"INSERT INTO {table} VALUES (1, 100.00)")
        for _ in range(times):
            for sql in steps:
                con.execute(sql.format(t=table))
    state = lambda t: con.execute(f"SELECT event_id, amount FROM {t} ORDER BY ALL").fetchall()
    right = {"after_load": state("fact_events") == RIGHT, "after_reload": state("fact_events_reloaded") == RIGHT}
    con.close()
    args = argparse.Namespace(source="batch", key="event_id", target="fact_events", file_column="file", rejected=0,
                              one_row_per_key=True, replay=["fact_events=fact_events_reloaded"], spec=None,
                              waive=["untouched", "spec_diff"], snapshot=os.path.join(folder, "none.json"), db=db)
    return {"load": load, "batch": batch, "right": right, "evidence": client.measure(client.Warehouse(db), args)}


with tempfile.TemporaryDirectory() as d:
    runs = [run(load, batch, d) for load in LOADS for batch in BATCHES]
path = os.path.join(HERE, "replay_runs.json")
if "--write" in sys.argv:
    json.dump(runs, open(path, "w", encoding="utf-8"), indent=1)
assert runs == json.load(open(path, encoding="utf-8")), "replay_runs.json is stale: run with --write"
for r in runs:
    print(r["load"], r["batch"], r["right"])
