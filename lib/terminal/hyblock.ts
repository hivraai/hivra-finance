// Order book map panels for the HIVRA Terminal, from Hyblock Capital (paid, HYBLOCK_API_KEY).
// Two panels: resting limit orders by distance from price (bids / asks summed across Hyblock's
// exchanges, per depth band, over time) and Hyblock's predicted liquidation buckets.
// Reliability: nothing is filled in or guessed. A band or a model that fails shows its error, and a
// cached answer is never served past its age limit as if it were fresh.
import 'server-only';

const BASE = 'https://api.hyblockcapital.com/v2';
export const BANDS = [
    { name: '0–1%', depth: '1' },
    { name: '1–2%', depth: '1,2' },
    { name: '2–5%', depth: '2,5' },
    { name: '5–10%', depth: '5,10' },
] as const;
const TTL_MS = 60_000;

export const hyblockConfigured = () => Boolean(process.env.HYBLOCK_API_KEY);
export const cleanCoin = (v: string | null) => (/^[A-Z0-9]{2,10}$/.test((v ?? '').toUpperCase()) ? (v as string).toUpperCase() : 'BTC');

type J = Record<string, unknown>;
const cache = new Map<string, { at: number; data: J }>();

async function call(path: string, q: Record<string, string>): Promise<J> {
    const key = `${path}?${new URLSearchParams(q)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
    const r = await fetch(`${BASE}/${key}`, {
        headers: { 'x-api-key': process.env.HYBLOCK_API_KEY ?? '', accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
        cache: 'no-store',
    });
    if (r.status === 401 || r.status === 403) throw new Error(`Hyblock refused this panel (HTTP ${r.status}): the key is wrong or the plan does not include it.`);
    if (r.status === 429) throw new Error('Hyblock rate limit reached; try again in a minute.');
    if (!r.ok) throw new Error(`Hyblock answered HTTP ${r.status}.`);
    const data = (await r.json()) as J;
    cache.set(key, { at: Date.now(), data });
    return data;
}

// The spec does not say seconds or milliseconds.
export const toSec = (v: unknown) => { const n = Math.trunc(Number(v) || 0); return n > 1e12 ? Math.trunc(n / 1000) : n; };

export type Band = { name: string; t: number[]; bid: number[]; ask: number[]; exchanges: number } | { name: string; error: string };

export function parseBidAsk(name: string, d: J): Band {
    const num = (v: unknown) => v != null && v !== '' && Number.isFinite(Number(v)); // Number(null) is 0: a gap must stay a gap
    const rows = ((d.data as J[]) ?? []).filter((r) => r.openDate != null && num(r.bid) && num(r.ask));
    if (!rows.length) return { name, error: 'No rows returned.' };
    rows.sort((a, b) => toSec(a.openDate) - toSec(b.openDate));
    return {
        name,
        t: rows.map((r) => toSec(r.openDate)),
        bid: rows.map((r) => Number(r.bid)),
        ask: rows.map((r) => Number(r.ask)),
        exchanges: (((d.metadata as J) ?? {}).exchanges as unknown[] | undefined)?.length ?? 0,
    };
}

export async function loadBook(coin: string): Promise<Band[]> {
    return Promise.all(BANDS.map(async (b) => {
        try {
            return parseBidAsk(b.name, await call('bidAsk', { coin, timeframe: '15m', limit: '100', depth: b.depth, sort: 'asc' }));
        } catch (e) {
            return { name: b.name, error: e instanceof Error ? e.message : 'Unavailable.' };
        }
    }));
}

export type Liq = { t: number; buckets: { lo: number; hi: number; side: string; size: number }[] };

// Newest model timestamp only, one entry per price range and side.
export function parseLiq(d: J): Liq {
    const rows = ((d.data as J[]) ?? []).filter((r) => r.startingPrice != null && Number.isFinite(Number(r.startingPrice)) && Number(r.size) > 0);
    if (!rows.length) throw new Error('Hyblock returned no liquidation buckets.');
    const t = Math.max(...rows.map((r) => toSec(r.timestamp)));
    const m = new Map<string, { lo: number; hi: number; side: string; size: number }>();
    for (const r of rows.filter((x) => toSec(x.timestamp) === t)) {
        const lo = Number(r.startingPrice), hi = Number(r.endingPrice ?? r.startingPrice), side = String(r.side ?? '');
        const k = `${lo}|${hi}|${side}`;
        const cur = m.get(k);
        m.set(k, { lo, hi, side, size: (cur?.size ?? 0) + Number(r.size) });
    }
    return { t, buckets: [...m.values()].sort((a, b) => b.lo - a.lo) };
}

export async function loadLiq(coin: string): Promise<Liq> {
    return parseLiq(await call('liquidationHeatmap', { coin, lookback: '1d', leverage: 'all', scaling: 'max' }));
}

export async function lastPrice(coin: string): Promise<number | null> {
    try {
        const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'allMids' }), signal: AbortSignal.timeout(8000), cache: 'no-store' });
        const px = Number(((await r.json()) as Record<string, string>)[coin]);
        return Number.isFinite(px) && px > 0 ? px : null;
    } catch {
        return null;
    }
}
