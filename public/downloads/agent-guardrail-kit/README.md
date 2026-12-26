# Agent Guardrail Kit

By Leandro Calado — https://leandrocaladoferreira.com/agent-guardrail-kit

Your CLAUDE.md is not a guardrail. Anthropic's documentation says CLAUDE.md
files are context, not enforced configuration. This kit is a start: a
28-line Claude Code `PreToolUse` hook, the 22 test calls it was tested
with, and the Agent Containment Checklist from *Contain the Agent*.

## What's inside

- `guard_hook.py` — the hook. Reads the tool call as JSON on stdin;
  exit code 2 blocks the call. Python standard library only.
- `test_guard_hook.py` — 22 tool calls in pytest: 10 destructive commands
  that must be blocked, 10 normal commands that must be allowed, and
  2 known misses.
- `agent-containment-checklist.md` — the one-page release-review checklist.

## Install

1. Copy `guard_hook.py` to `.claude/hooks/guard_hook.py` in your project.
2. Register it under `hooks.PreToolUse` with `"matcher": "Bash"` in
   `.claude/settings.json`.
3. Run the tests before you trust it: `pip install pytest && pytest -q`

Test result when this kit was packaged (2026-12-26): 22 passed —
destructive calls blocked 10/10, normal calls allowed 10/10,
known misses not seen 2/2.

## Limits, in plain words

- The hook only sees the command line. A Python script that deletes rows
  internally, or `psql -f file.sql` with the DROP inside the file, passes
  unseen. Those are the 2 known misses in the test file.
- Pattern matching is not a security boundary. The real boundary is
  credentials: give the agent a database role without DDL rights, protect
  `main` on the Git server, and keep production credentials off the
  machine the agent runs on. The hook is the layer that stops the obvious
  form early, with a readable reason the model can act on.
- A rule about PII in fixtures or logs cannot be enforced by this hook at
  all; that belongs in a masking policy in the warehouse.

Full article, with the audit behind this kit:
https://leandrocaladoferreira.com/harness-engineering/claude-md-is-not-a-guardrail

The book: *Contain the Agent* —
https://leandrocaladoferreira.com/go/B0HVZ3VBTN?src=guardrail-kit
