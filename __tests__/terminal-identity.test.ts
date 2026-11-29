import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';

// The terminal's signing key and its JWKS, served by a mocked fetch.
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' };
vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })));

const users: Record<string, Record<string, unknown>> = {};
vi.mock('@/database/mongoose', () => ({ connectToDatabase: async () => ({ connection: { db: { collection: () => ({ findOne: async (q: { email: string }) => users[q.email] ?? null }) } } }) }));
const plan = { value: 'pro' };
vi.mock('@/lib/agent/meter', () => ({ getAccount: async () => ({ plan: plan.value }) }));

process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret';
process.env.NEXT_PUBLIC_APP_URL = 'https://finance.example';
process.env.TERMINAL_API_URL = 'https://terminal-api.example';

const { terminalEmail, terminalMember } = await import('@/lib/terminal/identity');

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(over: Record<string, unknown> = {}, key = privateKey, kid = 'k1') {
    const now = Math.floor(Date.now() / 1000);
    const h = b64({ alg: 'ES256', typ: 'JWT', kid });
    const p = b64({ iss: 'https://terminal-api.example', aud: 'https://finance.example', email: 'Pro@Example.com', iat: now, exp: now + 300, ...over });
    const s = sign('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return `${h}.${p}.${s}`;
}
const req = (tok?: string) => new Request('https://finance.example/terminal-data/w/gex', { headers: tok ? { 'x-workspace-identity': tok } : {} });

beforeEach(() => {
    plan.value = 'pro';
    for (const k of Object.keys(users)) delete users[k];
    users['pro@example.com'] = { _id: 'u1', emailVerified: true };
});

describe('terminal identity', () => {
    it('accepts the terminal-signed email for our origin', async () => {
        expect(await terminalEmail(req(token()))).toBe('pro@example.com');
        expect(await terminalMember(req(token()))).toEqual({ userId: 'u1', email: 'pro@example.com', plan: 'pro' });
    });
    it('refuses a missing, forged, expired, foreign or other-audience token', async () => {
        const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
        expect(await terminalEmail(req())).toBeNull();
        expect(await terminalEmail(req(token({}, other)))).toBeNull();
        expect(await terminalEmail(req(token({ exp: Math.floor(Date.now() / 1000) - 120 })))).toBeNull();
        expect(await terminalEmail(req(token({ iss: 'https://evil.example' })))).toBeNull();
        expect(await terminalEmail(req(token({ aud: 'https://evil.example' })))).toBeNull();
        expect(await terminalEmail(req(token({}, privateKey, 'unknown')))).toBeNull();
    });
    it('refuses a member without the plan or with an unverified email', async () => {
        plan.value = 'free';
        expect(await terminalMember(req(token()))).toBeNull();
        plan.value = 'elite';
        users['pro@example.com'].emailVerified = false;
        expect(await terminalMember(req(token()))).toBeNull();
    });
});
