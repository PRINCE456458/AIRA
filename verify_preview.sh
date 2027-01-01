#!/bin/sh
set -eu
sh scripts/build_coming_soon.sh
sh scripts/build_cinematic_home.sh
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
    for label, args in (("CORE_SUITE", []), ("REGRESSION_SUITE", ["-s", "tests"])):
        env=dict(PATH=os.environ["PATH"], HOME=folder, DB_PATH=folder+"/"+label+".db", PASSWORD_LOGIN="1", AIRA_IGNORE_DOTENV="1")
        result=subprocess.run([sys.executable,"-m","unittest","discover",*args],env=env,capture_output=True,text=True)
        for line in result.stderr.splitlines():
            if line.startswith(("Ran ","FAIL:","ERROR:","FAILED ","OK","ModuleNotFoundError:")):
                print(label,line[:130])
        if result.returncode:
            sys.exit(result.returncode)'
node tests/brain_context.cjs
node tests/chat_stream_events.cjs
node tests/chat_v3_runs.cjs
node tests/chat_v3_localfiles.cjs
TZ=Asia/Kolkata node tests/day_intent.cjs
uv run --no-project --with-requirements requirements.txt python tests/day_server.py
# Only the owner-approved Groq restoration commit gets one tiny live synthetic
# provider smoke. No real user data, secrets or raw provider output are logged.
if [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" = "Restore Groq for protected AIRA voice preview" ] && [ "${AIRA_PREVIEW_GROQ:-}" = 1 ]; then
  uv run --no-project --with-requirements requirements.txt python scripts/check_preview_providers.py
fi
if [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" = "Redesign AIRA sky glow and recover long chat" ] && [ "${AIRA_PREVIEW_GROQ:-}" = 1 ]; then
  uv run --no-project --with-requirements requirements.txt python scripts/check_long_prompt.py
fi
# One explicit free-only synthetic smoke on the owner-approved connection commit.
if [ "${VERCEL_GIT_COMMIT_MESSAGE:-}" = "Improve text-chat reliability and complete streaming" ] && [ "${AIRA_MODEL_HUB_ENABLED:-}" = 1 ]; then
  uv run --no-project --with-requirements requirements.txt python scripts/check_preview_openrouter.py
fi
