# HIVRA Terminal agent: FINOS Workspace agent (Apache-2.0), pinned; only its self-introduction is changed.
FROM finos/workspace-agent:v0.1.0-alpha.1 AS upstream

FROM alpine:3.22 AS patch
COPY --from=upstream /app/src/agent/prompt.ts /prompt.ts
RUN grep -q "financial agent for the FINOS Workspace. " /prompt.ts \
 && sed -i "s/You are an open-source, model-agnostic financial agent for the FINOS Workspace. /You are the financial agent of the HIVRA Terminal by HIVRA Finance. Call yourself the HIVRA Terminal agent; never call the product FINOS Workspace (that name below only refers to the platform's tool names). /" /prompt.ts \
 && grep -q "HIVRA Terminal agent" /prompt.ts

FROM finos/workspace-agent:v0.1.0-alpha.1
COPY --from=patch --chown=1000:1000 /prompt.ts /app/src/agent/prompt.ts
