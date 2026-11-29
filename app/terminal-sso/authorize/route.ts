// Terminal sign-in, step 1: the terminal sends the member's browser here.
// Signed out → sign in first (middleware brings them back). Not Elite → the plans page. Otherwise → a code.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/better-auth/auth';
import { RETURN_COOKIE, withParams } from '@/lib/mcp/authorize';
import { createTerminalCode, parseTerminalAuthorize, terminalAllowed, terminalRedirectUri } from '@/lib/terminal/sso';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    const url = new URL(req.url);
    const parsed = parseTerminalAuthorize(url.searchParams);
    if ('error' in parsed) return new Response(parsed.error, { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });

    const session = await getSession();
    if (!session?.user) {
        const res = NextResponse.redirect(new URL('/sign-in', url));
        res.cookies.set(RETURN_COOKIE, `${url.pathname}${url.search}`, { httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', path: '/', maxAge: 15 * 60 });
        return res;
    }
    const user = session.user as { id: string; email: string; name?: string | null; emailVerified?: boolean };
    if (user.emailVerified !== true) return NextResponse.redirect(new URL('/profile?verify=terminal', url));
    if (!(await terminalAllowed(user.id, user.email))) return NextResponse.redirect(new URL('/billing?upgrade=terminal', url));

    const code = await createTerminalCode({ userId: user.id, email: user.email, name: user.name ?? '', nonce: parsed.nonce, challenge: parsed.challenge });
    return NextResponse.redirect(withParams(terminalRedirectUri(), { code, state: parsed.state }));
}
