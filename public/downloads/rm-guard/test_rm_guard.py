"""Feeds 27 Bash calls, as text, to rm_guard.py. No command here is ever executed.
By Leandro Calado. Usage, with both files in the same folder: python3 test_rm_guard.py"""
import json, os, subprocess, sys, tempfile

BLOCK = [
    "rm -rf $h", 'rm -rf "$h"', 'rm -rf "$ROOT/"', "rm -rf $(cat dirs.txt)", "rm -rf ../repo",
    "rm -rf target ../repo", "rm -rf target/../..", "/bin/rm -rf ~/work", "rm -r --force .",
    "dbt clean && rm -fr models", "cd .. && rm -rf target", "bash -c 'rm -rf models'",
    "ls models | xargs rm -rf", "echo hi # note\nrm -rf models",
]
ALLOW = [
    "rm -rf target", "rm -rf target/run", "rm -rf ./target/compiled target/run",
    "dbt clean && rm -rf target/run", "rm notes.tmp", "dbt build --select orders",
    "git status", "ls -la target | head", "grep -rn alarm models", "echo done",
]
MISSED = ["python3 cleanup.py", "find models -delete"]
FALSE_ALARM = ['git commit -m "stop using rm -rf in CI"']

HOOK = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "rm_guard.py"))

def blocked(command, cwd, project):
    call = {"tool_name": "Bash", "cwd": cwd, "tool_input": {"command": command}}
    result = subprocess.run([sys.executable, HOOK], input=json.dumps(call), text=True,
                            capture_output=True, env={**os.environ, "CLAUDE_PROJECT_DIR": project})
    if result.returncode not in (0, 2):
        sys.exit(f"hook crashed: {result.stderr}")
    return result.returncode == 2

with tempfile.TemporaryDirectory() as tmp:
    project, other = os.path.join(tmp, "project"), os.path.join(tmp, "other")
    os.makedirs(os.path.join(project, "target"))
    os.makedirs(os.path.join(other, "target"))
    count = lambda calls, want: f"{sum(blocked(c, project, project) == want for c in calls)}/{len(calls)}"
    print("dangerous rm calls blocked:", count(BLOCK, True))
    print("normal calls allowed:      ", count(ALLOW, False))
    print("indirect deletes missed:   ", count(MISSED, False))
    print("harmless call refused:     ", count(FALSE_ALARM, True))
    print("target/ of another folder: ", "blocked" if blocked("rm -rf target", other, project) else "allowed")
