"""Bounded synthetic test only for the owner-approved free Model Hub Preview."""
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aira_core.model_hub import ModelHub
from aira_core.contracts import TurnRequest

EXPECTED_MESSAGE = "Improve text-chat reliability and complete streaming"

def check():
    if (os.getenv("VERCEL_ENV") != "preview"
            or os.getenv("VERCEL_GIT_COMMIT_REF") != "dev/aira-workspace-20261229"
            or os.getenv("VERCEL_GIT_COMMIT_MESSAGE") != EXPECTED_MESSAGE
            or os.getenv("AIRA_MODEL_HUB_ENABLED") != "1"):
        print("OPENROUTER_LIVE SKIPPED: specific Preview opt-in not active")
        return
    hub = ModelHub.load()
    if not hub.configured():
        print("OPENROUTER_LIVE BLOCKED: server-side key unavailable")
        return
    trace = {}
    try:
        options = hub.options()
        models = [row["id"] for row in options if row["enabled"] and row["free"]]
        print("OPENROUTER_LIVE CATALOG: %d verified-free text choices" % len(models))
        if not models:
            print("OPENROUTER_LIVE BLOCKED: no free text choices")
            return
        # One bounded request, using an explicitly verified zero-cost model.
        selected = next((m for m in models if "flash" in m.lower() or "mini" in m.lower()), models[0])
        print("OPENROUTER_LIVE SELECTED: " + selected)
        engine = hub.engine(selected, log=lambda *a, **kw: None)
        engine.budget = 20
        start = time.monotonic()
        result = "".join(engine.stream(TurnRequest("Respond briefly.", [
            {"role": "user", "content": "Say hello in two words."}], 96, .2, "low"), trace))
        if not result.strip():
            raise ValueError("empty reply")
        print("OPENROUTER_LIVE PASS: %s completed real reply in %d ms" % (selected, (time.monotonic()-start)*1000))
    except Exception:
        # Never print key, upstream error body, raw response or user data.
        status=trace.get("transport_status") or trace.get("outcome")
        safe_status=status if status in ("rate_limited","provider_auth","provider_unavailable","provider_error","timeout","length_limited","refused","incomplete") else "unconfirmed_completion"
        print("OPENROUTER_LIVE FAIL: " + safe_status + "; no paid fallback and no raw provider response logged")

if __name__ == "__main__":
    check()
