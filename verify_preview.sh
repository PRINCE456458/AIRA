#!/bin/sh
set -eu
sh scripts/build_coming_soon.sh
node scripts/test_home_motion.cjs
[ "${VERCEL_ENV:-}" = preview ] || exit 0
case "${VERCEL_GIT_COMMIT_REF:-}" in
  dev/aira-core-20261229|dev/aira-workspace-20261229) ;;
  *) [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" = "Verify AIRA Core" ] || exit 0 ;;
esac
# No live AI requests, remote database, login credentials or release actions.
uv run --no-project --with-requirements requirements.txt python -c '
import os, subprocess, sys, tempfile
with tempfile.TemporaryDirectory() as folder:
    env=dict(PATH=os.environ["PATH"], HOME=folder, DB_PATH=folder+"/tests.db", PASSWORD_LOGIN="1")
    result=subprocess.run([sys.executable,"-m","unittest","discover"],env=env,capture_output=True,text=True)
    for line in result.stderr.splitlines():
        if line.startswith(("Ran ","FAIL:","ERROR:","FAILED ","OK","ModuleNotFoundError:")):
            print("CORE_SUITE",line[:130])
    sys.exit(result.returncode)'
node tests/brain_context.cjs
TZ=Asia/Kolkata node tests/day_intent.cjs
uv run --no-project --with-requirements requirements.txt python tests/day_server.py
