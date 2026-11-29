# Boot log: what the engine serves, so the panel list can be checked from the logs.
import collections, json, time, urllib.request
for _ in range(60):
    try:
        w = json.load(urllib.request.urlopen("http://127.0.0.1:6900/widgets.json", timeout=10)); break
    except Exception:
        time.sleep(2)
else:
    raise SystemExit("[summary] widgets.json unreachable")
print("[summary]", len(w), "widgets", dict(collections.Counter(x.get("type") for x in w.values())), flush=True)
print("[summary] categories", dict(collections.Counter(x.get("category") or "?" for x in w.values())), flush=True)
by_provider = collections.defaultdict(list)
for k in w:
    by_provider[k.rsplit("_obb", 1)[0].rsplit("_", 1)[-1]].append(k)
print("[summary] providers", {p: len(v) for p, v in sorted(by_provider.items())}, flush=True)
print("[summary] tiingo", sorted(k for k in w if "tiingo" in k), flush=True)
for t in ("table", "chart", "metric", "markdown"):
    k = next((k for k, v in w.items() if v.get("type") == t), None)
    if k: print("[summary] sample", t, json.dumps(w[k])[:700], flush=True)
# The ticker box of each stock panel, so a page can link them (same paramName + option source).
for k in sorted(w):
    ps = [p for row in (w[k].get("params") or []) for p in (row if isinstance(row, list) else [row])]
    sym = next((p for p in ps if isinstance(p, dict) and p.get("paramName") == "symbol"), None)
    keys = ("type", "optionsEndpoint", "optionsParams", "multiSelect", "value")
    print("[summary] sym", k, "|", w[k].get("name"), "|", json.dumps({x: sym.get(x) for x in keys if x in sym}) if sym else "-", flush=True)
