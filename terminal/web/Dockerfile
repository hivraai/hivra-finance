# HIVRA Terminal web app: FINOS Workspace web (Apache-2.0), pinned, with HIVRA's brand files and theme.
# The base image is FROM scratch (no shell), so the label patch runs in a throwaway stage.
FROM finos/workspace-web:v0.1.0-alpha.1 AS upstream

FROM alpine:3.22 AS patch
COPY --from=upstream /usr/share/nginx/html /html
# The sign-in goes through finance.hivra.ai (OIDC in the "Okta" slot): name it for what it is.
RUN grep -rl "Sign in with Okta" /html | xargs -r sed -i "s/Sign in with Okta/Sign in with HIVRA/g"
COPY brand/ /html/brand/
RUN cp /html/brand/mark.svg /html/logo.svg \
 && cp /html/brand/logo-light.svg /html/assets/images/logo-horizontal-color.svg \
 && cp /html/brand/logo-dark.svg /html/assets/images/logo-horizontal-white.svg

FROM finos/workspace-web:v0.1.0-alpha.1
COPY --from=patch --chown=101:101 /html /usr/share/nginx/html
