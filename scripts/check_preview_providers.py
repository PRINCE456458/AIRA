"""One bounded, opt-in provider smoke for the explicitly approved Groq preview commit.
No user content, credentials, raw responses, audio or database access are printed.
Failures preserve the protected UI preview but mean provider functionality is unverified.
"""
import os
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import requests
from aira_core.contracts import Settings, TurnRequest
from aira_core.engine import Engine

MESSAGE = "Restore Groq for protected AIRA voice preview"


def check():
    if (os.getenv("VERCEL_ENV") != "preview"
            or os.getenv("VERCEL_GIT_COMMIT_REF") != "dev/aira-workspace-20261229"
            or os.getenv("VERCEL_GIT_COMMIT_MESSAGE") != MESSAGE
            or os.getenv("AIRA_PREVIEW_GROQ") != "1"):
        print("GROQ_LIVE SKIPPED: preview opt-in not active")
        return
    cfg = Settings.groq_preview()
    if not cfg.ready():
        print("GROQ_LIVE BLOCKED: existing key, model or Groq endpoint configuration not valid")
    else:
        started = time.monotonic()
        try:
            engine = Engine(cfg, log=lambda *a, **k: None, budget=20)
            result = "".join(engine.stream(TurnRequest("Respond briefly.",
                     [{"role":"user", "content":"Say hello in two words."}], 192, .2, "low")))
            if not result.strip():
                raise ValueError("empty reply")
            print("GROQ_LIVE PASS: completed real reply in %d ms" % ((time.monotonic()-started)*1000))
        except Exception:
            print("GROQ_LIVE FAIL: could not verify a completed reply; check provider credentials, quota and model")
    key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    voice = os.getenv("ELEVENLABS_VOICE_ID", "").strip()
    if not voice:
        legacy = os.getenv("ELEVLABS_VOICE_LABS", "").strip()
        if re.fullmatch(r"[A-Za-z0-9]{20}", legacy): voice=legacy
    if not key or voice==key or voice.startswith("sk_") or not re.fullmatch(r"[A-Za-z0-9_-]{6,64}", voice):
        print("ELEVENLABS_LIVE BLOCKED: valid server-side voice settings unavailable")
        return
    started=time.monotonic()
    try:
        with requests.post("https://api.elevenlabs.io/v1/text-to-speech/"+voice,
                           headers={"xi-api-key":key,"Accept":"audio/mpeg"},
                           json={"text":"Hello Dot.","model_id":"eleven_multilingual_v2"},
                           timeout=(4,20),allow_redirects=False,stream=True) as reply:
            content=next(reply.iter_content(chunk_size=4096),b"") if reply.status_code==200 else b""
            if reply.status_code==200 and reply.headers.get("Content-Type","").startswith("audio/mpeg") and content:
                print("ELEVENLABS_LIVE PASS: real audio bytes received in %d ms" % ((time.monotonic()-started)*1000))
            else:
                print("ELEVENLABS_LIVE FAIL: provider did not return valid audio response (HTTP %d)" % reply.status_code)
    except requests.RequestException:
        print("ELEVENLABS_LIVE FAIL: provider connection unavailable")


if __name__ == "__main__":
    check()
