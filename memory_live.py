"""Preview-only, synthetic real-model memory verification. No real account data."""
import os
import tempfile
import time


def run():
    with tempfile.TemporaryDirectory() as folder:
        os.environ.update(TURSO_DATABASE_URL="", TURSO_AUTH_TOKEN="", DB_PATH=folder+"/memory-test.db",
                          RESEND_API_KEY="", ADMIN_EMAIL="", PER_MINUTE="20")
        import app as A
        import features as F
        assert not A.CFG.turso_url and A.CFG.db_path == folder+"/memory-test.db"
        A.ensure_db()
        token = "synthetic-memory-check"
        with A.db() as db:
            db.execute("INSERT INTO users(id,email) VALUES(?,?)", (1, "memory-preview@example.invalid"))
            db.execute("INSERT INTO sessions VALUES(?,?,?)", (A.token_hash(token), 1, time.time()+600))
            db.execute("INSERT INTO memories(id,user_id,text,created) VALUES(?,?,?,?)",
                       (F._new_id(), 1, "Atlas project theme identifier is CEDAR-79", time.time()))
            db.execute("INSERT INTO memories(id,user_id,text,created) VALUES(?,?,?,?)",
                       (F._new_id(), 1, "Orbit project theme identifier is BLUE-MARBLE-42", time.time()))
        client = A.app.test_client()
        auth = {"Authorization":"Bearer " + token}
        direct = "What is my Atlas project theme identifier? Answer only with the identifier."
        failures=[]
        def ask(name, turns, expected, **flags):
            response=client.post("/api/chat",headers=auth,json={
                "messages":[{"role":"user" if i%2==0 else "assistant","content":text}
                            for i,text in enumerate(turns)],
                "search":False,"thinking":"quick",**flags})
            body=response.get_data(as_text=True).upper()
            okay=response.status_code==200 and "⚠" not in body and expected(body)
            print("MEMORY_CHECK",name,"PASS" if okay else "FAIL","http",response.status_code,
                  "chars",len(body),flush=True)
            if not okay:failures.append(name)
            time.sleep(5)
        ask("named-topic",[direct],lambda s:"CEDAR-79" in s and "BLUE-MARBLE-42" not in s)
        ask("follow-up",[direct,"I have not answered yet.","next"],lambda s:"CEDAR-79" in s and "BLUE-MARBLE-42" not in s)
        ask("memory-disabled",[direct],lambda s:"CEDAR-79" not in s and "BLUE-MARBLE-42" not in s,use_memory=False)
        if failures:
            raise AssertionError("Memory checks failed: "+",".join(failures))
        print("MEMORY_CHECK all PASS",flush=True)


if __name__=="__main__":
    run()
