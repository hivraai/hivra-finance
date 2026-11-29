# HIVRA Terminal data engine: the OpenBB Platform (Apache-2.0) served by openbb-platform-api, which
# generates the widgets.json the terminal reads. Private only: terminal-api reaches it on Railway's
# private network; it has no public domain.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 HOME=/home/obb
RUN useradd -m -u 1000 obb
# Routers (what you can ask) + providers. The 1.x line (core <2), the one OpenBB Workspace runs on:
# the paid vendors (Tiingo for prices and news) were never ported to 2.x. Each provider is named
# instead of the `openbb` bundle, which would also bring Yahoo (personal use only).
RUN pip install \
    "openbb-core[pandas]>=1.6.10,<2" "openbb-platform-api>=1.3,<2" \
    "openbb-equity<2" "openbb-economy<2" "openbb-fixedincome<2" "openbb-news<2" "openbb-etf<2" "openbb-index<2" \
    "openbb-derivatives<2" "openbb-commodity<2" "openbb-currency<2" "openbb-crypto<2" "openbb-regulators<2" \
    "openbb-sec<2" "openbb-fred<2" "openbb-federal-reserve<2" "openbb-cboe<2" "openbb-oecd<2" "openbb-imf<2" "openbb-bls<2" \
    "openbb-government-us<2" "openbb-ecb<2" "openbb-finra<2" "openbb-us-eia<2" "openbb-cftc<2" \
    "openbb-charting<4" "openbb-tiingo<2"
COPY start.sh /start.sh
COPY summary.py hivra_app.py /home/obb/
USER obb
CMD ["sh", "/start.sh"]
