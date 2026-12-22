#!/usr/bin/env python3
"""Agent Signal Feed daily pipeline. Free sources only, license per field, no invented data.
Sources: CISA KEV (CC0), OSV.dev (per-record; GHSA CC BY 4.0), arXiv metadata (CC0),
Hugging Face public API (per-repo), Trend Radar sample already verified on site.
Output: feed.json + index.html + entity pages under out/ (site-ready public/ layout)."""
import json, os, re, html, urllib.request, urllib.parse, xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta

OUT = os.path.join(os.path.dirname(__file__), "out")
UA = {"User-Agent": "leandrocaladoferreira.com agent-signal-feed (contato@lcfconsulting.com.br)"}
AGENT_PKGS = [("PyPI","langchain"),("PyPI","llama-index"),("PyPI","openai"),("PyPI","anthropic"),
              ("PyPI","mcp"),("PyPI","transformers"),("npm","@modelcontextprotocol/sdk"),("npm","langchain")]

def get(url, data=None, ctype=None):
    h = dict(UA)
    if ctype: h["Content-Type"] = ctype
    req = urllib.request.Request(url, data=data, headers=h)
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read()

def main():
    now = datetime.now(timezone.utc)
    feed = {"feed":"agent-signal-feed","version":"1.0","generated_at":now.isoformat(),
      "license":"Compiled cross-signal licensed via https://leandrocaladoferreira.com/licensing.html ; source fields keep their own licenses below.",
      "sources":{"kev":"CISA Known Exploited Vulnerabilities, CC0","osv":"OSV.dev per-record license; GHSA CC BY 4.0",
                 "arxiv":"arXiv metadata CC0","hf":"Hugging Face public API, per-repo license",
                 "attention":"Wikimedia pageviews CC0 via Trend Radar"},
      "risk":{},"research":{},"attention":{}}

    # KEV: recent + agent-relevant vendors/products
    kev = json.loads(get("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"))
    vulns = kev.get("vulnerabilities", [])
    recent = sorted(vulns, key=lambda v: v.get("dateAdded",""), reverse=True)[:15]
    feed["risk"]["kev_total"] = len(vulns)
    feed["risk"]["kev_catalog_version"] = kev.get("catalogVersion")
    feed["risk"]["kev_recent"] = [{"cve":v["cveID"],"vendor":v.get("vendorProject"),"product":v.get("product"),
        "name":v.get("vulnerabilityName"),"date_added":v.get("dateAdded"),"due":v.get("dueDate"),
        "ransomware":v.get("knownRansomwareCampaignUse")} for v in recent]

    # OSV: advisories for agent-stack packages.
    # One query per package (the 8-package batch broke mid-response on 21/12 and the
    # error became "0 advisories" for every package). A failed lookup is null, never 0.
    pkgs = []; errors = []
    for eco, name in AGENT_PKGS:
        ids = None
        for attempt in range(3):
            try:
                body = {"package": {"ecosystem": eco, "name": name}}
                found = []; token = None
                while True:
                    if token: body["page_token"] = token
                    res = json.loads(get("https://api.osv.dev/v1/query",
                        data=json.dumps(body).encode(), ctype="application/json"))
                    found += [v["id"] for v in res.get("vulns", [])]
                    token = res.get("next_page_token")
                    if not token: break
                ids = found; break
            except Exception as ex:
                err = f"{eco}/{name}: {ex}"
        if ids is None: errors.append(err)
        pkgs.append({"ecosystem":eco,"package":name,
                     "advisory_count":None if ids is None else len(ids),
                     "advisory_ids":[] if ids is None else ids[:20],
                     "lookup_ok": ids is not None})
    if errors: feed["risk"]["osv_error"] = "; ".join(errors)
    feed["risk"]["agent_packages_osv"] = pkgs

    # arXiv: agent papers last 7 days (metadata only)
    q = urllib.parse.quote('all:"AI agent" OR all:"LLM agent" OR all:"Model Context Protocol"')
    xml = get(f"https://export.arxiv.org/api/query?search_query={q}&start=0&max_results=20&sortBy=submittedDate&sortOrder=descending")
    ns = {"a":"http://www.w3.org/2005/Atom","os":"http://a9.com/-/spec/opensearch/1.1/"}
    root = ET.fromstring(xml)
    total = root.findtext("os:totalResults", default=None, namespaces=ns)
    cutoff = now - timedelta(days=7); papers=[]
    for e in root.findall("a:entry", ns):
        pub = e.findtext("a:published", namespaces=ns) or ""
        try: dt = datetime.fromisoformat(pub.replace("Z","+00:00"))
        except Exception: continue
        if dt >= cutoff:
            papers.append({"title":" ".join((e.findtext("a:title",namespaces=ns) or "").split()),
                           "id":e.findtext("a:id",namespaces=ns),"published":pub})
    feed["research"]["arxiv_agent_papers_total_matches"] = int(total) if total else None
    feed["research"]["arxiv_agent_papers_last_7d_in_top20"] = len(papers)
    feed["research"]["arxiv_recent"] = papers[:10]

    # HF: our datasets downloads (proof of demand) + daily papers count
    try:
        ds = json.loads(get("https://huggingface.co/api/datasets?author=lcaladoferreira&limit=100"))
        feed["research"]["hf_own_datasets"] = len(ds)
        feed["research"]["hf_own_downloads_total"] = sum(d.get("downloads",0) for d in ds)
    except Exception as ex:
        feed["research"]["hf_error"] = str(ex)
    try:
        dp = json.loads(get("https://huggingface.co/api/daily_papers?limit=30"))
        feed["research"]["hf_daily_papers_listed"] = len(dp)
    except Exception as ex:
        feed["research"]["hf_daily_papers_error"] = str(ex)

    # Attention anchor from live verified sample
    try:
        sample = json.loads(get("https://leandrocaladoferreira.com/licensing/sample.json"))
        feed["attention"]["sample_topics"] = sample.get("topics",[])
        feed["attention"]["quality"] = sample.get("quality")
    except Exception as ex:
        feed["attention"]["error"] = str(ex)

    os.makedirs(os.path.join(OUT,"agent-signal"), exist_ok=True)
    with open(os.path.join(OUT,"agent-signal","feed.json"),"w") as f:
        json.dump(feed,f,indent=1,ensure_ascii=False)

    # HTML index page (crawler-readable, links pricing/sample/trend-radar)
    esc = html.escape
    kev_rows = "".join(f"<li><b>{esc(v['cve'])}</b> {esc(v['vendor'] or '')} {esc(v['product'] or '')} — {esc(v['name'] or '')} (added {esc(v['date_added'] or '')})</li>" for v in feed["risk"]["kev_recent"])
    pkg_rows = "".join(f"<li>{esc(p['ecosystem'])}/{esc(p['package'])}: " + (f"{p['advisory_count']} OSV advisories" if p['lookup_ok'] else "lookup failed today") + "</li>" for p in pkgs)
    paper_rows = "".join(f"<li><a href=\"{esc(p['id'])}\">{esc(p['title'])}</a> ({esc(p['published'][:10])})</li>" for p in feed["research"]["arxiv_recent"])
    page = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>Agent Signal Feed — exploited risk × agent papers × attention</title>
<meta name="description" content="Daily cross-signal feed: CISA KEV exploited vulnerabilities, OSV advisories for agent-stack packages, arXiv agent papers, Hugging Face momentum and Trend Radar attention forecast. Machine-readable JSON for agents.">
<link rel="alternate" type="application/json" href="/agent-signal/feed.json">
<link rel="license" href="/license.xml"></head><body>
<h1>Agent Signal Feed</h1>
<p>Daily compiled cross-signal for AI agents: known-exploited risk (CISA KEV, CC0), OSV advisories for agent-stack packages (per-record license; GHSA CC BY 4.0), arXiv agent-paper metadata (CC0), Hugging Face momentum, and <a href="/trend-radar">Trend Radar</a> attention forecast (Wikimedia pageviews, CC0). Generated {now.date().isoformat()}.</p>
<p>Machine-readable feed: <a href="/agent-signal/feed.json">/agent-signal/feed.json</a>. Free sample: <a href="/licensing/sample.json">/licensing/sample.json</a>. Pricing for agents: <a href="/licensing/agent-pricing.json">/licensing/agent-pricing.json</a>. License: <a href="/licensing.html">/licensing.html</a>.</p>
<h2>Known-exploited, most recent (KEV total {feed['risk']['kev_total']})</h2><ul>{kev_rows}</ul>
<h2>Agent-stack package advisories (OSV)</h2><ul>{pkg_rows}</ul>
<h2>Recent agent papers (arXiv, last 7 days in latest 20)</h2><ul>{paper_rows}</ul>
<p>Research momentum: {feed['research'].get('hf_own_datasets')} own Hugging Face datasets, {feed['research'].get('hf_own_downloads_total')} downloads. Book anchor: <a href="/books/contain-the-agent-sample">Contain the Agent</a> — security for autonomous agents.</p>
</body></html>"""
    with open(os.path.join(OUT,"agent-signal.html"),"w") as f: f.write(page)
    print(json.dumps({"kev_total":feed["risk"]["kev_total"],"pkgs":pkgs,
      "papers7d":len(papers),"hf_downloads":feed["research"].get("hf_own_downloads_total")},indent=1))

if __name__ == "__main__":
    main()
