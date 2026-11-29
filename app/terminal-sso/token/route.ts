// Terminal sign-in, step 2: the terminal's API exchanges the code (with its PKCE verifier) for an ID token.
import { exchangeTerminalCode } from '@/lib/terminal/sso';

export const dynamic = 'force-dynamic';

const noStore = { 'content-type': 'application/json', 'cache-control': 'no-store', pragma: 'no-cache' };

export async function POST(req: Request) {
    const form = new URLSearchParams(await req.text());
    const result = await exchangeTerminalCode(form, req);
    if (!result.ok) return new Response(JSON.stringify({ error: result.error }), { status: result.status, headers: noStore });
    return new Response(JSON.stringify(result.body), { status: 200, headers: noStore });
}
