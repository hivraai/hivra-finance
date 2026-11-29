# HIVRA Terminal market engine ("HIVRA Markets"): the OpenBB Platform on its 1.x line, which is where
# the licensed vendors live (none was ported to 2.x). Only the vendor panels are here — stock prices
# and charts, company and world news, ETF / FX / crypto history — so nothing repeats what the
# "HIVRA Data" engine (2.x, official sources) already serves. Private: no public domain.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 HOME=/home/obb
RUN useradd -m -u 1000 obb
RUN pip install \
    "openbb-core[pandas]>=1.6.10,<2" "openbb-platform-api>=1.3,<2" \
    "openbb-equity<2" "openbb-news<2" "openbb-etf<2" "openbb-currency<2" "openbb-crypto<2" "openbb-sec<2" \
    "openbb-charting<4" "openbb-tiingo<2" "pytz"
COPY start.sh /start.sh
COPY summary.py hivra_app.py /home/obb/
USER obb
CMD ["sh", "/start.sh"]
