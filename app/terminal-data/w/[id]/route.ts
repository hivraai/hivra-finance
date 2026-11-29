// One HIVRA Terminal panel, as html. Only a Pro/Elite member, proven by the terminal's signed
// X-Workspace-Identity, gets data.
import { terminalMember } from '@/lib/terminal/identity';
import { renderWidget } from '@/lib/terminal/widgets';

export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const member = await terminalMember(req).catch((e) => { console.error('[terminal-data] identity', e); return null; });
    if (!member) {
        console.warn('[terminal-data] refused', id, req.headers.has('x-workspace-identity') ? 'identity invalid or plan' : 'no identity header');
        return new Response('Sign in to the HIVRA Terminal with a Pro or Elite plan.', { status: 401, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const html = await renderWidget(id.slice(0, 40), new URL(req.url).searchParams, member);
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } });
}
