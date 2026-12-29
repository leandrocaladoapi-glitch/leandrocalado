#!/usr/bin/env python3
"""Host allowlist for AI agents: strict rules, checked when they are loaded.
A rule is an exact host ("shop.example") or every subdomain of one ("*.shop.example").
Any other use of "*" is an error. Stdlib only, opens no connection. By Leandro Calado."""
import re, sys
from urllib.parse import urlsplit

LABEL = re.compile(r"[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?")
PORTS = {"http": 80, "https": 443}
# Anyone can get a name under these. Examples only: the Public Suffix List has the rest.
SHARED = {"github.io", "vercel.app", "netlify.app", "pages.dev", "workers.dev", "herokuapp.com",
          "web.app", "s3.amazonaws.com", "blob.core.windows.net"}

def host_labels(host):
    labels = host.lower().removesuffix(".").split(".")
    if len(labels) < 2 or not all(LABEL.fullmatch(label) for label in labels):
        raise ValueError(f"not a plain ASCII host name: {host!r}")
    if labels[-1].isdigit() or labels[-1].startswith("0x"):
        raise ValueError(f"IP address, not a name: {host!r}")
    return labels

def load(rule):
    """Return (labels, subdomains_only), or raise ValueError with the reason."""
    subdomains = rule.startswith("*.")
    name = rule[2:] if subdomains else rule
    if "*" in name:
        raise ValueError(f"{rule!r}: '*' is only allowed as a leading '*.'")
    labels = host_labels(name)
    if subdomains and ".".join(labels) in SHARED:
        raise ValueError(f"{rule!r}: anyone can register a name under {name}")
    return labels, subdomains

def allowed(url, rules):
    if re.search(r"[\s\\\x00-\x1f]", url):
        return False
    try:
        u = urlsplit(url)
        if u.scheme not in PORTS or u.username is not None or u.port not in (None, PORTS[u.scheme]):
            return False
        host = host_labels(u.hostname or "")
    except ValueError:
        return False
    for labels, subdomains in map(load, rules):
        if host == labels and not subdomains:
            return True
        if subdomains and len(host) > len(labels) and host[-len(labels):] == labels:
            return True
    return False

if __name__ == "__main__":  # python3 host_allowlist.py '*.shop.example' 'https://shop.example*'
    bad = 0
    for rule in sys.argv[1:]:
        try:
            load(rule); print(f"ok      {rule}")
        except ValueError as e:
            bad += 1; print(f"REFUSED {e}")
    sys.exit(bool(bad))
