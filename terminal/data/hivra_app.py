"""HIVRA Terminal data engine: the stock OpenBB Platform API with one adapter for the terminal.

FINOS Workspace (alpha) draws `table` and `chart` panels through widget plugins, and a plugin only
accepts a closed schema for a panel's extra `data` settings. OpenBB's widgets.json carries open
column hints there, so this adapter drops them (the HIVRA table plugin derives the columns from
the rows) and leaves out panel types the terminal cannot draw. Nothing else changes.
"""
import json

from fastapi.responses import JSONResponse

DRAWN = {"table", "chart", "markdown", "html", "newsfeed", "pdf", "iframe"}
RESERVED_PARAMS = {"theme", "raw"}


def _params(params):
    out = []
    for p in params or []:
        if isinstance(p, list):
            row = [x for x in p if isinstance(x, dict) and x.get("paramName") not in RESERVED_PARAMS]
            if row:
                out.append(row)
        elif isinstance(p, dict) and p.get("paramName") not in RESERVED_PARAMS:
            out.append(p)
    return out


def adapt(widgets: dict) -> dict:
    out = {}
    for key, w in widgets.items():
        if not isinstance(w, dict) or w.get("type") not in DRAWN:
            continue
        w = dict(w)
        if w["type"] in ("table", "chart"):
            w.pop("data", None)
        w.pop("mcp_tool", None)
        w["params"] = _params(w.get("params"))
        out[key] = w
    return out


def create_app():
    from openbb_core.api.rest_api import app

    @app.middleware("http")
    async def terminal_adapter(request, call_next):
        response = await call_next(request)
        if request.url.path != "/widgets.json" or response.status_code != 200:
            return response
        body = b"".join([chunk async for chunk in response.body_iterator])
        try:
            return JSONResponse(adapt(json.loads(body)))
        except Exception as exc:  # never break the catalogue on an adapter bug
            print("[adapter] widgets.json passthrough:", exc, flush=True)
            return JSONResponse(json.loads(body))

    return app
