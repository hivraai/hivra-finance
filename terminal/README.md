# HIVRA Finance Terminal

FINOS Workspace (Apache-2.0, https://github.com/finos-labs/finos-workspace, pinned `v0.1.0-alpha.1`)
run on Railway as the terminal for Elite members. hivra-finance stays the front door: sign-up, plans,
payments and every existing screen. The terminal signs people in through hivra-finance and reads our
data from hivra-finance.

## Railway project `hivra-terminal`

| Service | What | Address |
|---|---|---|
| `terminal-api` | `terminal/api` here: the Workspace API + worker in one container (they share the volume at `/opt/code/local_storage`) | https://terminal-api.hivra.ai |
| `terminal-web` | image `finos/workspace-web` | https://terminal.hivra.ai |
| `terminal-agent` | image `finos/workspace-agent` (needs the model provider key) | https://terminal-agent.hivra.ai |
| `agent-mcp` | image `finos/workspace-agent-mcp`, private only (`agent-mcp.railway.internal:8787`) | — |
| `Postgres`, `Redis` | Railway databases | private |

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
