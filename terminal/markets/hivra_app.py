"""HIVRA Terminal data engine: the stock OpenBB Platform API with one adapter for the terminal.

FINOS Workspace (alpha) draws `table` and `chart` panels through widget plugins, and a plugin only
accepts a closed schema for a panel's extra `data` settings. OpenBB's widgets.json carries open
column hints there, so this adapter drops them (the HIVRA table plugin derives the columns from
the rows) and leaves out panel types the terminal cannot draw. Nothing else changes.
"""
import json

from fastapi.responses import JSONResponse, Response

DRAWN = {"table", "chart", "markdown", "html", "newsfeed", "pdf", "iframe"}
RESERVED_PARAMS = {"theme", "raw"}


VALUE_IS_TEXT = {"text", "tabs", "date", "endpoint"}


def _param(p: dict) -> dict:
    """Fit one OpenBB parameter to the terminal's stricter contract."""
    p = dict(p)
    v = p.get("value")
    if not p.get("type"):  # OpenBB's hidden fixed values (provider=...) carry no type
        p["type"] = "boolean" if isinstance(v, bool) else "number" if isinstance(v, (int, float)) else "text"
    if p["type"] in VALUE_IS_TEXT and v is not None and not isinstance(v, str):
        p["value"] = ",".join(map(str, v)) if isinstance(v, list) else str(v)
    if isinstance(p.get("options"), list):
        p["options"] = [
            {**o, "label": str(o["label"])[:200]} if isinstance(o, dict) and "label" in o else o
            for o in p["options"]
        ]
    return p


def _params(params):
    out = []
    for p in params or []:
        if isinstance(p, list):
            row = [_param(x) for x in p if isinstance(x, dict) and x.get("paramName") not in RESERVED_PARAMS]
            if row:
                out.append(row)
        elif isinstance(p, dict) and p.get("paramName") not in RESERVED_PARAMS:
            out.append(_param(p))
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
        # An optionsParams value "$name" must name a parameter of the same widget.
        flat = [x for p in w["params"] for x in (p if isinstance(p, list) else [p])]
        names = {x.get("paramName") for x in flat}
        for x in flat:
            op = x.get("optionsParams")
            if isinstance(op, dict):
                x["optionsParams"] = {
                    k: v for k, v in op.items()
                    if not (isinstance(v, str) and v.startswith("$") and v[1:] not in names)
                }
        # OpenBB's default start date is today, which shows nothing on a weekend: open on a range.
        for x in flat:
            if x.get("paramName") == "start_date" and x.get("type") == "date":
                x["value"] = "$currentDate-1w" if key.startswith("news_") else "$currentDate-1y"
        grid = w.get("gridData")
        if isinstance(grid, dict) and isinstance(grid.get("w"), (int, float)) and grid["w"] > 40:
            w["gridData"] = {**grid, "w": 40}  # the terminal's grid is 40 columns wide
        out[key] = w
    return out


def _stock_app() -> dict:
    """The "Stock" page: OpenBB panels only, all following one ticker (the Symbol group)."""
    layout = [  # 40-column grid
        ("equity_price_historical_tiingo_obb_chart", 0, 0, 26, 18),
        ("news_company_tiingo_obb", 26, 0, 14, 18),
        ("equity_fundamental_income_sec_obb", 0, 18, 20, 14),
        ("equity_fundamental_balance_sec_obb", 20, 18, 20, 14),
        ("equity_fundamental_cash_sec_obb", 0, 32, 20, 14),
        ("equity_ownership_insider_trading_sec_obb", 20, 32, 20, 14),
        ("equity_price_historical_tiingo_obb", 0, 46, 20, 14),
        ("equity_fundamental_filings_sec_obb", 20, 46, 20, 14),
    ]
    ids = [i for i, *_ in layout]
    return {
        "name": "Stock",
        "description": "One ticker, the whole company: price chart, news, financial statements, insiders and filings.",
        "img": "", "img_dark": "", "img_light": "",
        "allowCustomization": True,
        "tabs": {"": {"id": "", "name": "", "layout": [
            {"i": i, "x": x, "y": y, "w": w, "h": h, "groups": ["Symbol"]} for i, x, y, w, h in layout
        ]}},
        "groups": [{"name": "Symbol", "type": "param", "paramName": "symbol", "widgetIds": ids, "defaultValue": "AAPL"}],
        "prompts": [],
    }


def create_app():
    from openbb_core.api.rest_api import app

    @app.middleware("http")
    async def terminal_adapter(request, call_next):
        if request.url.path == "/apps.json":
            return JSONResponse([_stock_app()])
        response = await call_next(request)
        if response.status_code != 200:
            return response
        if request.query_params.get("chart", "").lower() == "true":
            # OpenBB 1.x answers a chart request with the whole result ({results, chart: {content}});
            # the chart plugin wants the Plotly figure itself, as OpenBB 2.x sends it.
            body = b"".join([chunk async for chunk in response.body_iterator])
            try:
                data = json.loads(body)
                fig = (data.get("chart") or {}).get("content") if isinstance(data, dict) else None
                return JSONResponse(fig if isinstance(fig, dict) else data)
            except Exception:
                return Response(body, media_type=response.media_type)
        if request.url.path != "/widgets.json":
            return response
        body = b"".join([chunk async for chunk in response.body_iterator])
        try:
            return JSONResponse(adapt(json.loads(body)))
        except Exception as exc:  # never break the catalogue on an adapter bug
            print("[adapter] widgets.json passthrough:", exc, flush=True)
            return JSONResponse(json.loads(body))

    return app
