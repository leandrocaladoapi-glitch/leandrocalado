#!/usr/bin/env python3
"""Which of your Claude Code skills reach the model without a description?

By Leandro Calado. https://leandrocaladoferreira.com/income-skills/claude-skills-not-triggering

  python3 skill_listing_check.py                            your ~/.claude/skills
  python3 skill_listing_check.py --model claude-haiku-4-5   the same, for another model
  python3 skill_listing_check.py --skills .claude/skills    another folder
  python3 skill_listing_check.py --fraction 0.03            try a bigger budget before you change your settings
  python3 skill_listing_check.py --fake 40 --chars 100      40 made-up skills, 100-character descriptions

It copies the skills to a temporary folder, starts Claude Code there with a fake key, and points it at a small server
on your own machine. The server keeps the request and answers with an error, so no model runs and nothing is charged.
Needs Python 3.9+ and the `claude` command. Plugins, MCP servers and how often you used each skill are not copied.
"""
import argparse, http.server, json, os, pathlib, shutil, subprocess, tempfile, threading

a = argparse.ArgumentParser()
a.add_argument("--skills", default="~/.claude/skills"); a.add_argument("--model")
a.add_argument("--fake", type=int); a.add_argument("--chars", type=int, default=100)
a.add_argument("--fraction", type=float, help="try a value for skillListingBudgetFraction, for example 0.03")
o = a.parse_args()
seen = []

class Server(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        if "count_tokens" not in self.path:
            seen.append(body)
        self.send_response(400); self.send_header("content-type", "application/json"); self.end_headers()
        self.wfile.write(b'{"type":"error","error":{"type":"invalid_request_error","message":"local check"}}')
    def do_GET(self): self.do_POST()
    def do_HEAD(self): self.send_response(200); self.end_headers()
    def log_message(self, *_): pass

def texts(x):
    if isinstance(x, str): yield x
    elif isinstance(x, (list, dict)):
        for i in (x.values() if isinstance(x, dict) else x): yield from texts(i)

with tempfile.TemporaryDirectory() as tmp:
    cfg, work = pathlib.Path(tmp, ".claude"), pathlib.Path(tmp, "work"); work.mkdir(); to = cfg / "skills"
    if o.fake is not None:
        for i in range(o.fake):
            d = to / f"made-up-{i:03}"; d.mkdir(parents=True)
            text = (f"Handles made-up job {i}. Use when the user asks for it. " + "word " * 400)[:o.chars - 1].rstrip().ljust(o.chars - 1, "x") + "."
            (d / "SKILL.md").write_text(f"---\nname: made-up-{i:03}\ndescription: {text}\n---\nDo job {i}.\n")
    else:
        src = pathlib.Path(o.skills).expanduser(); to.mkdir(parents=True)
        for f in src.glob("*/SKILL.md"):
            (to / f.parent.name).mkdir(); shutil.copy(f, to / f.parent.name / "SKILL.md")
    mine = {p.name for p in to.iterdir()} if to.exists() else set()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Server); threading.Thread(target=srv.serve_forever, daemon=True).start()
    env = {k: os.environ[k] for k in ("PATH", "SYSTEMROOT", "LANG") if k in os.environ}
    env.update(HOME=tmp, USERPROFILE=tmp, CLAUDE_CONFIG_DIR=str(cfg), ANTHROPIC_API_KEY="local-check",
               ANTHROPIC_BASE_URL=f"http://127.0.0.1:{srv.server_port}", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1")
    if o.fraction: (cfg / "settings.json").write_text(json.dumps({"skillListingBudgetFraction": o.fraction}))
    cmd = [shutil.which("claude") or "claude", "-p", "hello"] + (["--model", o.model] if o.model else [])
    subprocess.run(cmd, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180)
    srv.shutdown()

MARK = "available for use with the Skill tool"
for raw in seen:
    try: req = json.loads(raw)
    except ValueError: continue
    hit = next((t for t in texts([req.get("messages"), req.get("system")]) if MARK in t), None)
    if hit: break
else:
    raise SystemExit("No skill listing in the request. Is Claude Code installed and up to date?")
lines = [l[2:] for l in hit.split(MARK, 1)[1].split("</system-reminder>")[0].splitlines() if l.startswith("- ")]
ours = [l for l in lines if l.split(":")[0].strip() in mine]
bare = sorted(l.strip() for l in ours if ":" not in l)
print(f"Model: {req.get('model')}")
print(f"Your skills listed: {len(ours)} of {len(mine)}. Claude Code's own: {len(lines) - len(ours)}.")
print(f"Your skills with no description: {len(bare)}")
for n in bare: print("  " + n)
