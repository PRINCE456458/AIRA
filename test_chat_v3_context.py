"""V3 private context contract: isolated SQLite with the real Flask account routes."""
import json
import os
import tempfile
import time
import unittest
from unittest.mock import patch

os.environ.setdefault("AIRA_IGNORE_DOTENV","1")
import app as A
from aira_core import chat_v3_context as V

# Standalone module tests also run before parent wiring is complete. Never
# initialize or modify the configured database: each test patches CFG first.
if "chat_v3_context_route" not in A.app.view_functions:
    V.register(A)
if V.SCHEMA[0] not in A.BASE_SQL:
    A.BASE_SQL+=V.SCHEMA


class ContextContract(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        self.addCleanup(patch.stopall)
        patch.multiple(A.CFG,db_path=temp.name+"/isolated.db",turso_url="",preview_db_error=None).start()
        A.init_db()
        with A.db() as db:
            for uid in (1,2):
                db.execute("INSERT INTO users(id,email) VALUES(?,?)",(uid,f"context{uid}@example.invalid"))
                db.execute("INSERT INTO sessions VALUES(?,?,?)",(A.token_hash(f"context{uid}"),uid,time.time()+300))
        self.client=A.app.test_client()
        self.headers={"Authorization":"Bearer context1","X-Aira-Owner":"1"}
        self.other={"Authorization":"Bearer context2","X-Aira-Owner":"2"}
        self.cid="abc123456789"
        self.base=[{"role":"user","content":"Use port 8000."},{"role":"assistant","content":"SQLite or PostgreSQL? Two choices."}]
        self.save(self.cid,self.base)

    def save(self,cid,messages,headers=None):
        r=self.client.put("/api/chats/"+cid,json={"title":"Original","mode":"aira","messages":messages},headers=headers or self.headers)
        self.assertEqual(r.status_code,200,r.get_data(as_text=True))

    def get(self,cid=None,headers=None):
        r=self.client.get("/api/chat-v3/context/"+(cid or self.cid),headers=headers or self.headers)
        self.assertEqual(r.status_code,200,r.get_data(as_text=True));return r.json

    def mutate(self,action,cid=None,status=200,version=None,headers=None,**data):
        cid=cid or self.cid
        version=self.get(cid,headers)["version"] if version is None else version
        r=self.client.post("/api/chat-v3/context/"+cid,json={"version":version,"action":action,**data},headers=headers or self.headers)
        self.assertEqual(r.status_code,status,r.get_data(as_text=True));return r.json

    def turn(self,cid=None,question="Continue",**extra):
        return V.context_for_turn(A,(1,),{"chat_id":cid or self.cid,"v3_context":True,**extra},question,None)

    def fork(self,index,cid=None,status=201):
        cid=cid or self.cid;c=self.get(cid)
        r=self.client.post("/api/chat-v3/context/"+cid+"/fork",json={"version":c["version"],"index":index,"revision":c["messages"][index]["revision"]},headers=self.headers)
        self.assertEqual(r.status_code,status,r.get_data(as_text=True));return r.json

    def test_pin_and_correction_branch(self):
        p=self.mutate("pin",text="Use port 8000 and run locally.")
        pin=p["pins"][0]["id"]
        self.assertIn("Use port 8000 and run locally.",self.turn()["context"])
        child=self.fork(1)["chat_id"]
        self.assertEqual(self.get(child)["pins"][0]["id"],pin)
        corrected=self.base+[{"role":"user","content":"Change port 8000 → 8007."},{"role":"assistant","content":"Updated."}]
        self.save(child,corrected)
        out=self.turn(child)
        self.assertIn("Use the new port, not the old one.",out["context"])
        self.assertEqual(out["records"][0]["kind"],"correction")
        self.assertEqual(out["omitted"][0]["reason"],"superseded_by_latest_correction")
        self.assertNotIn("Use port 8000 and run locally.",out["context"])
        self.assertNotIn("8007",self.turn()["context"])
        self.assertIn("Use port 8000",self.turn()["context"])
        self.mutate("remove_pin",child,id=pin)
        self.assertFalse(self.get(child)["pins"]);self.assertTrue(self.get()["pins"])
        self.assertEqual(self.get()["related"][0]["chat_id"],child)

    def test_current_explicit_correction_and_opt_out(self):
        self.mutate("pin",text="Use port 8000")
        out=self.turn(question="Actually use port 8007 instead of 8000.")
        self.assertIn("8007",out["context"]);self.assertEqual(out["omitted"][0]["kind"],"pin")
        self.assertEqual(self.turn(temporary=True)["records"],[])
        self.assertEqual(self.turn(v3_context=False)["context"],"")
        self.save(self.cid,self.base+[{"role":"user","content":"Change port 8000 → 8007"}])
        self.assertNotIn("8007",self.turn(use_history=False)["context"])

    def test_quote_revision_and_exact_unicode(self):
        unicode="Same quote 🌈 નમસ્તે\n"
        self.save(self.cid,self.base+[{"role":"assistant","content":unicode+"Other"}])
        rev=self.get()["messages"][2]["revision"]
        q=self.mutate("quote",index=2,revision=rev,start=0,end=len(unicode))
        self.assertTrue(q["quotes"][0]["available"])
        r=self.client.get("/api/chat-v3/context/"+self.cid+"/message",query_string={"index":2,"revision":rev},headers=self.headers)
        self.assertEqual(r.json["content"],unicode+"Other")
        self.assertIn(unicode,json.loads(self.turn()["context"].split("\n")[-1])[0]["text"])
        self.save(self.cid,self.base+[{"role":"assistant","content":"Changed"}])
        stale=self.turn();self.assertNotIn("Changed",stale["context"])
        self.assertEqual(stale["omitted"][0]["reason"],"stale_revision")
        self.mutate("quote",index=2,revision=rev,status=409)
        r=self.client.get("/api/chat-v3/context/"+self.cid+"/message",query_string={"index":2,"revision":rev},headers=self.headers)
        self.assertEqual(r.status_code,409)

    def test_guided_task_choice_and_branch_boundary(self):
        rev=self.get()["messages"][1]["revision"]
        self.mutate("choice",index=1,revision=rev,options=["SQLite","PostgreSQL"])
        self.mutate("task",goal="Create a local database",next_step="Install SQLite",guided=True)
        out=self.turn(question="બીજો")
        self.assertIn("PostgreSQL",out["context"]);self.assertIn("next actionable step",out["guidance"])
        child=self.fork(1)["chat_id"];self.assertIsNone(self.get(child)["choice"]);self.assertIsNone(self.get(child)["task"])
        self.save(self.cid,self.base+[{"role":"user","content":"Let's discuss the schema."}])
        out=self.turn(question="બીજો");self.assertEqual(out["omitted"][0]["reason"],"stale_choice")
        self.mutate("pin",text="Newer fact")
        older=self.fork(0)["chat_id"];self.assertEqual(self.get(older)["pins"],[])
        self.mutate("clear_task");self.assertEqual(self.turn()["guidance"],"")

    def test_owner_revision_and_deletion(self):
        self.mutate("pin",text="Private pin")
        base="/api/chat-v3/context/"+self.cid
        for url in (base,base+"/message?index=0",base+"/fork"):
            response=self.client.get(url,headers=self.other) if not url.endswith("/fork") else self.client.post(url,json={},headers=self.other)
            self.assertEqual(response.status_code,404)
        self.mutate("pin",version=0,text="Stale concurrent write",status=409)
        with self.assertRaisesRegex(ValueError,"unavailable"):
            V.context_for_turn(A,(2,),{"chat_id":self.cid,"v3_context":True},"Continue",None)
        response=self.client.post(base,json={"version":1,"action":"clear","temporary":True},headers=self.headers)
        self.assertEqual(response.status_code,400)
        self.assertEqual(self.get()["pins"][0]["text"],"Private pin")
        self.client.delete("/api/chats/"+self.cid,headers=self.headers)
        with A.db() as db:self.assertIsNone(db.execute("SELECT 1 FROM chat_v3_context WHERE chat_id=?",(self.cid,)).fetchone())
        with self.assertRaisesRegex(ValueError,"unavailable"):self.turn()

    def test_generic_correction_and_explicit_budget_receipt(self):
        self.mutate("pin",text="Use environment staging")
        out=self.turn(question="Change environment from staging to production.")
        self.assertEqual(out["records"][0]["key"],"environment")
        self.assertIn("production",out["context"])
        self.assertEqual(out["omitted"][0]["reason"],"superseded_by_latest_correction")
        self.assertFalse(self.turn(question="What does port 8000 → 8007 mean?")["records"][0]["kind"]=="correction")
        for i in range(5):self.mutate("pin",text=str(i)+"z"*1199)
        big=[{"role":"assistant","content":"q"*2400}]
        self.save(self.cid,self.base+big)
        rev=self.get()["messages"][2]["revision"]
        for i in range(4):self.mutate("quote",index=2,revision=rev)
        out=self.turn()
        self.assertTrue(any(x["reason"]=="context_budget" for x in out["omitted"]))
        self.assertLessEqual(sum(x["characters"] for x in out["records"]),V.MAX_SUPPLIED)

    def test_bounds_and_context_revision(self):
        self.mutate("pin",text="a"*1201,status=400)
        v=self.get()["version"]
        self.mutate("pin",text="First",version=v)
        self.mutate("pin",text="Second",version=v,status=409)
        self.mutate("choice",index=1,revision=self.get()["messages"][1]["revision"],options=["Invented","SQLite"],status=400)
        self.mutate("clear");self.assertEqual(self.turn()["context"],"")


if __name__ == "__main__":unittest.main()
