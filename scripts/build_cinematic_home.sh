#!/bin/sh
# Build AIRA's original cinematic hero while retaining all Flask routes.
set -eu
cd "$(dirname "$0")/../cinematic"
npm ci --include=dev --no-audit --no-fund
npm run build
