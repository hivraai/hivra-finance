#!/bin/sh
# Vendor keys come from Railway variables (TIINGO_API_KEY ...), written to OpenBB's user settings at
# boot so they never sit in the image.
set -e
mkdir -p "$HOME/.openbb_platform"
cat > "$HOME/.openbb_platform/user_settings.json" <<JSON
{"credentials": {"tiingo_token": "${TIINGO_API_KEY:-}"},
 "preferences": {"output_type": "OBBject"}}
JSON
(python /home/obb/summary.py || true) &
exec openbb-api --app /home/obb/hivra_app.py:create_app --factory --host 0.0.0.0 --port "${PORT:-6900}" --no-filter
