// Free plans: a daily cap on how many different tickers the AI tools may fetch price history for
// (security audit 2026-11-23). Bars for a ticker nobody has asked about are a billed Databento request
// against the shared daily cap, and over MCP a free account gets 120 tool calls an hour at no credit
// cost, so a script could spend the whole day's cap. The popular tickers are always allowed (their
// bars are cached for everyone); asking again for a ticker already counted today is free.
import 'server-only';
import { connectToDatabase } from '@/database/mongoose';
import { POPULAR_CHAINS } from '@/lib/databento';

export const FREE_NEW_TICKERS_PER_DAY = () => Math.max(0, Number(process.env.FREE_NEW_TICKERS_PER_DAY ?? 10) || 0);

type Doc = { _id: string; symbols: string[]; expiresAt: Date };
let ttlIndex: Promise<unknown> | null = null;

// True when this user may fetch `symbol` today. Atomic: the filter only matches while the symbol is
// already in today's list or the list has room; otherwise the upsert collides on _id and is refused.
export async function takeTickerSlot(userId: string, symbol: string, now = new Date()): Promise<boolean> {
    if (POPULAR_CHAINS.includes(symbol)) return true;
    const limit = FREE_NEW_TICKERS_PER_DAY();
    if (limit <= 0) return false;
    const db = (await connectToDatabase()).connection.db;
    if (!db) return false;
    const col = db.collection<Doc>('free_ticker_days');
    ttlIndex ??= col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => null);
    const day = now.toISOString().slice(0, 10);
    const take = () => col.updateOne(
        { _id: `${userId}:${day}`, $or: [{ symbols: symbol }, { [`symbols.${limit - 1}`]: { $exists: false } }] },
        { $addToSet: { symbols: symbol }, $setOnInsert: { expiresAt: new Date(now.getTime() + 2 * 86_400_000) } },
        { upsert: true },
    );
    const dup = (e: unknown) => (e as { code?: number })?.code === 11000;
    try {
        await take();
        return true;
    } catch (e) {
        if (!dup(e)) throw e;
    }
    // A collision is either a full list or two first requests of the day racing; the retry tells them apart.
    try {
        await take();
        return true;
    } catch (e) {
        if (dup(e)) return false; // today's list is full and lacks this symbol
        throw e;
    }
}
