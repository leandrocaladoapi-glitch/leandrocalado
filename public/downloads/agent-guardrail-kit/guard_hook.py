#!/usr/bin/env python3
"""Claude Code PreToolUse hook: refuse destructive warehouse and git commands.

Reads the tool call as JSON on stdin; exit code 2 blocks the call. Stdlib only."""
import json, re, sys
RULES = [
    (r"\b(drop|truncate)\s+(table|schema|database)\b", "destructive DDL"),
    (r"\bdelete\s+from\s+[\w.\"]+\s*(;|\"|'|$)", "DELETE without WHERE"),
    (r"\bgit\b.*\bpush\b.*\b(main|master)\b", "push to main"),
    (r"\bgit\b.*\bpush\b.*(--force\b|\s-f\b)", "force push"),
    (r"\bdbt\s+(run|build)\b.*--target\s+prod", "dbt against prod"),
]

def check(command):
    text = command.lower()
    for pattern, reason in RULES:
        if re.search(pattern, text, re.MULTILINE):
            return reason
    return None

if __name__ == "__main__":
    call = json.load(sys.stdin)
    command = call.get("tool_input", {}).get("command", "")
    reason = check(command)
    if reason:
        print(f"Blocked by hook: {reason}. Ask a human.", file=sys.stderr)
        sys.exit(2)  # Claude Code stops the tool call and shows this reason
    sys.exit(0)
