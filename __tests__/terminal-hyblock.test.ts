import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanCoin, loadBook, parseBidAsk, parseLiq, toSec } from '@/lib/terminal/hyblock';

describe('Hyblock order book map', () => {
    beforeEach(() => { process.env.HYBLOCK_API_KEY = 'test-key'; vi.unstubAllGlobals(); });

    it('reads seconds and milliseconds alike', () => {
        expect(toSec(1764500000)).toBe(1764500000);
        expect(toSec(1764500000123)).toBe(1764500000);
    });

    it('keeps only complete rows, oldest first, and counts exchanges', () => {
        const b = parseBidAsk('0–1%', {
            data: [{ openDate: 200, bid: 5, ask: 6 }, { openDate: 100, bid: 1, ask: 2 }, { openDate: 300, bid: null, ask: 3 }],
            metadata: { exchanges: ['a', 'b'] },
        });
        expect(b).toEqual({ name: '0–1%', t: [100, 200], bid: [1, 5], ask: [2, 6], exchanges: 2 });
    });

    it('an empty band is an error, never a row of zeros', () => {
        expect(parseBidAsk('1–2%', { data: [] })).toEqual({ name: '1–2%', error: 'No rows returned.' });
    });

    it('liquidations use the newest model time only and merge duplicates', () => {
        const l = parseLiq({ data: [
            { startingPrice: 100, endingPrice: 101, side: 'short', size: 2, timestamp: 50 },
            { startingPrice: 100, endingPrice: 101, side: 'short', size: 3, timestamp: 50 },
            { startingPrice: 90, endingPrice: 91, side: 'long', size: 4, timestamp: 50 },
            { startingPrice: 100, endingPrice: 101, side: 'short', size: 99, timestamp: 40 },
        ] });
        expect(l.t).toBe(50);
        expect(l.buckets).toEqual([{ lo: 100, hi: 101, side: 'short', size: 5 }, { lo: 90, hi: 91, side: 'long', size: 4 }]);
    });

    it('a refused key shows on the band instead of failing the panel', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 403 })));
        const bands = await loadBook('ETH');
        expect(bands).toHaveLength(4);
        for (const b of bands) expect('error' in b && b.error).toMatch(/HTTP 403/);
    });

    it('cleans the coin parameter', () => {
        expect(cleanCoin('eth')).toBe('ETH');
        expect(cleanCoin('<x>')).toBe('BTC');
        expect(cleanCoin(null)).toBe('BTC');
    });
});
