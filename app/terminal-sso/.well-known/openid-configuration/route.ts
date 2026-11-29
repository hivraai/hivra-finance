// OpenID discovery for the terminal's sign-in (its OKTA_DOMAIN points at /terminal-sso).
import { discovery } from '@/lib/terminal/sso';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    return Response.json(discovery(req), { headers: { 'cache-control': 'public, max-age=3600' } });
}
