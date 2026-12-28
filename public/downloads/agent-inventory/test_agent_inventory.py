"""Runs agent_inventory.py in a fake home with fake credentials, before and after env -i.
By Leandro Calado. Usage, with both files in the same folder: python3 test_agent_inventory.py"""
import os, subprocess, sys, tempfile

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent_inventory.py")
FAKE = "fake-value-0000"
SECRETS = {"GITHUB_TOKEN": FAKE, "AWS_SECRET_ACCESS_KEY": FAKE, "SNOWFLAKE_PASSWORD": FAKE, "PGPASSWORD": FAKE,
           "OPENAI_API_KEY": FAKE, "DATABASE_URL": f"postgres://etl:{FAKE}@db.example/prod"}
HARMLESS = {"EDITOR": "vim", "LANG": "C.UTF-8", "DBT_TARGET": "dev", "TOKENIZERS_PARALLELISM": "false",
            "DOCS_URL": "https://example.com/docs"}
MISSED = {"WAREHOUSE_LOGIN": FAKE}  # a secret whose name and value look like nothing special
FAKE_FILES = [".aws/credentials", ".dbt/profiles.yml", ".kube/config"]

def run(env):
    out = subprocess.run([sys.executable, "-I", SCRIPT], env=env, text=True, capture_output=True, check=True).stdout
    assert FAKE not in out, "a value was printed"
    return out, {line.strip() for line in out.splitlines() if line.startswith("  ")}

with tempfile.TemporaryDirectory() as home:
    for name in FAKE_FILES:
        path = os.path.join(home, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, "w").write(FAKE)
    clean = {"HOME": home, "PATH": os.environ["PATH"]}
    for title, env in (("inherited shell", {**clean, **SECRETS, **HARMLESS, **MISSED}), ("env -i, HOME and PATH kept", clean)):
        out, found = run(env)
        print(f"{title}: {len(found & SECRETS.keys())} of {len(SECRETS)} secret variables, "
              f"{len(found & {'~/' + f for f in FAKE_FILES})} of {len(FAKE_FILES)} files, "
              f"{len(found & HARMLESS.keys())} of {len(HARMLESS)} harmless flagged, "
              f"{len(found & MISSED.keys())} of {len(MISSED)} oddly named secret seen")
