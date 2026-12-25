"""Same 15 cases through pandas (read_html with lxml, read_csv with sep sniffing). Run: python3 -I scripts/table-extract/pandas_baseline.py
Column types are compared by family: int64 -> integer (float64 also accepted for an integer column with nulls), float64 -> number,
bool -> boolean, datetime64 -> date, object/str -> string. pandas has no Markdown reader, so that case counts as not supported."""
import io, json, math, pathlib, re
import pandas as pd

cases = json.loads((pathlib.Path(__file__).parent / "cases.json").read_text())
def fam(s, nulls):
    k = s.dtype.kind
    if k in "iu": return {"integer"}
    if k == "f": return {"number", "integer"} if nulls else {"number"}
    if k == "b": return {"boolean"}
    if k == "M": return {"date", "datetime"}
    return {"string"}
def same(a, b):
    if b is None: return a is None or (isinstance(a, float) and math.isnan(a))
    if isinstance(b, bool): return a is b or (hasattr(a, "item") and a.item() is b)
    if isinstance(b, (int, float)): 
        try: return float(a) == float(b)
        except Exception: return False
    return str(a) == b
ok = 0
for c in cases:
    fail = []
    try:
        if c["type"] == "text/html": dfs = pd.read_html(io.StringIO(c["body"]))
        elif c["type"] == "text/csv": dfs = [pd.read_csv(io.StringIO(c["body"]), sep=None, engine="python")]
        else: raise ValueError("no Markdown reader in pandas")
        want = c.get("tables", 1)
        if len(dfs) != want: fail.append(f"tables {len(dfs)}")
        df = dfs[-1]
        for i, (_, ty) in enumerate(c["columns"]):
            if i >= df.shape[1]: fail.append(f"col {i} missing"); continue
            col = df.iloc[:, i]
            if ty == "percent" or ty not in fam(col, col.isna().any()): fail.append(f"col {i}: {col.dtype}")
        for r, ci, v in c["cells"]:
            got = df.iloc[r, ci] if r < len(df) and ci < df.shape[1] else "<missing>"
            if not same(got, v): fail.append(f"cell {r},{ci}: {got!r}")
    except Exception as e:
        fail.append(type(e).__name__ + ": " + str(e)[:60])
    print("FAIL" if fail else "ok  ", c["id"], "; ".join(fail))
    ok += not fail
print(f"pandas {pd.__version__}: {ok} of {len(cases)} cases")
