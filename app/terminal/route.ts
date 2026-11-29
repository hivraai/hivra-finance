// The sidebar's "Terminal" link. Pro, Elite and the team go to the terminal (which signs them in through
// /terminal-sso); everyone else goes to the plans page. Signed out → sign in first.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/better-auth/auth';
import { terminalAllowed, terminalUrl } from '@/lib/terminal/sso';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    const session = await getSession();
    if (!session?.user) return NextResponse.redirect(new URL('/sign-in', req.url));
    const user = session.user as { id: string; email: string };
    if (!(await terminalAllowed(user.id, user.email))) return NextResponse.redirect(new URL('/billing?upgrade=terminal', req.url));
    return NextResponse.redirect(terminalUrl());
}
