# HIVRA Terminal data engine: the OpenBB Platform (Apache-2.0) served by openbb-platform-api, which
# generates the widgets.json the terminal reads. Private only: terminal-api reaches it on Railway's
# private network; it has no public domain.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 HOME=/home/obb
RUN useradd -m -u 1000 obb
# Routers (what you can ask) + providers that need no paid licence (official/public sources).
# All on the 2.x line; openbb-regulators is still 1.x (pins core<2), so it is left out and SEC data
# comes through openbb-sec.
RUN pip install \
    "openbb-core[pandas]==2.0.1" "openbb-platform-api==2.0.1" \
    "openbb-equity>=2" "openbb-economy>=2" "openbb-fixedincome>=2" "openbb-news>=2" "openbb-etf>=2" "openbb-index>=2" \
    "openbb-derivatives>=2" "openbb-commodity>=2" "openbb-currency>=2" "openbb-crypto>=2" \
    "openbb-sec>=2" "openbb-fred>=2" "openbb-federal-reserve>=2" "openbb-cboe>=2" "openbb-oecd>=2" "openbb-imf>=3" "openbb-bls>=2" \
    "openbb-government-us>=2" "openbb-ecb>=2" "openbb-finra>=2" "openbb-us-eia>=2" "openbb-cftc>=2" \
    "openbb-charting>=2"
COPY start.sh /start.sh
COPY summary.py hivra_app.py /home/obb/
USER obb
CMD ["sh", "/start.sh"]
