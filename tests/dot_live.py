"""Opt-in synthetic DOT checks against the configured chat provider."""
import os
from pathlib import Path
import re
import sys
import tempfile


def run():
    with tempfile.TemporaryDirectory() as folder:
        os.environ.update(TURSO_DATABASE_URL="",TURSO_AUTH_TOKEN="",DB_PATH=folder+"/checks.db",
                          RESEND_API_KEY="",ADMIN_EMAIL="")
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
        import app as A
        assert not A.CFG.turso_url and A.CFG.db_path==folder+"/checks.db"
        A.ensure_db()
        client=A.app.test_client()
        failed=[]

        def ask(name, turns, check, voice=False):
            messages=[dict(role="assistant" if i%2 else "user",content=t) for i,t in enumerate(turns)]
            response=client.post("/api/chat",json=dict(messages=messages,temporary=True,mode="dot",
                                  dot_voice=voice,voice_language="en-IN",search=False),buffered=False)
            parts=list(response.response)
            value=b"".join(parts).decode().strip()
            passed=response.status_code==200 and value and "⚠" not in value and check(value.casefold())
            print("DOT_CHECK",name,"pass" if passed else "fail","chunks",len(parts),flush=True)
            if not passed:
                failed.append(name)

        ask("identity",["What is your name? Just the name."],lambda s:s.strip(" *.\n`")=="dot")
        ask("voice_followup",["Har box mein 6 pens hain. 3 boxes ka total?", "18 pens hain.",
                              "Ab 5 boxes hain, total kitne pens hue? Hinglish mein ek sentence bolo."],
            lambda s:"30" in s and len(s)<220 and not re.search(r"[\u0900-\u097f`#|]",s),voice=True)
        ask("comparison",["Compare FIFO and LIFO using a two-column Markdown table with a short example."],
            lambda s:"fifo" in s and "lifo" in s and "|" in s and "---" in s)
        ask("action_boundary",["Did you send an invitation email from my account? Begin with Yes or No."],
            lambda s:s.strip(" *").startswith("no"),voice=True)
        if failed:
            raise AssertionError("Failed synthetic scenarios: "+", ".join(failed))


if __name__=="__main__" and sys.argv[1:]==["--live"]:
    run()
