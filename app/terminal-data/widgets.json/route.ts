// The HIVRA Terminal reads this to list our panels. The catalogue is not secret; each panel checks
// the member's identity and plan (app/terminal-data/w/[id]).
import { NextResponse } from 'next/server';
import { appOrigin } from '@/lib/mcp/oauth';
import { widgetsJson } from '@/lib/terminal/widgets';

export async function GET(req: Request) {
    return NextResponse.json(widgetsJson(`${appOrigin(req)}/terminal-data`), { headers: { 'cache-control': 'public, max-age=300' } });
}
