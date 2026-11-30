// The HIVRA Finance data source for the HIVRA Terminal: the widget catalogue (widgets.json) and the
// panels it serves. Same numbers as the signal screens and the AI analyst (lib/signals/views.ts,
// lib/agent/tools.ts), drawn as dense html panels in finance.hivra.ai's palette.
import 'server-only';
import { VIEWS, cleanSymbol, viewById, type ColType, type Row, type ViewDef } from '@/lib/signals/views';
import { SIGNAL_VIEWS } from '@/lib/signals/tools';
import { formatCell } from '@/lib/signals/format';
import { runTool } from '@/lib/agent/tools';
import type { TerminalMember } from './identity';
import { cleanCoin, hyblockConfigured, lastPrice, loadBook, loadLiq, type Band } from './hyblock';
import en from '@/messages/en.json';

const S = en.Signals as unknown as { col: Record<string, string>; val: Record<string, string>; views: Record<string, { title: string; sub?: string }>; disclaimer: string };

type Param = Record<string, unknown>;
const symbolParam = (value: string): Param => ({ paramName: 'symbol', type: 'text', label: 'Ticker', value, placeholder: 'SPY' });
const coinParam: Param = { paramName: 'coin', type: 'text', label: 'Coin', value: 'BTC', placeholder: 'BTC' };

// Panels other than the signal screens.
const EXTRA = {
    chain: { name: 'Option chain', description: 'Option chain for one ticker around the money: bid, ask, mid, IV, delta, volume and open interest for calls and puts at one expiry, with the expiries list (last close, Databento).', params: [symbolParam('SPY'), { paramName: 'expiry', type: 'text', label: 'Expiry', value: '', placeholder: 'YYYY-MM-DD (nearest)' }, { paramName: 'strikes', type: 'number', label: 'Strikes each side', value: 10 }], grid: { w: 20, h: 16 } },
    technicals: { name: 'Technicals', description: 'Daily technical summary for one ticker: last price, change, moving averages, RSI, volatility and 52-week range (consolidated US tape, split-adjusted).', params: [symbolParam('SPY')], grid: { w: 12, h: 12 } },
    orderbook: { name: 'Order book map', category: 'Crypto order book', description: 'Resting limit orders by distance from price for one coin, summed across exchanges (Hyblock Capital): asks above and bids below, within 0–1%, 1–2%, 2–5% and 5–10%, every 15 minutes for the last 25 hours.', params: [coinParam], grid: { w: 24, h: 14 } },
    liquidations: { name: 'Liquidation map', category: 'Crypto order book', description: 'Predicted liquidation levels by price for one coin (Hyblock Capital model, an estimate): shorts liquidated above price, longs below.', params: [coinParam], grid: { w: 16, h: 16 } },
} as const;

export function widgetsJson(base: string) {
    const out: Record<string, unknown> = {};
    for (const v of VIEWS) {
        const label = S.views[v.id]?.title ?? v.id;
        out[`hivra_${v.id.replace(/-/g, '_')}`] = {
            name: `HIVRA · ${label}`,
            description: `${S.views[v.id]?.sub ? `${S.views[v.id].sub}. ` : ''}${SIGNAL_VIEWS[v.id]}.`,
            category: v.group === 'options' ? 'Options flow' : 'Market signals',
            source: ['HIVRA Finance'],
            type: 'html',
            endpoint: `${base}/w/${v.id}`,
            params: v.symbol ? [symbolParam(v.symbol)] : [],
            gridData: { w: 20, h: v.chart ? 16 : 12 },
            staleTime: 60_000,
            refetchInterval: 300_000,
        };
    }
    for (const [id, x] of Object.entries(EXTRA)) {
        out[`hivra_${id}`] = {
            name: `HIVRA · ${x.name}`, description: x.description, category: 'category' in x ? x.category : 'Options', source: ['HIVRA Finance'],
            type: 'html', endpoint: `${base}/w/${id}`, params: x.params, gridData: x.grid, staleTime: 60_000,
            ...('category' in x ? { refetchInterval: 300_000 } : {}),
        };
    }
    return out;
}

// ── Drawing ─────────────────────────────────────────────────────────────────────────────────────
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const PALETTE = {
    dark: { bg: '#0e0f13', card: '#15171b', line: '#25282e', text: '#eef0f4', muted: '#a7abb3', faint: '#8a8f98', brand: '#87b1fd', up: '#3eba65', down: '#f2706a' },
    light: { bg: '#ffffff', card: '#f6f7f9', line: '#e3e5ea', text: '#0e0f13', muted: '#454a54', faint: '#6a707c', brand: '#2f5db8', up: '#1d8a45', down: '#c8372f' },
};

function page(theme: string, body: string) {
    const p = theme === 'light' ? PALETTE.light : PALETTE.dark;
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
:root{color-scheme:${theme === 'light' ? 'light' : 'dark'}}
*{box-sizing:border-box}body{margin:0;background:${p.bg};color:${p.text};font:12px/1.35 Inter,"Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums}
.tiles{display:flex;flex-wrap:wrap;gap:6px;padding:8px}.tile{background:${p.card};border:1px solid ${p.line};border-radius:8px;padding:6px 10px;min-width:96px}
.tile b{display:block;font-size:15px;font-weight:600}.tile span{color:${p.faint};font-size:11px}
table{width:100%;border-collapse:collapse}th{position:sticky;top:0;background:${p.bg};text-align:left;color:${p.faint};font-weight:500;font-size:11px;padding:5px 8px;border-bottom:1px solid ${p.line};white-space:nowrap}
td{padding:4px 8px;border-bottom:1px solid ${p.line};white-space:nowrap}td.n{text-align:right}th.n{text-align:right}
.tk{font-weight:600;color:${p.brand}}.up{color:${p.up}}.down{color:${p.down}}.muted{color:${p.muted}}
.hd{display:flex;justify-content:space-between;gap:8px;padding:6px 8px;color:${p.faint};font-size:11px}
.foot{padding:6px 8px;color:${p.faint};font-size:10.5px}svg{display:block}.atm td{background:${p.card}}
.msg{padding:16px;color:${p.muted}}
</style></head><body>${body}</body></html>`;
}

const label = (key: string) => S.col[key] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const tone = (v: unknown) => { const x = String(v ?? '').toLowerCase(); return x === 'bullish' || x === 'buy' || x === 'call' ? 'up' : x === 'bearish' || x === 'sell' || x === 'put' ? 'down' : ''; };
const numeric = (t: ColType) => t === 'num' || t === 'money' || t === 'pct';

function cell(v: Row[string], type: ColType) {
    if (type === 'ticker') return `<td class="tk">${esc(v)}</td>`;
    if (type === 'side') return `<td class="${tone(v)}">${esc(S.val[String(v)] ?? v ?? '–')}</td>`;
    if (type === 'link') return v ? `<td><a class="tk" href="${esc(v)}" target="_blank" rel="noopener">open</a></td>` : '<td>–</td>';
    const signed = numeric(type) && typeof v === 'number' && (type === 'money' || type === 'num') && v !== 0 ? (v > 0 ? '' : 'down') : '';
    return `<td class="${numeric(type) ? 'n' : ''} ${signed}">${esc(formatCell(v, type))}</td>`;
}

function bars(rows: Row[], x: string, y: string, theme: string) {
    const p = theme === 'light' ? PALETTE.light : PALETTE.dark;
    const pts = rows.map((r) => ({ x: String(r[x] ?? ''), y: typeof r[y] === 'number' ? (r[y] as number) : null })).filter((d) => d.y != null).slice(0, 60) as { x: string; y: number }[];
    if (pts.length < 2) return '';
    const W = 600, H = 120, max = Math.max(...pts.map((d) => Math.abs(d.y)), 1e-9), neg = pts.some((d) => d.y < 0);
    const zero = neg ? H / 2 : H - 2, scale = (neg ? H / 2 - 4 : H - 6) / max, bw = W / pts.length;
    const rects = pts.map((d, i) => { const h = Math.max(1, Math.abs(d.y) * scale); return `<rect x="${(i * bw + 1).toFixed(1)}" y="${(d.y >= 0 ? zero - h : zero).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" fill="${d.y >= 0 ? (neg ? p.up : p.brand) : p.down}"><title>${esc(d.x)}: ${esc(d.y)}</title></rect>`; }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:120px;padding:0 8px">${neg ? `<line x1="0" x2="${W}" y1="${zero}" y2="${zero}" stroke="${p.line}"/>` : ''}${rects}</svg>`;
}

const sortRows = (rows: Row[], key: string, dir: 'asc' | 'desc') => [...rows].sort((a, b) => {
    const x = a[key], y = b[key];
    if (x == null) return 1; if (y == null) return -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return dir === 'asc' ? c : -c;
});

async function signalPanel(view: ViewDef, q: URLSearchParams, theme: string) {
    const symbol = cleanSymbol(q.get('symbol'), view.symbol ?? 'SPY');
    const data = await view.load(symbol);
    const rows = sortRows(data.rows, view.sort.key, view.sort.dir).slice(0, 150);
    const tiles = data.tiles.length ? `<div class="tiles">${data.tiles.map((t) => `<div class="tile"><b class="${t.type === 'side' ? tone(t.value) : ''}">${esc(t.type === 'side' ? S.val[String(t.value)] ?? t.value : formatCell(t.value, t.type))}</b><span>${esc(label(t.key))}</span></div>`).join('')}</div>` : '';
    const chart = view.chart ? bars(view.id === 'volatility' ? data.rows : rows, view.chart.x, view.chart.y, theme) : '';
    const table = rows.length
        ? `<table><thead><tr>${view.cols.map((c) => `<th class="${numeric(c.type) ? 'n' : ''}">${esc(label(c.key))}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${view.cols.map((c) => cell(r[c.key], c.type)).join('')}</tr>`).join('')}</tbody></table>`
        : `<div class="msg">No rows right now.</div>`;
    const head = `<div class="hd"><span>${esc(S.views[view.id]?.title ?? view.id)}${view.symbol ? ` · ${esc(symbol)}` : ''}</span><span>${data.asOf ? `as of ${esc(data.asOf)}` : ''}</span></div>`;
    return `${head}${tiles}${chart}${table}<div class="foot">${esc(S.disclaimer)}</div>`;
}

type J = Record<string, unknown>;
async function chainPanel(q: URLSearchParams, m: TerminalMember) {
    const symbol = cleanSymbol(q.get('symbol'), 'SPY');
    const expiry = /^\d{4}-\d{2}-\d{2}$/.test(q.get('expiry') ?? '') ? q.get('expiry')! : undefined;
    const strikes = Math.min(Math.max(Number(q.get('strikes')) || 10, 2), 25);
    const d = await runTool('get_option_chain', { symbol, expiry, strikes_each_side: strikes }, { userId: m.userId, plan: m.plan }) as J;
    const rows = (d.rows as J[]) ?? [];
    const spot = Number(d.spot);
    // Rows from get_option_chain: { k: strike, t: 'c' | 'p', bid, ask, mid, iv (percent), delta }.
    const strikesList = [...new Set(rows.map((r) => Number(r.k)))].sort((a, b) => a - b);
    const side = (strike: number, right: 'c' | 'p'): J => rows.find((r) => Number(r.k) === strike && r.t === right) ?? {};
    const f = (v: unknown, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '–');
    const atm = strikesList.reduce((a, b) => (Math.abs(b - spot) < Math.abs(a - spot) ? b : a), strikesList[0] ?? 0);
    const body = strikesList.map((k) => {
        const half = (o: J) => `<td class="n">${f(o.bid)}</td><td class="n">${f(o.ask)}</td><td class="n muted">${f(o.mid)}</td><td class="n">${f(o.iv, 1)}</td><td class="n">${f(o.delta)}</td>`;
        return `<tr class="${k === atm ? 'atm' : ''}">${half(side(k, 'c'))}<td class="n tk">${esc(k)}</td>${half(side(k, 'p'))}</tr>`;
    }).join('');
    const exps = Array.isArray(d.expiries) ? (d.expiries as J[]).slice(0, 8).map((e) => `${esc(e.expiry)} (${esc(e.days)}d, IV ${esc(e.atmIvPct ?? '–')}%, ±${esc(e.expectedMove ?? '–')})`).join(' · ') : '';
    return `<div class="hd"><span><span class="tk">${esc(symbol)}</span> ${f(spot)} · expiry ${esc(d.expiry ?? '–')}</span><span>${d.asOf ? `as of ${esc(d.asOf)}` : ''}</span></div>
${exps ? `<div class="hd">${exps}</div>` : ''}
<table><thead><tr><th class="n up">Call bid</th><th class="n up">Ask</th><th class="n">Mid</th><th class="n">IV %</th><th class="n">Δ</th><th class="n">Strike</th><th class="n down">Put bid</th><th class="n down">Ask</th><th class="n">Mid</th><th class="n">IV %</th><th class="n">Δ</th></tr></thead><tbody>${body || '<tr><td colspan="11" class="msg">No chain for this ticker.</td></tr>'}</tbody></table>
<div class="foot">Last-close quotes; real fills land between bid and ask. Not financial advice.</div>`;
}

async function technicalsPanel(q: URLSearchParams, m: TerminalMember) {
    const symbol = cleanSymbol(q.get('symbol'), 'SPY');
    const d = await runTool('get_technicals', { symbol }, { userId: m.userId, plan: m.plan }) as J;
    const flat: [string, unknown][] = [];
    const walk = (o: J, pre = '') => { for (const [k, v] of Object.entries(o)) { if (k === 'note' || k === 'symbol') continue; if (v && typeof v === 'object' && !Array.isArray(v)) walk(v as J, `${pre}${k} `); else if (!Array.isArray(v)) flat.push([`${pre}${k}`, v]); } };
    walk(d);
    const rows = flat.map(([k, v]) => `<tr><td class="muted">${esc(label(k.trim()))}</td><td class="n ${typeof v === 'number' && /chg|change|return/i.test(k) ? (v >= 0 ? 'up' : 'down') : ''}">${esc(typeof v === 'number' ? formatCell(v, 'num') : v)}</td></tr>`).join('');
    return `<div class="hd"><span class="tk">${esc(symbol)}</span><span>daily</span></div><table><tbody>${rows}</tbody></table><div class="foot">${esc(String(d.note ?? ''))}</div>`;
}

const cnum = (n: number) => (Math.abs(n) >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `${Math.round(n / 1e3)}K` : `${Math.round(n)}`);
const utc = (s: number) => new Date(s * 1000).toISOString().slice(5, 16).replace('T', ' ') + ' UTC';
const NO_KEY = '<div class="msg">The order book map needs a Hyblock Capital key (HYBLOCK_API_KEY). It switches on as soon as the key is set.</div>';

async function bookPanel(q: URLSearchParams, theme: string) {
    if (!hyblockConfigured()) return NO_KEY;
    const p = theme === 'light' ? PALETTE.light : PALETTE.dark;
    const coin = cleanCoin(q.get('coin'));
    const [bands, px] = await Promise.all([loadBook(coin), lastPrice(coin)]);
    const ok = bands.filter((b): b is Extract<Band, { t: number[] }> => 't' in b);
    const cols = Math.max(0, ...ok.map((b) => b.t.length));
    const hex = (side: 'bid' | 'ask') => (side === 'ask' ? p.down : p.up);
    const rgb = (h: string) => `${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)}`;
    const rows: string[] = [];
    const row = (b: Band, side: 'bid' | 'ask') => {
        const lab = `<span class="muted">${side === 'ask' ? 'Asks' : 'Bids'} ${esc(b.name)}</span>`;
        if (!('t' in b)) { rows.push(`${lab}<span class="down">${esc(b.error)}</span><span></span>`); return; }
        const v = b[side], mx = Math.max(...v, 1), c = rgb(hex(side));
        const cells = `${'<i></i>'.repeat(cols - v.length)}${v.map((x, i) => `<i title="${esc(utc(b.t[i]))} · ${side === 'ask' ? 'asks' : 'bids'} ${esc(b.name)}: ${cnum(x)}" style="background:rgba(${c},${(0.08 + 0.92 * x / mx).toFixed(2)})"></i>`).join('')}`;
        rows.push(`${lab}<span class="cells">${cells}</span><span class="n ${side === 'ask' ? 'down' : 'up'}">${cnum(v[v.length - 1])}</span>`);
    };
    [...bands].reverse().forEach((b) => row(b, 'ask'));
    rows.push(`<span>Price</span><span style="border-top:1px dashed ${p.muted}"></span><span class="n">${px ? '$' + Math.round(px).toLocaleString('en-US') : ''}</span>`);
    bands.forEach((b) => row(b, 'bid'));
    const first = ok.find((b) => b.t.length === cols);
    const newest = first ? first.t[first.t.length - 1] : 0;
    const stale = newest && Date.now() / 1000 - newest > 3600;
    const head = `<div class="hd"><span><span class="tk">${esc(coin)}</span> order book by distance from price${ok[0]?.exchanges ? ` · ${ok[0].exchanges} exchanges` : ''}</span><span>${newest ? `last column ${esc(utc(newest))}` : ''}${stale ? ' · <span class="down">stale</span>' : ''}</span></div>`;
    const axis = first ? `<div class="hd"><span style="padding-left:84px">${esc(utc(first.t[0]))}</span><span>${esc(utc(newest))}</span></div>` : '';
    const css = `<style>.ob{display:grid;grid-template-columns:76px minmax(0,1fr) 56px;gap:2px 8px;align-items:center;padding:4px 8px;font-size:11px}.ob>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ob .n{text-align:right}.ob .cells{display:grid;grid-template-columns:repeat(${Math.max(cols, 1)},minmax(0,1fr));gap:1px;height:18px}.ob i{display:block;border-radius:1px}</style>`;
    return `${css}${head}<div class="ob">${rows.join('')}</div>${axis}<div class="foot">Resting limit orders summed across exchanges by Hyblock Capital; each row is shaded against its own range. Orders can be pulled before price gets there. Not financial advice.</div>`;
}

async function liqPanel(q: URLSearchParams, theme: string) {
    if (!hyblockConfigured()) return NO_KEY;
    const p = theme === 'light' ? PALETTE.light : PALETTE.dark;
    const coin = cleanCoin(q.get('coin'));
    const [liq, px] = await Promise.all([loadLiq(coin), lastPrice(coin)]);
    let bk = liq.buckets.filter((b) => !px || Math.abs((b.lo + b.hi) / 2 / px - 1) <= 0.12);
    if (bk.length > 40) bk = [...bk].sort((a, b) => b.size - a.size).slice(0, 40).sort((a, b) => b.lo - a.lo);
    const mx = Math.max(1, ...bk.map((b) => b.size));
    let placed = false;
    const rows = bk.map((b) => {
        const mark = !placed && px && b.hi < px ? ((placed = true), `<tr><td class="tk">$${Math.round(px).toLocaleString('en-US')}</td><td><div style="border-top:1px dashed ${p.muted}"></div></td><td class="n muted">price</td></tr>`) : '';
        const short = /short/i.test(b.side) || (!/long/i.test(b.side) && !!px && b.lo > px);
        return `${mark}<tr><td>$${Math.round(b.lo).toLocaleString('en-US')}</td><td style="width:100%"><div title="${esc(b.side)} · $${Math.round(b.lo)}–$${Math.round(b.hi)}: ${cnum(b.size)}" style="height:9px;border-radius:2px;width:${Math.max(1, (100 * b.size) / mx).toFixed(1)}%;background:${short ? p.down : p.up}"></div></td><td class="n muted">${cnum(b.size)}</td></tr>`;
    }).join('');
    const stale = Date.now() / 1000 - liq.t > 3600;
    return `<div class="hd"><span><span class="tk">${esc(coin)}</span> predicted liquidations ±12% of price</span><span>model ${esc(utc(liq.t))}${stale ? ' · <span class="down">stale</span>' : ''}</span></div>
<table><tbody>${rows || '<tr><td class="msg">No liquidation levels near price.</td></tr>'}</tbody></table>
<div class="foot">Hyblock Capital's estimate from open interest and leverage, not orders on the book; real liquidations come in lower. Not financial advice.</div>`;
}

export async function renderWidget(id: string, q: URLSearchParams, m: TerminalMember): Promise<string> {
    const theme = q.get('theme') === 'light' ? 'light' : 'dark';
    try {
        const view = viewById(id);
        const body = view ? await signalPanel(view, q, theme)
            : id === 'chain' ? await chainPanel(q, m)
            : id === 'technicals' ? await technicalsPanel(q, m)
            : id === 'orderbook' ? await bookPanel(q, theme)
            : id === 'liquidations' ? await liqPanel(q, theme)
            : null;
        return page(theme, body ?? '<div class="msg">Unknown panel.</div>');
    } catch (e) {
        const msg = e instanceof Error ? e.message : 'Unavailable right now';
        return page(theme, `<div class="msg">${esc(msg)}</div>`);
    }
}
