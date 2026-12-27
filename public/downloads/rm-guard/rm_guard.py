#!/usr/bin/env python3
"""Claude Code PreToolUse hook: recursive rm only inside <project>/target.
Refuses what it cannot resolve. Reads JSON on stdin; exit 2 blocks. Stdlib only."""
import json, os, re, shlex, sys

def check(command, cwd, project):
    if not re.search(r"\brm\b", command):
        return None
    try:
        lexer = shlex.shlex(command.replace("\n", ";"), posix=True, punctuation_chars=True)
        lexer.whitespace_split, lexer.commenters = True, ""
        words = list(lexer)
    except ValueError:
        return "cannot parse a command that mentions rm"
    allowed = os.path.join(os.path.realpath(project), "target")
    for i, word in enumerate(words):
        if re.search(r"\brm\s", word):
            return "rm hidden inside a quoted string"
        if os.path.basename(word) != "rm":
            continue
        args = []
        for arg in words[i + 1:]:
            if set(arg) <= set("();<>|&"):
                break
            args.append(arg)
        flags = [a for a in args if a.startswith("-")]
        if not any(f == "--recursive" or re.match(r"-[a-zA-Z]*[rR]", f) for f in flags):
            continue
        if "cd" in words[:i] or "pushd" in words[:i]:
            return "recursive rm after cd"
        if len(args) == len(flags):
            return "recursive rm with no visible path"
        for arg in args:
            if arg in flags:
                continue
            if re.search(r"[$`*?\[{~]", arg):
                return f"recursive rm on an unresolved path: {arg}"
            path = os.path.realpath(os.path.join(cwd, arg))
            if path != allowed and not path.startswith(allowed + os.sep):
                return f"recursive rm outside target/: {path}"
    return None

if __name__ == "__main__":
    call = json.load(sys.stdin)
    cwd = call.get("cwd") or os.getcwd()
    project = os.environ.get("CLAUDE_PROJECT_DIR") or cwd  # cwd moves when Claude runs cd
    reason = check(call.get("tool_input", {}).get("command", ""), cwd, project)
    if reason:
        print(f"Blocked by hook: {reason}. Write the full path or ask a human.", file=sys.stderr)
        sys.exit(2)
