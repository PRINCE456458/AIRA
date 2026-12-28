#!/bin/sh
# Optional preview-only runner. Dependencies and browser profile never ship to clients.
set -eu
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
env -i PATH="$PATH" HOME="$tmp" TMPDIR="$tmp" npm install --prefix "$tmp" \
  --no-audit --no-fund --ignore-scripts --no-package-lock \
  playwright-core@1.56.1 @sparticuz/chromium@141.0.0
env -i PATH="$PATH" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
  AIRA_CI_BROWSER=1 node tests/brain_ui.cjs
