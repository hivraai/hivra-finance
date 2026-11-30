# HIVRA Terminal — plan and state (PAUSED 2026-11-29, resume next session)

terminal.hivra.ai = FINOS Workspace (UI + API) + two OpenBB engines on Railway project
`hivra-terminal`. Sold to people close to Farid; Pro and Elite include it. Never use the
Bloomberg name or marks in the product.

## What is live (as of hivra-finance d8b0b9f)

| Service | What |
|---|---|
| terminal-web / terminal-api | The terminal. Startup (`api/start.py`) makes the admins (TERMINAL_ADMIN_EMAIL, comma list), registers both engines as organization data sources and grants every panel to the members' role "Agent User" (`api/grant_data.py`). New members get access by themselves. |
| terminal-data — "HIVRA Data" | OpenBB 2.x, official sources only: FRED, BLS, EIA, Fed, Treasury, SEC, OECD, IMF, ECB, CFTC, FINRA, USDA. 741 panels + OpenBB's apps (FRED app). Keys: FRED_API_KEY, BLS_API_KEY, EIA_API_KEY. Cboe panels are hidden (Cboe answers our server 403). |
| terminal-markets — "HIVRA Markets" | OpenBB 1.x (paid vendors were never ported to 2.x): Tiingo prices/charts/news + OpenBB's SEC panels. Serves the **"Stock" app**: one ticker drives price chart, news, income, balance, cash, insider trading, price table, filings. TIINGO_API_KEY references terminal-data's variable. |

Verified in Chrome: AAPL chart + statements load; changing the ticker to MSFT moved the linked panels.

## Order book map (2026-11-30, office PC)

Two panels in the **HIVRA Finance** source, category "Crypto order book": **Order book map** (resting
bids/asks by distance from price, 0-1 / 1-2 / 2-5 / 5-10 %, 15 min columns, 25 h, summed across
Hyblock's exchanges) and **Liquidation map** (Hyblock's predicted liquidation buckets, +-12 % of price).
Code: `lib/terminal/hyblock.ts` + `lib/terminal/widgets.ts`. Off until **HYBLOCK_API_KEY** is set in the
finance Vercel project. A failed band shows its error; a gap is never drawn as zero. Plan scope and
whether Hyblock's terms allow showing it to paying members: unchecked.

## Open items

1. **News on the Stock page errors** ("no permission to access the News API"): the Tiingo key is
   on Starter. Tiingo **Power ($30/mo) includes News** (checked on their pricing page). Farid
   upgrades → the panel should work with no code change; check it.
2. **Licences (Farid's decision, known risk):** Tiingo Power and Finnhub (finance.hivra.ai) are
   "internal / personal use only". Farid chose to use Tiingo personal for friends anyway.
   Self-serve plans that DO allow display (researched 2026-11-29): Intrinio Startup $333→$666→$999
   (openbb-intrinio, fits HIVRA Markets, no news), Twelve Data Venture from $149 (no OpenBB
   provider), Massive Business $2,499. No licensed NEWS is sold self-serve with display rights.
3. **Expectation reset (2026-11-29):** Farid expected Bloomberg-level. Open source gives the screen,
   not the data (newsroom, wires, exchange licences). Decide the direction:
   - A) Sell it as what it is: macro + company financials + insiders + charts, priced like Koyfin.
   - B) **News desk** (recommended, with A): watch primary sources live — SEC EDGAR filings
     (8-K, Form 4 insider buys, 13D), company press releases, Fed/BLS/Treasury releases — draft a
     short post in our own words with the link, push to the group and the X page. Questions for
     Farid: WhatsApp or Telegram group? approve each post or automatic?
     Never repost Tiingo or wire text to the group/X; terminal only.
   - C) Pause until there is budget for licensed data.
4. Farid: delete the stray Railway project **api** (it is what keeps crashing). Postgres deleted.
5. Later: invisible login logo on the white card; README; 5x credit metering for terminal AI;
   Elite vs Pro; bots decision (dry-run only).

## Operating notes

- Deploy: `cd terminal/api && railway up ../<dir> --path-as-root --service <svc> --ci`.
  After an engine change, redeploy terminal-api so new panels are granted.
- Every panel param needs a type; text/tabs/date/endpoint values are strings; labels ≤200; grid
  w ≤40 (the adapters in `data/` and `markets/hivra_app.py` enforce this).
- An app (apps.json) can only use panels of ONE engine — that is why SEC is on both engines.
- Use OpenBB's own panels; do not hand-build panels when a widget exists (Farid's rule).
