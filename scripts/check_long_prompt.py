"""Bounded synthetic check of the existing Groq connection; protected preview only."""
import os
from pathlib import Path
import sys
import time
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from aira_core.contracts import Settings,TurnRequest
from aira_core.engine import Engine

def main():
    if (os.getenv("VERCEL_ENV")!="preview"
        or os.getenv("VERCEL_GIT_COMMIT_REF")!="dev/aira-workspace-20261229"
        or os.getenv("AIRA_PREVIEW_GROQ")!="1"
        or os.getenv("VERCEL_GIT_COMMIT_MESSAGE")!="Redesign AIRA sky glow and recover long chat"):
        print("LONG_GROQ SKIPPED")
        return
    cfg=Settings.groq_preview()
    if not cfg.ready():
        print("LONG_GROQ BLOCKED: provider configuration unavailable")
        return
    # Generic synthetic content, no private user prompt or database records.
    prefix="Read this complete synthetic brief. Do not create a site or execute any tools. "
    marker="\nFinal check marker: BLUE-RIVER. Reply with the exact final check marker only."
    filler="\n".join(f"Requirement {i:02d}: use an accessible calm interface with responsive layout and keyboard controls." for i in range(1,700))
    brief=prefix+filler[:50000-len(prefix)-len(marker)]+marker
    started=time.monotonic()
    try:
        reply="".join(Engine(cfg,log=lambda *a,**k:None,budget=20).stream(TurnRequest(
            "Respond directly with the requested marker.",[{"role":"user","content":brief}],128,.1,"low")))
        if "BLUE-RIVER" in reply.upper():
            print("LONG_GROQ PASS: %d-character synthetic brief produced expected marker in %d ms"%(len(brief),(time.monotonic()-started)*1000))
        else:
            print("LONG_GROQ FAIL: provider reply did not contain expected marker")
    except Exception:
        print("LONG_GROQ FAIL: provider did not complete a visible answer")
if __name__=="__main__":main()
