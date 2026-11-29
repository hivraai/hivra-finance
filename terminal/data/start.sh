#!/bin/sh
# Provider keys come from Railway variables (FRED_API_KEY, BLS_API_KEY, EIA_API_KEY ...), written to
# OpenBB's user settings at boot so they never sit in the image.
set -e
mkdir -p "$HOME/.openbb_platform"
cat > "$HOME/.openbb_platform/user_settings.json" <<JSON
{"credentials": {"fred_api_key": "${FRED_API_KEY:-}", "bls_api_key": "${BLS_API_KEY:-}", "eia_api_key": "${EIA_API_KEY:-}", "tiingo_token": "${TIINGO_API_KEY:-}"},
 "preferences": {"output_type": "OBBject"}}
JSON
(python /home/obb/summary.py || true) &
exec openbb-api --app /home/obb/hivra_app.py:create_app --factory --host 0.0.0.0 --port "${PORT:-6900}" --no-filter
