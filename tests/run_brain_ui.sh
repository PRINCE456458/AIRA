#!/bin/sh
# Optional preview-only runner. Dependencies and browser profile never ship to clients.
set -eu
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
env -i PATH="$PATH" HOME="$tmp" TMPDIR="$tmp" npm install --prefix "$tmp" \
  --no-audit --no-fund --ignore-scripts --no-package-lock \
  playwright-core@1.56.1 @sparticuz/chromium@141.0.0
# Use the serverless shared libraries bundled
# with the pinned Linux browser for this process only.
libs="$tmp/browser-libs"
mkdir -p "$libs"
env -i PATH="$PATH" node -e 'const fs = require("node:fs"), zlib = require("node:zlib")
fs.createReadStream(process.argv[1]).pipe(zlib.createBrotliDecompress()).pipe(process.stdout)' \
  "$tmp/node_modules/@sparticuz/chromium/bin/al2023.tar.br" | tar -xf - -C "$libs"
env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
  AIRA_CI_BROWSER=1 node tests/brain_ui.cjs
env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
  AIRA_CI_BROWSER=1 node tests/model_hub_ui.cjs
env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
  AIRA_CI_BROWSER=1 node tests/system_map.cjs
env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
  AIRA_CI_BROWSER=1 node tests/bowl_home.cjs
env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
  AIRA_CI_BROWSER=1 node tests/auth_return.cjs
if [ -n "${DAY_ORIGIN:-}" ]; then
  env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
    DAY_ORIGIN="$DAY_ORIGIN" node tests/home_phone.cjs
  env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
    DAY_ORIGIN="$DAY_ORIGIN" node tests/day_ui.cjs
  # The My Day server already has three signups. Keep the real five-account limit.
  env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
    AIRA_CI_BROWSER=1 DAY_ORIGIN="$DAY_ORIGIN" node tests/quiz_ui.cjs
fi
