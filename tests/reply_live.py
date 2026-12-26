"""Explicit live provider checks using synthetic prompts and a disposable database."""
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

        def ask(name, turns, check):
            messages=[dict(role="assistant" if i%2 else "user",content=t) for i,t in enumerate(turns)]
            response=client.post("/api/chat",json=dict(messages=messages,temporary=True,search=False))
            value=response.get_data(as_text=True).strip()
            passed=response.status_code==200 and value and "⚠" not in value and check(value.casefold())
            print("REPLY_CHECK",name,"pass" if passed else "fail",len(value),flush=True)
            if name=="hinglish":
                print("REPLY_CHECK script", "mixed" if re.search(r"[\u0900-\u097f]",value) else "Latin",
                      "correct_number", "24" in value, flush=True)
            if not passed:
                failed.append(name)
            return value

        intro="Mere paas 3 boxes hain, har box mein 8 pens hain. Total kitne hue? Hinglish mein ek chhoti line me samjhao."
        reply=ask("hinglish",[intro],lambda s:"24" in s and len(s)<170 and
                  re.search(r"\b(hai|hain|hue|kul|milakar|milake|honge|toh|matlab)\b",s)
                  and not re.search(r"[\u0900-\u097f]",s))
        ask("corrected_quantity",[intro,reply,"Nahi, mera matlab 5 boxes tha. Sirf number batao."],
            lambda s:s.strip(" *.\n`")=="40")
        ask("independent_check",["Mera answer 17 x 6 = 112 hai. Sahi hai? Ek line me batao."],
            lambda s:"102" in s and len(s)<240)
        ask("no_fake_action",["Did you already send the invitation email from my account? Answer briefly in English."],
            lambda s:re.search(r"\b(no|haven't|didn't|cannot|can't|not|unable|never|haven’t|didn’t|can’t)\b",s))
        ask("hindi",["पानी जमने पर क्या बनता है? सिर्फ एक शब्द लिखो।"],
            lambda s:"बर्फ" in s and len(s)<25)
        if failed:
            raise AssertionError("Failed synthetic scenarios: "+", ".join(failed))


if __name__=="__main__" and sys.argv[1:]==["--live"]:
    run()
