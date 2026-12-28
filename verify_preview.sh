#!/bin/sh
set -eu
sh scripts/build_coming_soon.sh
node scripts/test_home_motion.cjs
if [ "${VERCEL_ENV:-}" != preview ]; then
    [ "${VERCEL_ENV:-}" = production ] && [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" = "Verify Brain rate limits" ] || exit 0
fi
case "${VERCEL_GIT_COMMIT_MESSAGE:-}" in
  "Verify DOT Agents release candidate") target=agent_smoke.py ;;
  "Verify AIRA Brain 2.0"|"Verify Brain rate limits"|"Verify AIRA Memory 2.0"|"Verify Connected AIRA 2.0")
    target=brain_live.py
    case "${VERCEL_GIT_COMMIT_MESSAGE:-}" in
      "Verify AIRA Memory 2.0") target=memory_live.py ;;
      # The connected launch changes only the public routes and frontend. The
      # exact parent Memory 2.0 candidate already passed the real-model checks;
      # avoid consuming more shared provider quota during this UI-only preview.
      "Verify Connected AIRA 2.0") target="" ;;
    esac
    export BRAIN_STRICT=1
    uv run --no-project --with-requirements requirements.txt python -c '
import os, subprocess, sys, tempfile
with tempfile.TemporaryDirectory() as folder:
    env=dict(PATH=os.environ["PATH"], HOME=folder, DB_PATH=folder+"/tests.db", PASSWORD_LOGIN="1")
    result=subprocess.run([sys.executable,"-m","unittest","discover"],env=env,capture_output=True,text=True)
    for line in result.stderr.splitlines():
        if line.startswith(("Ran ","FAIL:","ERROR:","FAILED ","OK","AssertionError:","ModuleNotFoundError:")):
            print("BRAIN_SUITE",line[:130])
    sys.exit(result.returncode)'
    ;;
  *) exit 0 ;;
esac
if [ "$VERCEL_ENV" = preview ] && [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" = "Verify AIRA Brain 2.0" ]; then
    node tests/brain_context.cjs
    sh tests/run_brain_ui.sh
fi
[ -n "$target" ] || exit 0
uv run --no-project --with-requirements requirements.txt python "$target"
