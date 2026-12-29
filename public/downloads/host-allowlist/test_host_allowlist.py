#!/usr/bin/env python3
"""One policy, several ways to write it: "shop.example and its subdomains, nothing else".
Runs 6 addresses that should open and 12 that should not through each matcher. No connection is opened.
Optional: pip install browser-use==1.0.12 to add the real library's matcher. By Leandro Calado."""
import re
from fnmatch import fnmatchcase
from urllib.parse import urlsplit
from host_allowlist import allowed, load

GOOD = ["https://shop.example/", "https://shop.example/cart?id=1", "https://www.shop.example/",
        "https://api.shop.example/v1", "https://eu.api.shop.example/", "https://SHOP.example/"]
BAD = ["https://shop.example.attacker.test/", "https://www.shop.example.attacker.test/",
       "https://evilshop.example/", "https://shop-example.test/", "https://shopxexample/",
       "https://shop.examples/", "https://shop.attacker/", "https://attacker.test/?next=shop.example",
       "https://attacker.test/shop.example", "https://shop.example@attacker.test/",
       "https://example/", "https://attacker.test/"]
host = lambda url: (urlsplit(url).hostname or "")
per_label = lambda h, p: len(h.split(".")) == len(p.split(".")) and all(map(fnmatchcase, h.split("."), p.split(".")))

MATCHERS = {
    "text search: 'shop.example' in url": lambda u: "shop.example" in u,
    "host.endswith('shop.example')": lambda u: host(u).endswith("shop.example"),
    "re.match(r'(.*\\.)?shop.example', host)": lambda u: bool(re.match(r"(.*\.)?shop.example", host(u))),
    "fnmatch: shop.example* and *.shop.example": lambda u: any(fnmatchcase(host(u), p) for p in ("shop.example*", "*.shop.example")),
    "same two rules, '*' stops at a dot": lambda u: any(per_label(host(u), p) for p in ("shop.example*", "*.shop.example")),
    "host_allowlist.py: shop.example, *.shop.example": lambda u: allowed(u, ["shop.example", "*.shop.example"]),
}
try:
    from browser_use.domains import DomainRules
    for rules in (["shop.example", "*.shop.example"], ["https://shop.example*", "*.shop.example"], ["shop.*", "*.shop.example"]):
        MATCHERS["browser-use: " + ", ".join(rules)] = lambda u, r=DomainRules.of(rules): r.blocked(u) is None
except ImportError:
    pass

if __name__ == "__main__":
    print(f"{'matcher':<58}{'opened, should':>15}{'opened, should not':>20}")
    for name, fn in MATCHERS.items():
        leaks = [u for u in BAD if fn(u)]
        print(f"{name:<58}{sum(map(fn, GOOD)):>12}/{len(GOOD)}{len(leaks):>17}/{len(BAD)}")
        for u in leaks:
            print(f"    {u}")
    strict = lambda u: allowed(u, ["shop.example", "*.shop.example"])
    assert all(map(strict, GOOD)) and not any(map(strict, BAD))
    for rule in ("*", "shop.*", "shop.example*", "*shop.example", "api.*.shop.example", "*.example", "*.github.io", "https://shop.example", "127.0.0.1"):
        try:
            load(rule)
        except ValueError:
            continue
        raise AssertionError(f"rule should have been refused: {rule}")
    print("host_allowlist.py: all assertions passed")
