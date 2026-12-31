"""Small multilingual objective benchmark. Fixture-only by default.

The --live option makes at most four explicit zero-price OpenRouter calls using
server-side configuration, after owner authorization. Never logs secrets or raw
responses. This is a limited smoke benchmark, not a general intelligence score.
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aira_core.contracts import TurnRequest
from aira_core.model_hub import ModelHub
from aira_core.chat_context import plan

CASES = [
    ("english_code", "Return only valid JSON with key answer and integer value from len([1,2,3]).", 3),
    ("hindi_math", "केवल JSON दो, answer key में 17 × 6 का पूर्णांक उत्तर।", 102),
    ("hinglish_math", "Sirf valid JSON return karo. answer key ka integer value 81 ka square root hai.", 9),
    ("gujarati_math", "માત્ર માન્ય JSON આપો: answer કીમાં 25 + 37 નું પૂર્ણાંક મૂલ્ય.", 62),
]

def assess(text, answer):
    try:
        obj = json.loads(text)
        return isinstance(obj,dict) and set(obj)=={"answer"} and type(obj["answer"]) is int and obj["answer"]==answer
    except (ValueError, TypeError):
        return False

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--live",action="store_true",help="after explicit authorization only")
    parser.add_argument("--model",help="exact verified free model ID")
    args=parser.parse_args()
    hub=None
    if args.live:
        if not args.model or not args.model.endswith(":free"):
            parser.error("--live requires the exact free model ID")
        hub=ModelHub.load()
        if not hub.configured():
            parser.error("Server-side Model Hub not configured")
        if not any(x["id"]==args.model and x["enabled"] and x["free"] for x in hub.options()):
            parser.error("Model is not currently verified free")
    results=[]
    for name,prompt,expected in CASES:
        started=time.monotonic(); status="complete"
        try:
            if hub:
                engine=hub.engine(args.model,log=lambda *a,**k:None)
                engine.budget=20
                metadata=hub.catalog()[args.model]
                system="Follow the user's output format exactly. Do not add Markdown."
                turns,tokens,_=plan(system,[{"role":"user","content":prompt}],128,metadata)
                out="".join(engine.stream(TurnRequest(system,turns,tokens,.2,"low",supported_parameters=tuple(metadata.get("supported_parameters",())),reasoning_efforts=tuple(metadata.get("reasoning_efforts",())))))
            else:
                out=json.dumps({"answer":expected})
            passed=assess(out,expected)
        except Exception:
            status="provider_failed";passed=False
        results.append({"case":name,"status":status,"passed":passed,"elapsed_ms":round((time.monotonic()-started)*1000)})
    print(json.dumps({"mode":"live" if hub else "deterministic_fixture","model":args.model if hub else None,"results":results},indent=2))
    return int(not all(x["passed"] for x in results))

if __name__=="__main__":
    raise SystemExit(main())
