#!/bin/sh
# Build the integrated marketing experience before the Flask deployment bundles static assets.
set -eu
cd "$(dirname "$0")/../teaser"
if command -v uv >/dev/null 2>&1; then uv run --no-project python fetch_portrait.py; else python3 fetch_portrait.py; fi
npm ci --include=dev --no-audit --no-fund
npm run build
