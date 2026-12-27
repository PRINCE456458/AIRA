#!/bin/sh
set -eu
if [ "${VERCEL_ENV:-}" != preview ]; then
    [ "${VERCEL_ENV:-}" = production ] && [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" = "Verify Brain rate limits" ] || exit 0
fi
case "${VERCEL_GIT_COMMIT_MESSAGE:-}" in
  "Verify DOT Agents release candidate") target=agent_smoke.py ;;
  "Verify AIRA Brain 2.0"|"Verify Brain rate limits"|"Verify AIRA Memory 2.0")
    target=brain_live.py
    [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" != "Verify AIRA Memory 2.0" ] || target=memory_live.py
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
uv run --no-project --with-requirements requirements.txt python "$target"
