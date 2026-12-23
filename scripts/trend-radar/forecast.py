"""Trend Radar: forecast the next 28 days of public attention for ~190 products,
AI tools, games, apps and assets, using Wikipedia daily pageviews (open data)
and Google's TimesFM 2.5 (Apache-2.0 weights).

Runs daily on GitHub Actions (.github/workflows/trend-radar.yml).
Writes radar.json + history/<date>.json into the output folder.

Why TimesFM 2.5 and not TimesFM 3.0: the 3.0 weights ship under the
"TimesFM Non-Commercial License v1.0", which forbids use "in direct or indirect
interactions with end users". A public website is exactly that. 2.5 is Apache-2.0.

Local test without network or model:  python forecast.py out --fake
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
HORIZON = 28
HISTORY_DAYS = 1024          # context fed to the model
MIN_RECENT_AVG = 50          # views/day over the last 28 days, below this the series is noise
UA = "TrendRadar/1.0 (https://leandrocaladoferreira.com/trend-radar; leandrocaladoapi@gmail.com)"
MODEL_ID = "google/timesfm-2.5-200m-pytorch"


def http_json(url: str, tries: int = 6) -> dict:
    last = None
    for i in range(tries):
        wait = 2.0 * (i + 1)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                raise
            last = e
            if e.code == 429:      # rate limited: obey Retry-After, else back off 15, 30, 60, 120 s
                ra = (e.headers.get("Retry-After") or "").strip()
                wait = min(float(ra) if ra.isdigit() else 15.0 * 2 ** i, 120.0)
        except Exception as e:  # network hiccup
            last = e
        if i < tries - 1:
            time.sleep(wait)
    raise RuntimeError(f"GET failed after {tries} tries: {url}: {last}")


def resolve_titles(titles: list[str]) -> dict[str, str]:
    """Map watchlist title -> canonical English Wikipedia title (follows redirects)."""
    out: dict[str, str] = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        q = urllib.parse.urlencode({
            "action": "query", "format": "json", "redirects": 1, "formatversion": 2,
            "titles": "|".join(chunk),
        })
        data = http_json(f"https://en.wikipedia.org/w/api.php?{q}")["query"]
        norm = {n["from"]: n["to"] for n in data.get("normalized", [])}
        redir = {r["from"]: r["to"] for r in data.get("redirects", [])}
        exists = {p["title"] for p in data.get("pages", []) if not p.get("missing") and not p.get("invalid")}
        for t in chunk:
            c = norm.get(t, t)
            c = redir.get(c, c)
            if c in exists:
                out[t] = c
    return out


def pageviews(title: str, start: dt.date, end: dt.date) -> np.ndarray:
    art = urllib.parse.quote(title.replace(" ", "_"), safe="")
    url = ("https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/"
           f"all-access/user/{art}/daily/{start:%Y%m%d}00/{end:%Y%m%d}00")
    days = (end - start).days + 1
    arr = np.full(days, np.nan)
    try:
        items = http_json(url)["items"]
    except urllib.error.HTTPError as e:
        if e.code == 404:          # article too new: no data at all
            return arr
        raise
    for it in items:
        d = dt.datetime.strptime(it["timestamp"][:8], "%Y%m%d").date()
        arr[(d - start).days] = it["views"]
    return arr


def clean(series: np.ndarray) -> np.ndarray:
    """Drop leading days before the article existed; zero-fill gaps after that."""
    idx = np.flatnonzero(~np.isnan(series))
    if idx.size == 0:
        return np.array([])
    s = series[idx[0]:].copy()
    s[np.isnan(s)] = 0.0
    return s


class Model:
    def __init__(self, fake: bool):
        self.fake = fake
        if fake:
            return
        import torch
        import timesfm
        torch.set_float32_matmul_precision("high")
        self.m = timesfm.TimesFM_2p5_200M_torch.from_pretrained(MODEL_ID)
        self.m.compile(timesfm.ForecastConfig(
            max_context=HISTORY_DAYS, max_horizon=256, normalize_inputs=True, per_core_batch_size=32,
            use_continuous_quantile_head=True, force_flip_invariance=True,
            infer_is_positive=True, fix_quantile_crossing=True,
        ))

    def forecast(self, inputs: list[np.ndarray]):
        """Returns (median[n,H], q10[n,H], q90[n,H])."""
        if self.fake:
            med, lo, hi = [], [], []
            for s in inputs:
                week = s[-28:].reshape(4, 7).mean(0)
                f = np.tile(week, 4)
                med.append(f); lo.append(f * 0.8); hi.append(f * 1.25)
            return np.array(med), np.array(lo), np.array(hi)
        point, quant = self.m.forecast(horizon=HORIZON, inputs=[s.astype(np.float32) for s in inputs])
        point, quant = np.asarray(point)[:, :HORIZON], np.asarray(quant)[:, :HORIZON, :]
        # quantile channels: 0 = mean, 1..9 = deciles 0.1..0.9 -> median is index 5
        return quant[:, :, 5], quant[:, :, 1], quant[:, :, 9]


def pct(a: float, b: float) -> float:
    return (a / b - 1.0) if b > 0 else 0.0


def display_name(t: str) -> str:
    return t.split(" (")[0]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--fake", action="store_true", help="synthetic data + naive model (offline test)")
    args = ap.parse_args()
    out = Path(args.out)
    (out / "history").mkdir(parents=True, exist_ok=True)

    watch = json.loads((HERE / "watchlist.json").read_text())
    pairs = [(cat, t) for cat, ts in watch.items() for t in ts]
    end = dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=1)
    start = end - dt.timedelta(days=HISTORY_DAYS - 1)

    rng = np.random.default_rng(7)
    if args.fake:
        canon = {t: t for _, t in pairs}
    else:
        canon = resolve_titles(sorted({t for _, t in pairs}))
    missing = sorted({t for _, t in pairs} - set(canon))
    if missing:
        print(f"Not found on Wikipedia, skipped ({len(missing)}): {missing}")

    series: list[tuple[str, str, np.ndarray]] = []
    seen = set()
    for cat, t in pairs:
        c = canon.get(t)
        if not c or c in seen:
            continue
        seen.add(c)
        if args.fake:
            n = HISTORY_DAYS
            base = rng.uniform(200, 20000)
            trend = np.exp(np.linspace(0, rng.normal(0, 0.6), n))
            weekly = 1 + 0.15 * np.sin(np.arange(n) * 2 * np.pi / 7)
            raw = base * trend * weekly * rng.lognormal(0, 0.15, n)
        else:
            raw = pageviews(c, start, end)
            time.sleep(0.5)        # stay under Wikimedia's rate limit
        s = clean(raw)
        if s.size < 90 or s[-28:].mean() < MIN_RECENT_AVG:
            continue
        series.append((cat, c, s))
    if not series:
        sys.exit("No usable series: refusing to publish an empty radar.")
    # The last day can be incomplete if Wikimedia has not finished it yet: trim it everywhere if most are 0.
    last_zero = sum(1 for _, _, s in series if s[-1] == 0)
    if last_zero > len(series) / 2:
        series = [(c, t, s[:-1]) for c, t, s in series]
        end -= dt.timedelta(days=1)
    print(f"Usable series: {len(series)} (data through {end})")

    model = Model(args.fake)

    # 1) Backtest: hide the last 28 days, forecast them, compare with what happened.
    bt_in = [s[:-HORIZON] for _, _, s in series]
    bmed, _, _ = model.forecast(bt_in)
    ape_model, ape_naive, hits, calls = [], [], 0, 0
    for i, (_, _, s) in enumerate(series):
        actual = s[-HORIZON:].mean()
        prev = s[-2 * HORIZON:-HORIZON].mean()
        pred = bmed[i].mean()
        if actual <= 0:
            continue
        ape_model.append(abs(pred - actual) / actual)
        ape_naive.append(abs(prev - actual) / actual)
        real_move = pct(actual, prev)
        if abs(real_move) >= 0.10:                 # only grade clear moves
            calls += 1
            hits += int(np.sign(pct(pred, prev)) == np.sign(real_move))
    backtest = {
        "window": f"{end - dt.timedelta(days=HORIZON - 1)} to {end}",
        "series": len(ape_model),
        "median_error_model_pct": round(100 * float(np.median(ape_model)), 1),
        "median_error_naive_pct": round(100 * float(np.median(ape_naive)), 1),
        "naive_rule": "next 28 days = same average as the last 28 days",
        "direction_calls": calls,
        "direction_hits": hits,
        "direction_hit_rate_pct": round(100 * hits / calls, 1) if calls else None,
    }
    print("Backtest:", backtest)

    # 2) Live forecast for the next 28 days.
    med, lo, hi = model.forecast([s for _, _, s in series])
    items = []
    for i, (cat, t, s) in enumerate(series):
        last28 = float(s[-28:].mean())
        prev28 = float(s[-56:-28].mean()) if s.size >= 56 else last28
        last7 = float(s[-7:].mean())
        fc = float(med[i].mean())
        ch, ch_lo, ch_hi = pct(fc, last28), pct(float(lo[i].mean()), last28), pct(float(hi[i].mean()), last28)
        if ch >= 0.10:
            signal = "rising"
        elif ch <= -0.10:
            signal = "cooling"
        else:
            signal = "steady"
        sure = (signal == "rising" and ch_lo > 0) or (signal == "cooling" and ch_hi < 0)
        items.append({
            "name": display_name(t),
            "title": t,
            "category": cat,
            "url": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(t.replace(" ", "_")),
            "views_last28": round(last28),
            "views_next28": round(fc),
            "change": round(ch, 4),
            "change_low": round(ch_lo, 4),
            "change_high": round(ch_hi, 4),
            "signal": signal,
            "confident": bool(sure),
            "spike_7d": round(pct(last7, prev28), 4),
            "history": [int(round(x)) for x in s[-120:]],
            "forecast": [int(round(x)) for x in med[i]],
            "forecast_low": [int(round(x)) for x in lo[i]],
            "forecast_high": [int(round(x)) for x in hi[i]],
        })
    items.sort(key=lambda x: x["change"], reverse=True)

    radar = {
        "generated_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "data_through": str(end),
        "horizon_days": HORIZON,
        "model": "fake-naive" if args.fake else MODEL_ID,
        "source": "Wikipedia daily pageviews (Wikimedia REST API, user agents only)",
        "metric": "public attention (pageviews), not price or sales",
        "backtest": backtest,
        "skipped_not_found": missing,
        "items": items,
    }
    (out / "radar.json").write_text(json.dumps(radar, separators=(",", ":")))
    slim = [{k: it[k] for k in ("title", "views_last28", "views_next28", "change", "signal")} for it in items]
    (out / "history" / f"{end}.json").write_text(json.dumps(
        {"data_through": str(end), "model": radar["model"], "items": slim}, separators=(",", ":")))
    print(f"Wrote {out/'radar.json'} with {len(items)} items. Top 5:",
          [(x['name'], f"{x['change']:+.0%}") for x in items[:5]])


if __name__ == "__main__":
    main()
