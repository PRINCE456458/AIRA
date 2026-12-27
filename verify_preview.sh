#!/bin/sh
set -eu
[ "${VERCEL_ENV:-}" = preview ] || exit 0
case "${VERCEL_GIT_COMMIT_MESSAGE:-}" in
  "Verify DOT Agents release candidate") target=agent_smoke.py ;;
  "Baseline AIRA Brain"|"Verify AIRA Brain 2.0") target=brain_live.py ;;
  *) exit 0 ;;
esac
uv run --no-project --with-requirements requirements.txt python "$target"
