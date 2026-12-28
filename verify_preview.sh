#!/bin/sh
set -eu
sh scripts/build_coming_soon.sh
node scripts/test_home_motion.cjs
check="${VERCEL_GIT_COMMIT_MESSAGE:-}"
if [ "${VERCEL_ENV:-}" = production ]; then
    # Recheck the exact preview candidate using production providers before routing traffic.
    if [ "${VERCEL_GIT_COMMIT_REF:-}" = "feature/aira-brain-review-20261228" ] || [ "$check" = "Verify AIRA dual provider release" ]; then
        check="Verify AIRA dual provider release"
    elif [ "$check" != "Verify Brain rate limits" ]; then
        exit 0
    fi
elif [ "${VERCEL_ENV:-}" != preview ]; then
    exit 0
fi
case "$check" in
  "Verify DOT Agents release candidate") target=agent_smoke.py ;;
  "Verify AIRA My Day"|"Verify AIRA dual provider release"|"Verify AIRA Brain 2.0"|"Verify Brain rate limits"|"Verify AIRA Memory 2.0"|"Verify Connected AIRA 2.0")
    target=brain_live.py
    case "$check" in
      "Verify AIRA My Day") target="" ;;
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
if [ "$VERCEL_ENV" = preview ] && { [ "$check" = "Verify AIRA Brain 2.0" ] || [ "$check" = "Verify AIRA dual provider release" ]; }; then
    node tests/brain_context.cjs
    sh tests/run_brain_ui.sh
    # The dual-provider build runs the full live suite once, where both providers are configured.
    if [ "$check" = "Verify AIRA dual provider release" ]; then
        echo "BRAIN_STAGE Preview checks complete. Full live suite required in production build."
        exit 0
    fi
fi
if [ "$VERCEL_ENV" = preview ] && [ "$check" = "Verify AIRA My Day" ]; then
    node tests/brain_context.cjs
    TZ=Asia/Kolkata node tests/day_intent.cjs
    uv run --no-project --with-requirements requirements.txt python tests/day_server.py
fi
[ -n "$target" ] || exit 0
uv run --no-project --with-requirements requirements.txt python "$target"
