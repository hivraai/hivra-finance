// Public keys that verify the terminal's ID tokens.
import { jwks } from '@/lib/terminal/sso';

export const dynamic = 'force-dynamic';

export async function GET() {
    return Response.json(await jwks(), { headers: { 'cache-control': 'public, max-age=300' } });
}
