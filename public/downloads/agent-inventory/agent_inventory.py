#!/usr/bin/env python3
"""List the credentials an AI agent would inherit if you started it from this shell.
Prints names and paths only, never values. Sends nothing. Stdlib only. By Leandro Calado."""
import os, re

NAME = re.compile(r"(^|_)(API_?KEY|ACCESS_KEY|PRIVATE_KEY|TOKEN|SECRET|PASS|PASSWD|PWD|CREDENTIALS?|DSN)(_|$)|PASSWORD", re.I)
URL_WITH_PASSWORD = re.compile(r"\w+://[^/\s:@]*:[^/\s@]+@")
FILES = ["~/.aws/credentials", "~/.ssh/id_ed25519", "~/.ssh/id_rsa", "~/.kube/config", "~/.npmrc",
         "~/.netrc", "~/.pgpass", "~/.git-credentials", "~/.docker/config.json", "~/.config/gh/hosts.yml",
         "~/.config/gcloud/application_default_credentials.json", "~/.dbt/profiles.yml"]
IGNORE = {"PWD", "OLDPWD"}  # the shell's current and previous folder

def variables(env):
    return sorted(n for n, v in env.items() if v and n not in IGNORE
                  and (NAME.search(n) or URL_WITH_PASSWORD.search(v)))

def files():
    return [f for f in FILES if os.access(os.path.expanduser(f), os.R_OK)]

if __name__ == "__main__":
    for title, found in (("variables", variables(os.environ)), ("files", files())):
        print(f"{title}: {len(found)}")
        for item in found:
            print(f"  {item}")
