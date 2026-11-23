import { describe, it, expect } from 'vitest';
import { isKnownAssistantHost, redirectHost } from '@/lib/mcp/authorize';

// The consent screen warns when the code would go anywhere but Claude or ChatGPT (security audit 2026-11-23).
describe('consent screen redirect host', () => {
    it('knows the Claude and ChatGPT callbacks', () => {
        expect(isKnownAssistantHost('https://claude.ai/api/mcp/auth_callback')).toBe(true);
        expect(isKnownAssistantHost('https://claude.com/api/mcp/auth_callback')).toBe(true);
        expect(isKnownAssistantHost('https://chatgpt.com/connector_platform_oauth_redirect')).toBe(true);
        expect(isKnownAssistantHost('https://chat.openai.com/aip/callback')).toBe(true);
    });
    it('flags anything else, look-alikes and plain http included', () => {
        expect(isKnownAssistantHost('https://claude.ai.evil.example/cb')).toBe(false);
        expect(isKnownAssistantHost('https://notclaude.ai/cb')).toBe(false);
        expect(isKnownAssistantHost('http://claude.ai/cb')).toBe(false);
        expect(isKnownAssistantHost('http://localhost:3000/cb')).toBe(false);
        expect(isKnownAssistantHost('not a url')).toBe(false);
    });
    it('shows the host, port included', () => {
        expect(redirectHost('https://evil.example:8443/cb?x=1')).toBe('evil.example:8443');
    });
});
