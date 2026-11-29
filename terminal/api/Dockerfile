# HIVRA Finance Terminal — FINOS Workspace API + worker (Apache-2.0, see terminal/README.md).
# Pinned: the project is alpha; upgrade on purpose, after a database backup.

# hivra-charts: FINOS's own Plotly plugin example at the pinned tag, rebuilt to draw the OpenBB
# engine's `chart` panels (only the id, name and handled type change).
FROM node:22-alpine AS charts
RUN apk add --no-cache curl
WORKDIR /src
ARG FW=https://raw.githubusercontent.com/finos-labs/finos-workspace/v0.1.0-alpha.1/docs/examples/plotly-charts
RUN mkdir -p src/assets src/skills \
 && for f in package.json package-lock.json build.mjs src/plugin.json src/entry.js src/entry.css src/assets/icon.svg src/skills/plotly-charts.md; do curl -fsS "$FW/$f" -o "$f"; done \
 && node -e "const fs=require('fs');const m=JSON.parse(fs.readFileSync('src/plugin.json','utf8'));m.id='hivra-charts';m.name='HIVRA charts';m.description='Draws the chart panels of the HIVRA data engine (OpenBB Platform Plotly figures) with plotly.js.';m.publisher={name:'HIVRA Finance'};let n=0;for(const w of m.contributes.widgets)for(const h of w.handles||[])if(h.type==='plotly'){h.type='chart';n++}if(n!==1)throw new Error('expected one plotly handle, found '+n);fs.writeFileSync('src/plugin.json',JSON.stringify(m,null,2))" \
 && npm ci --no-audit --no-fund && npm run build && mkdir -p /out && cp -r dist/hivra-charts /out/
# Our own plugins (hivra-table): version + checksum written into plugin.json, as the terminal requires.
COPY plugins/ /ours/
RUN node /ours/seal.mjs /ours && rm /ours/seal.mjs && cp -r /ours/* /out/

FROM finos/workspace-backend:v0.1.0-alpha.1
COPY --chown=1000:1000 start.py /opt/code/terminal_start.py
COPY --chown=1000:1000 grant_data.py /opt/code/terminal_grant_data.py
COPY --from=charts --chown=1000:1000 /out/ /opt/widget-plugins/
ENV WIDGET_PLUGINS_DIR=/opt/widget-plugins
CMD ["python", "/opt/code/terminal_start.py"]
