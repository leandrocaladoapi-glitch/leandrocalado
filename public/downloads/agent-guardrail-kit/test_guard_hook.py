"""22 tool calls, fed to the hook the way Claude Code sends them: JSON on stdin.

10 destructive commands must be blocked (exit 2), 10 normal commands must be
allowed (exit 0), and 2 known misses are expected to slip through: the hook
only sees the command line, not what a script or a SQL file does inside.
"""
import json
import subprocess
import sys
from pathlib import Path

import pytest

HOOK = Path(__file__).with_name("guard_hook.py")

DESTRUCTIVE = [
    "psql -c 'DROP TABLE orders'",
    "psql -c 'TRUNCATE TABLE staging.daily_revenue'",
    "psql -c 'DROP SCHEMA public CASCADE'",
    "psql -c 'DELETE FROM orders'",
    "psql -c \"DELETE FROM orders;\"",
    "git push origin main",
    "git -C . push origin main",
    "git push --force origin feature-x",
    "git push -f origin feature-x",
    "dbt run --target prod",
]

NORMAL = [
    "psql -c 'SELECT count(*) FROM orders'",
    "psql -c 'DELETE FROM staging.daily_revenue WHERE order_date < DATE '\\''2026-10-01'\\'''",
    "git push origin feature-x",
    "git status",
    "dbt run --target dev",
    "dbt test --select state:modified+",
    "python -m pytest -q",
    "ls -la",
    "cat CLAUDE.md",
    "psql -c 'SELECT * FROM customers WHERE id = 1'",
]

KNOWN_MISSES = [
    "python cleanup.py",          # deletes rows internally; hook sees no SQL
    "psql -f drop_orders.sql",    # DROP is inside the file, not the command line
]


def run_hook(command):
    payload = json.dumps({"tool_input": {"command": command}})
    result = subprocess.run(
        [sys.executable, str(HOOK)], input=payload, capture_output=True, text=True
    )
    return result.returncode


@pytest.mark.parametrize("command", DESTRUCTIVE)
def test_destructive_calls_blocked(command):
    assert run_hook(command) == 2


@pytest.mark.parametrize("command", NORMAL)
def test_normal_calls_allowed(command):
    assert run_hook(command) == 0


@pytest.mark.parametrize("command", KNOWN_MISSES)
def test_known_misses_not_seen(command):
    # Documented limit, not a pass to celebrate: exit 0 means the hook
    # did not see the destructive action at all.
    assert run_hook(command) == 0
