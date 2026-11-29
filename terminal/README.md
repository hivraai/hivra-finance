# HIVRA Finance Terminal

FINOS Workspace (Apache-2.0, https://github.com/finos-labs/finos-workspace, pinned `v0.1.0-alpha.1`)
run on Railway as the terminal for Elite members. hivra-finance stays the front door: sign-up, plans,
payments and every existing screen. The terminal signs people in through hivra-finance and reads our
data from hivra-finance.

## Railway project `hivra-terminal`

| Service | What | Address |
|---|---|---|
| `terminal-api` | `terminal/api` here: the Workspace API + worker in one container (they share the volume at `/opt/code/local_storage`) | https://terminal-api.hivra.ai |
| `terminal-web` | `terminal/web` (FINOS web + HIVRA brand) | https://terminal.hivra.ai |
| `terminal-agent` | `terminal/agent` (FINOS agent, HIVRA name; OpenRouter key) | https://terminal-agent.hivra.ai |
| `agent-mcp` | image `finos/workspace-agent-mcp`, private only (`agent-mcp.railway.internal:8787`) | — |
| `MySQL`, `Redis` | Railway databases | private |

`terminal-web` and `terminal-agent` are our own builds too (`terminal/web`: HIVRA logos, black/amber
theme, "Sign in with HIVRA"; `terminal/agent`: introduces itself as the HIVRA Terminal agent). Their
image sources were disconnected: a service still sourced from the Docker image redeploys the PLAIN
image on any variable change. Deploy from `terminal/api`: `railway up ../web --path-as-root --service terminal-web --ci`.
In Git Bash, set `MSYS_NO_PATHCONV=1` before any `railway variables --set X=/path`: it rewrites
`/brand/...` into `C:/Program Files/Git/brand/...`.

The database is **MySQL**: on Postgres this alpha fails at the first sign-in
(`type "chatmessagerole" does not exist`).

Deploy the API: `cd terminal/api && railway up . --path-as-root --service terminal-api --ci`.
Always from `terminal/api` (linked to `hivra-terminal`); from the repo root the CLI creates a stray project.
Secrets were generated on setup and live only in Railway. Never print them; `railway add --variables`
echoes what it sets.

## Sign-in (hivra-finance is the OpenID provider)

The terminal's "Okta" slot is plain OIDC. On `terminal-api`:
`AUTHENTICATION_IDENTITY_PROVIDERS=okta`, `OKTA_CLIENT_ID=hivra-terminal`,
`OKTA_DOMAIN=https://finance.hivra.ai/terminal-sso`, no client secret (public client + PKCE),
`AUTHENTICATION_ALLOW_EMAIL_LOGIN=false`. On `terminal-web`: `AUTHENTICATION_IDENTITY_PROVIDERS=okta`.
hivra-finance side: `lib/terminal/sso.ts`, `app/terminal-sso/*`. Only Elite and the team get a code.

## Upgrading

Back up Postgres first; change the tag in `api/Dockerfile` and the three image services together.
