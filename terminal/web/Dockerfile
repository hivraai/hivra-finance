# HIVRA Terminal web app: FINOS Workspace web (Apache-2.0), pinned, with HIVRA's brand files and theme.
# The base image is FROM scratch (no shell), so the patch runs in a throwaway stage.
FROM finos/workspace-web:v0.1.0-alpha.1 AS upstream

FROM alpine:3.22 AS patch
RUN apk add --no-cache curl
COPY --from=upstream /usr/share/nginx/html /html
# The sign-in goes through finance.hivra.ai (OIDC in the "Okta" slot): name it for what it is.
RUN grep -rl "Sign in with Okta" /html | xargs -r sed -i "s/Sign in with Okta/Sign in with HIVRA/g"
COPY brand/ /html/brand/
# finance.hivra.ai's faces (Inter text, Poppins headings, both OFL), self-hosted like the site does:
# the Latin woff2 files from Google Fonts, with the stylesheet pointed at our own copies.
RUN mkdir -p /html/brand/fonts && cd /html/brand/fonts \
 && curl -fsS -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36" \
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700;800&display=swap" -o google.css \
 && awk '/\/\* latin \*\//{keep=1} /\/\* /&&!/\/\* latin \*\//{keep=0} keep' google.css > latin.css \
 && i=0; for u in $(grep -oE 'https://fonts.gstatic.com/[^)]+\.woff2' latin.css); do i=$((i+1)); curl -fsS "$u" -o "f$i.woff2"; sed -i "s|$u|/brand/fonts/f$i.woff2|" latin.css; done \
 && mv latin.css fonts.css && rm google.css && test -s fonts.css && ls /html/brand/fonts | grep -q woff2
RUN cp /html/brand/mark.svg /html/logo.svg \
 && cp /html/brand/logo-light.svg /html/assets/images/logo-horizontal-color.svg \
 && cp /html/brand/logo-dark.svg /html/assets/images/logo-horizontal-white.svg

FROM finos/workspace-web:v0.1.0-alpha.1
COPY --from=patch --chown=101:101 /html /usr/share/nginx/html
