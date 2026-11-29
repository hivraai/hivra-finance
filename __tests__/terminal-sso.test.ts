import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash, createPublicKey, verify } from 'node:crypto';

// In-memory Mongo: just the calls lib/terminal/sso.ts makes.
const store = new Map<string, Map<string, Record<string, unknown>>>();
const coll = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const rows = store.get(name)!;
    const all = () => [...rows.values()].sort((a, b) => +(b.createdAt as Date) - +(a.createdAt as Date));
    return {
        createIndex: async () => null,
        insertOne: async (doc: Record<string, unknown>) => { rows.set(doc._id as string, doc); },
        findOneAndDelete: async (q: { _id: string }) => { const r = rows.get(q._id) ?? null; rows.delete(q._id); return r; },
        find: () => { const list = all(); const cur = { sort: () => cur, limit: () => cur, next: async () => list[0] ?? null, toArray: async () => list }; return cur; },
    };
};
vi.mock('@/database/mongoose', () => ({ connectToDatabase: async () => ({ connection: { db: { collection: coll } } }) }));
const plan = { value: 'elite' };
vi.mock('@/lib/agent/meter', () => ({ getAccount: async () => ({ plan: plan.value }) }));

process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret';
process.env.NEXT_PUBLIC_APP_URL = 'https://finance.example';

const sso = await import('@/lib/terminal/sso');

const verifier = 'v'.repeat(64);
const challenge = createHash('sha256').update(verifier).digest('base64url');
const authorizeQuery = (over: Record<string, string> = {}) => new URLSearchParams({
    client_id: 'hivra-terminal', redirect_uri: sso.terminalRedirectUri(), response_type: 'code',
    code_challenge: challenge, code_challenge_method: 'S256', nonce: 'n-1', state: 's-1', scope: 'openid profile email', ...over,
});
const tokenForm = (code: string, over: Record<string, string> = {}) => new URLSearchParams({
    grant_type: 'authorization_code', code, redirect_uri: sso.terminalRedirectUri(), client_id: 'hivra-terminal', code_verifier: verifier, ...over,
});

beforeEach(() => { store.clear(); plan.value = 'elite'; });

describe('terminal single sign-on', () => {
    it('accepts only the terminal, its one callback, PKCE S256 and a nonce', () => {
        expect(sso.parseTerminalAuthorize(authorizeQuery())).toEqual({ state: 's-1', nonce: 'n-1', challenge });
        expect(sso.parseTerminalAuthorize(authorizeQuery({ client_id: 'other' }))).toHaveProperty('error');
        expect(sso.parseTerminalAuthorize(authorizeQuery({ redirect_uri: 'https://evil.example/app/sign-in/okta/callback' }))).toHaveProperty('error');
        expect(sso.parseTerminalAuthorize(authorizeQuery({ code_challenge_method: 'plain' }))).toHaveProperty('error');
        expect(sso.parseTerminalAuthorize(authorizeQuery({ nonce: '' }))).toHaveProperty('error');
    });

    it('discovery points at its own endpoints under one issuer', () => {
        const d = sso.discovery();
        expect(d.issuer).toBe('https://finance.example/terminal-sso');
        expect(d.token_endpoint).toBe(`${d.issuer}/token`);
        expect(d.jwks_uri).toBe(`${d.issuer}/jwks`);
        expect(d.id_token_signing_alg_values_supported).toEqual(['RS256']);
    });

    it('issues an RS256 ID token the published keys verify, with the nonce and a verified email', async () => {
        const code = await sso.createTerminalCode({ userId: 'u1', email: 'ana@example.com', name: 'Ana Lopez', nonce: 'n-1', challenge });
        const r = await sso.exchangeTerminalCode(tokenForm(code));
        if (!r.ok) throw new Error(r.error);
        const idToken = String(r.body.id_token);
        const [h, p, s] = idToken.split('.');
        const header = JSON.parse(Buffer.from(h, 'base64url').toString());
        const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
        expect(header.alg).toBe('RS256');
        expect(claims).toMatchObject({ iss: 'https://finance.example/terminal-sso', aud: 'hivra-terminal', sub: 'u1', nonce: 'n-1', email: 'ana@example.com', email_verified: true, given_name: 'Ana', family_name: 'Lopez' });
        const jwk = (await sso.jwks()).keys.find((k) => k.kid === header.kid)!;
        const ok = verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
        expect(ok).toBe(true);
        // the private half is never stored in the clear
        const stored = [...store.get('terminal_sso_keys')!.values()][0];
        expect(String(stored.privateEnc)).not.toContain('PRIVATE KEY');
    });

    it('a code works once, only with the right verifier', async () => {
        const code = await sso.createTerminalCode({ userId: 'u1', email: 'a@x.com', name: '', nonce: 'n', challenge });
        expect((await sso.exchangeTerminalCode(tokenForm(code, { code_verifier: 'w'.repeat(64) }))).ok).toBe(false);
        const code2 = await sso.createTerminalCode({ userId: 'u1', email: 'a@x.com', name: '', nonce: 'n', challenge });
        expect((await sso.exchangeTerminalCode(tokenForm(code2))).ok).toBe(true);
        expect((await sso.exchangeTerminalCode(tokenForm(code2))).ok).toBe(false);
    });

    it('refuses a member whose plan lapsed to free before the exchange', async () => {
        const code = await sso.createTerminalCode({ userId: 'u1', email: 'a@x.com', name: '', nonce: 'n', challenge });
        plan.value = 'free';
        const r = await sso.exchangeTerminalCode(tokenForm(code));
        expect(r).toMatchObject({ ok: false, error: 'access_denied' });
    });
});
