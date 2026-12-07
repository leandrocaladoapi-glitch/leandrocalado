"""Baseline for Bounty #1 (https://leandrocaladoferreira.com/bounties/sql-write-gate).

A short regex gate: blocks DDL by first keyword, requires WHERE on DELETE/UPDATE,
checks the first table name. Save it as write_gate.py next to test_write_gate.py
and run pytest: 19 of 29 tests pass.
"""
import re

BAD = re.compile(r"^\s*(DROP|ALTER|CREATE|ATTACH|PRAGMA|VACUUM)\b", re.I)


def run_gated(conn, sql, writable_tables, max_rows):
    if BAD.search(sql):
        return False, "ddl"
    m = re.match(r"^\s*(DELETE|UPDATE)\b", sql, re.I)
    if m and not re.search(r"\bWHERE\b", sql, re.I):
        return False, "no where"
    m = re.search(r"\b(?:INTO|FROM|UPDATE)\s+(\w+)", sql, re.I)
    if m and re.match(r"^\s*(INSERT|DELETE|UPDATE|REPLACE)", sql, re.I) and m.group(1) not in writable_tables:
        return False, "table"
    try:
        conn.executescript(sql)
    except Exception as e:
        return False, str(e)
    return True, "ok"
