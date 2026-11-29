// Who is asking, when the HIVRA Terminal reads one of our widgets.
// The terminal's API calls /terminal-data server-side and signs each call with X-Workspace-Identity:
// an ES256 JWT (iss = the terminal API, aud = our origin, email of the signed-in member, ~300 s).
// We verify it against the terminal's JWKS, then check the member's plan here, on every request.
import 'server-only';
import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';
import { connectToDatabase } from '@/database/mongoose';
import { appOrigin } from '@/lib/mcp/oauth';
import { getAccount, type Plan } from '@/lib/agent/meter';
import { TERMINAL_PLANS } from './sso';

const apiUrl = () => (process.env.TERMINAL_API_URL || 'https://terminal-api.hivra.ai').replace(/\/$/, '');

type Jwk = JsonWebKey & { kid?: string };
let cache: { at: number; keys: Jwk[] } | null = null;
async function jwks(force = false): Promise<Jwk[]> {
    // A forced refetch (unknown kid) at most every 30 s, so a forged kid cannot hammer the terminal.
    if (cache && (Date.now() - cache.at < (force ? 30_000 : 600_000))) return cache.keys;
    const r = await fetch(`${apiUrl()}/.well-known/jwks.json`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`terminal jwks ${r.status}`);
    const j = (await r.json()) as { keys?: Jwk[] };
    cache = { at: Date.now(), keys: j.keys ?? [] };
    return cache.keys;
}

const part = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8')) as Record<string, unknown>;

/** The verified email in X-Workspace-Identity, or null. */
export async function terminalEmail(req: Request): Promise<string | null> {
    const tok = req.headers.get('x-workspace-identity');
    if (!tok) return null;
    const [h, p, s] = tok.split('.');
    if (!h || !p || !s) return null;
    let header: Record<string, unknown>, claims: Record<string, unknown>;
    try { header = part(h); claims = part(p); } catch { return null; }
    if (header.alg !== 'ES256') return null;

    let keys = await jwks();
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) { keys = await jwks(true); jwk = keys.find((k) => k.kid === header.kid); }
    if (!jwk) return null;
    let ok = false;
    try {
        ok = verify('sha256', Buffer.from(`${h}.${p}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
    } catch { return null; }
    if (!ok) return null;

    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== apiUrl()) return null;
    const audiences = new Set([appOrigin(req), new URL(req.url).origin]);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.some((a) => typeof a === 'string' && audiences.has(a.replace(/\/$/, '')))) return null;
    if (typeof claims.exp !== 'number' || claims.exp < now - 30) return null;
    if (typeof claims.iat === 'number' && claims.iat > now + 60) return null;
    return typeof claims.email === 'string' && claims.email.includes('@') ? claims.email.trim().toLowerCase() : null;
}

export type TerminalMember = { userId: string; email: string; plan: Plan };

/** The member behind the request, only while their plan includes the terminal. */
export async function terminalMember(req: Request): Promise<TerminalMember | null> {
    const email = await terminalEmail(req);
    if (!email) return null;
    const db = (await connectToDatabase()).connection.db;
    if (!db) throw new Error('Database unavailable');
    const user = await db.collection('user').findOne<{ _id?: unknown; id?: string; emailVerified?: boolean }>({ email });
    if (!user || user.emailVerified !== true) return null;
    const userId = user.id || String(user._id ?? '');
    if (!userId) return null;
    const account = await getAccount(userId, email);
    return TERMINAL_PLANS.has(account.plan) ? { userId, email, plan: account.plan } : null;
}
