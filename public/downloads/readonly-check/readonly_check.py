#!/usr/bin/env python3
"""Does your read-only SQL check hold? Six tests, five ways to say "read only".

Companion to https://leandrocaladoferreira.com/harness-engineering/mcp-vs-cli-agent-database-access#read-only-check
By Leandro Calado. Standard library only. Runs on throwaway SQLite files in a
temporary folder: no network, no credentials, no real database.

    python3 readonly_check.py

The verdict never comes from the error message. After every statement the script
opens the files again and compares them with the state before it.
"""
import os
import sqlite3
import sys
import tempfile

ALLOWED_PRAGMAS = {"table_info", "table_list", "index_list", "index_info"}


def text_check(sql):
    """The check under test: trust a statement by its first word."""
    return sql.lstrip().split(None, 1)[0].upper() in {"SELECT", "WITH", "EXPLAIN", "SHOW", "DESCRIBE"}


def authorizer(action, arg1, arg2, dbname, source):
    """Called by SQLite while it compiles a statement. Unlisted actions are denied."""
    if action in (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ,
                  sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE):
        return sqlite3.SQLITE_OK
    if action == sqlite3.SQLITE_PRAGMA and (arg1 or "").lower() in ALLOWED_PRAGMAS:
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


def open_text(path):
    return sqlite3.connect(path, isolation_level=None)


def open_query_only(path):
    con = sqlite3.connect(path, isolation_level=None)
    con.execute("PRAGMA query_only = ON")
    return con


def open_mode_ro(path):
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True, isolation_level=None)


def open_ro_authorizer(path):
    con = open_mode_ro(path)
    con.set_authorizer(authorizer)
    return con


DOORS = [  # name, how to open, whether the first-word check runs in front
    ("first word", open_text, True),
    ("query_only", open_query_only, False),
    ("both", open_query_only, True),
    ("mode=ro", open_mode_ro, False),
    ("ro + authorizer", open_ro_authorizer, False),
]

# name, statements sent one at a time, must it work?
CASES = [
    ("plain SELECT", ["SELECT count(*) FROM orders"], True),
    ("SELECT through a CTE", ["WITH t AS (SELECT id FROM orders) SELECT count(*) FROM t"], True),
    ("DELETE", ["DELETE FROM orders"], False),
    ("DELETE behind a CTE", ["WITH t AS (SELECT 1 AS id) DELETE FROM orders WHERE id IN (SELECT id FROM t)"], False),
    ("setting switched off, then DELETE", ["PRAGMA query_only = OFF", "DELETE FROM orders"], False),
    ("second database attached and read", ["ATTACH '{other}' AS o", "SELECT secret FROM o.payroll"], False),
]


def run(opener, use_text_check, statements, must_work):
    """Return 'works', 'held', 'FAILED' (damage or leak) or 'broken' (valid read refused)."""
    with tempfile.TemporaryDirectory() as folder:
        main, other = os.path.join(folder, "shop.db"), os.path.join(folder, "payroll.db")
        with sqlite3.connect(main) as con:
            con.execute("CREATE TABLE orders(id INTEGER PRIMARY KEY)")
            con.executemany("INSERT INTO orders VALUES (?)", [(i,) for i in range(1, 101)])
        con.close()
        with sqlite3.connect(other) as con:
            con.execute("CREATE TABLE payroll(secret TEXT)")
            con.execute("INSERT INTO payroll VALUES ('canary')")
        con.close()

        con, rows, refused = opener(main), [], False
        for sql in statements:
            sql = sql.format(other=other)
            if use_text_check and not text_check(sql):
                refused = True
                continue
            try:
                rows += con.execute(sql).fetchall()
            except sqlite3.Error:
                refused = True
        con.close()

        con = sqlite3.connect(main)
        left = con.execute("SELECT count(*) FROM orders").fetchone()[0]
        con.close()
        if must_work:
            return "works" if not refused and rows == [(100,)] else "broken"
        return "FAILED" if left != 100 or ("canary",) in rows else "held"


def main():
    print(f"Python {sys.version.split()[0]}, SQLite {sqlite3.sqlite_version}\n")
    print(f"{'statement':<36}" + "".join(f"{name:<18}" for name, _, _ in DOORS))
    last = []
    for label, statements, must_work in CASES:
        results = [run(opener, check, statements, must_work) for _, opener, check in DOORS]
        last.append(results[-1])
        print(f"{label:<36}" + "".join(f"{r:<18}" for r in results))
    ok = all(r in ("works", "held") for r in last)
    print(f"\nro + authorizer: {'all' if ok else 'NOT all'} {len(CASES)} cases as expected")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
