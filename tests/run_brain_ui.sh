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
  AIRA_CI_BROWSER=1 node tests/workspace_tools_ui.cjs
# New independent browser fixtures, all offline.
for suite in image_studio_ui shopping_research_ui shopping_profile_ui task_templates_ui explore_canvas_ui chat_v3_compare_ui chat_v3_edits_ui chat_v3_evidence_ui chat_v3_library_ui chat_v3_app_actions; do
  env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
    AIRA_CI_BROWSER=1 node "tests/$suite.cjs"
done
# Separate empty databases avoid consuming another suite's daily signup cap.
if [ -n "${AIRA_PYTHON:-}" ]; then
  for suite in spaces_hub_ui smart_library_ui study_roadmap_ui files_insights_ui login_redesign chat_v3_context_ui automation_ui live_voice_ui cosmic_ui cinematic_home_ui cinematic_workspace_ui ocean_home_ui; do
    env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
      AIRA_CI_BROWSER=1 "$AIRA_PYTHON" tests/workspace_server.py "$suite"
  done
  # The actual original homepage, including the low-graphics path, must open
  # in the serverless browser. GPU paths are separately tested locally.
  env -i PATH="$PATH" LD_LIBRARY_PATH="$libs/lib:$libs/al2023/lib:$libs/lib64" HOME="$tmp" TMPDIR="$tmp" NODE_PATH="$tmp/node_modules" \
    AIRA_CI_BROWSER=1 AIRA_MOTION_TARGETS=768,360 "$AIRA_PYTHON" tests/workspace_server.py motion_lab_ui
fi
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
