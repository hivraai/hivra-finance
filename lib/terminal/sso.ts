// Single sign-on into the HIVRA Finance Terminal (FINOS Workspace on Railway).
// hivra-finance is the OpenID provider; the terminal uses it through its "Okta" slot, which is plain
// OIDC discovery + authorization code + PKCE (S256) + an RS256 ID token with a verified email and the nonce.
// The terminal is a PUBLIC client: no shared secret. PKCE plus the one fixed redirect address protect the code.
// Only Pro and Elite members and the team get a code; the plan is checked again when the code is exchanged.
import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { connectToDatabase } from '@/database/mongoose';
import { appOrigin } from '@/lib/mcp/oauth';
import { getAccount } from '@/lib/agent/meter';

export const TERMINAL_CLIENT_ID = 'hivra-terminal';
const CODE_TTL_S = 300;
const ID_TOKEN_TTL_S = 600;
const KEY_ROTATE_DAYS = 90;

export const terminalUrl = () => (process.env.TERMINAL_URL || 'https://terminal.hivra.ai').replace(/\/$/, '');
const terminalApiUrl = () => (process.env.TERMINAL_API_URL || 'https://terminal-api.hivra.ai').replace(/\/$/, '');
export const terminalRedirectUri = () => `${terminalApiUrl()}/app/sign-in/okta/callback`;
export const ssoIssuer = (req?: Request) => `${appOrigin(req)}/terminal-sso`;

export const TERMINAL_PLANS = new Set(['pro', 'elite', 'unlimited']);
export async function terminalAllowed(userId: string, email: string | null | undefined): Promise<boolean> {
    const account = await getAccount(userId, email);
    return TERMINAL_PLANS.has(account.plan);
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

async function col<T extends { _id: string }>(name: string) {
    const db = (await connectToDatabase()).connection.db;
    if (!db) throw new Error('Database unavailable');
    return db.collection<T>(name);
}

// ── Signing keys: RSA, kept in Mongo, the private half encrypted with BETTER_AUTH_SECRET ──────────
type KeyRow = { _id: string; privateEnc: string; publicJwk: Record<string, string>; createdAt: Date };

function wrapKey() {
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error('BETTER_AUTH_SECRET is not set');
    return createHash('sha256').update(`${secret}:terminal-sso-key`).digest();
}
function seal(text: string) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', wrapKey(), iv);
    const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}
function unseal(sealed: string) {
    const [iv, tag, body] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', wrapKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString('utf8');
}

async function currentKey(): Promise<{ kid: string; pem: string }> {
    const keys = await col<KeyRow>('terminal_sso_keys');
    const fresh = new Date(Date.now() - KEY_ROTATE_DAYS * 86400_000);
    const row = await keys.find({ createdAt: { $gt: fresh } }).sort({ createdAt: -1 }).limit(1).next();
    if (row) return { kid: row._id, pem: unseal(row.privateEnc) };
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const kid = `k_${randomBytes(8).toString('hex')}`;
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, string>;
    const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    await keys.insertOne({ _id: kid, privateEnc: seal(pem), publicJwk: { ...jwk, kid, use: 'sig', alg: 'RS256' }, createdAt: new Date() });
    return { kid, pem };
}

// Published keys: every key younger than the rotation window plus the ID token lifetime.
export async function jwks() {
    await currentKey();
    const keys = await col<KeyRow>('terminal_sso_keys');
    const since = new Date(Date.now() - (KEY_ROTATE_DAYS + 1) * 86400_000);
    const rows = await keys.find({ createdAt: { $gt: since } }).sort({ createdAt: -1 }).toArray();
    return { keys: rows.map((r) => r.publicJwk) };
}

async function signIdToken(claims: Record<string, unknown>) {
    const { kid, pem } = await currentKey();
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
    const body = b64url(JSON.stringify(claims));
    const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), createPrivateKey(pem));
    return `${head}.${body}.${b64url(sig)}`;
}

// ── Authorization codes ────────────────────────────────────────────────────────────────────────────
type CodeRow = { _id: string; userId: string; email: string; name: string; nonce: string; challenge: string; expiresAt: Date };

export type AuthorizeParams = { state: string; nonce: string; challenge: string };
export function parseTerminalAuthorize(q: URLSearchParams): AuthorizeParams | { error: string } {
    if (q.get('client_id') !== TERMINAL_CLIENT_ID) return { error: 'Unknown application.' };
    if (q.get('redirect_uri') !== terminalRedirectUri()) return { error: 'This application asked to return to an address it did not register.' };
    if (q.get('response_type') !== 'code') return { error: 'Unsupported response type.' };
    const challenge = q.get('code_challenge') ?? '';
    if (!challenge || q.get('code_challenge_method') !== 'S256') return { error: 'PKCE (S256) is required.' };
    const nonce = q.get('nonce') ?? '';
    if (!nonce) return { error: 'A nonce is required.' };
    return { state: q.get('state') ?? '', nonce, challenge };
}

export async function createTerminalCode(p: { userId: string; email: string; name: string; nonce: string; challenge: string }) {
    const code = `tc_${randomBytes(32).toString('base64url')}`;
    const c = await col<CodeRow>('terminal_sso_codes');
    c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => null);
    await c.insertOne({ _id: sha(code), ...p, expiresAt: new Date(Date.now() + CODE_TTL_S * 1000) });
    return code;
}

export type TokenResult = { ok: true; body: Record<string, unknown> } | { ok: false; status: number; error: string };

export async function exchangeTerminalCode(form: URLSearchParams, req?: Request): Promise<TokenResult> {
    if (form.get('grant_type') !== 'authorization_code') return { ok: false, status: 400, error: 'unsupported_grant_type' };
    if (form.get('client_id') !== TERMINAL_CLIENT_ID) return { ok: false, status: 401, error: 'invalid_client' };
    if (form.get('redirect_uri') !== terminalRedirectUri()) return { ok: false, status: 400, error: 'invalid_grant' };
    const code = form.get('code') ?? '', verifier = form.get('code_verifier') ?? '';
    if (!code || !verifier) return { ok: false, status: 400, error: 'invalid_request' };
    const row = await (await col<CodeRow>('terminal_sso_codes')).findOneAndDelete({ _id: sha(code) }); // single use
    if (!row || row.expiresAt < new Date()) return { ok: false, status: 400, error: 'invalid_grant' };
    if (createHash('sha256').update(verifier).digest('base64url') !== row.challenge) return { ok: false, status: 400, error: 'invalid_grant' };
    if (!(await terminalAllowed(row.userId, row.email))) return { ok: false, status: 400, error: 'access_denied' };

    const now = Math.floor(Date.now() / 1000);
    const [given, ...rest] = (row.name || '').trim().split(/\s+/);
    const id_token = await signIdToken({
        iss: ssoIssuer(req), sub: row.userId, aud: TERMINAL_CLIENT_ID, iat: now, exp: now + ID_TOKEN_TTL_S,
        nonce: row.nonce, email: row.email, email_verified: true,
        name: row.name || undefined, given_name: given || undefined, family_name: rest.join(' ') || undefined,
    });
    return { ok: true, body: { access_token: `ta_${randomBytes(24).toString('base64url')}`, token_type: 'Bearer', expires_in: ID_TOKEN_TTL_S, id_token } };
}

export function discovery(req?: Request) {
    const iss = ssoIssuer(req);
    return {
        issuer: iss,
        authorization_endpoint: `${iss}/authorize`,
        token_endpoint: `${iss}/token`,
        jwks_uri: `${iss}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        scopes_supported: ['openid', 'profile', 'email'],
        token_endpoint_auth_methods_supported: ['none'],
        code_challenge_methods_supported: ['S256'],
        grant_types_supported: ['authorization_code'],
        claims_supported: ['sub', 'email', 'email_verified', 'name', 'given_name', 'family_name'],
    };
}
