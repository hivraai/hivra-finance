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
for t in ("table", "chart", "metric", "markdown"):
    k = next((k for k, v in w.items() if v.get("type") == t), None)
    if k: print("[summary] sample", t, json.dumps(w[k])[:700], flush=True)
