"""Regression coverage for AIRA memory topic continuity. No external providers."""
import tempfile
import time
import unittest
from unittest.mock import patch
import app as A
import features as F


def turns(*values):
    return [dict(role="user" if i % 2 == 0 else "assistant", content=text)
            for i,text in enumerate(values)]


class MemoryRetrieval(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        cfg=patch.multiple(A.CFG,db_path=folder.name+"/memory.db",turso_url="")
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        with A.db() as db:
            for uid in (1,2):
                db.execute("INSERT INTO users(id,email) VALUES(?,?)",(uid,f"memory{uid}@example.invalid"))
                db.execute("INSERT INTO sessions VALUES(?,?,?)",(A.token_hash(str(uid)),uid,time.time()+120))
        self.client=A.app.test_client()
        self.auth={"Authorization":"Bearer 1"}
        self.note("AIRA project uses a cream theme")
        self.note("Mathematics study uses worked examples")
        self.note("Roblox project is a city game")
        self.note("Private second user AIRA project",uid=2)

    def note(self,text,uid=1):
        with A.db() as db:
            db.execute("INSERT INTO memories(id,user_id,text,created) VALUES(?,?,?,?)",
                       (F._new_id(),uid,text,time.time()))

    def test_multilingual_alias(self):
        prompt=F.memory_prompt(1,"गणित समझाओ")
        self.assertIn("Mathematics study uses worked examples",prompt)
        self.assertNotIn("Roblox project",prompt)
        self.assertIn("Mathematics study uses worked examples",F.memory_prompt(1,"maths examples batao"))

    def test_short_continuation_uses_user_anchor(self):
        prompt=F.memory_prompt(1,"next",context_query="AIRA ka design improve karo")
        self.assertIn("AIRA project uses a cream theme",prompt)
        self.assertNotIn("Roblox project",prompt)
        self.assertNotIn("Private second user",prompt)
        self.assertNotIn("AIRA project",F.memory_prompt(1,"next"))

    def test_new_topic_does_not_inherit_old_anchor(self):
        prompt=F.memory_prompt(1,"aur Roblox",context_query="AIRA ka design improve karo")
        self.assertIn("Roblox project is a city game",prompt)
        self.assertNotIn("AIRA project",prompt)
        self.assertNotIn("AIRA project",F.memory_prompt(1,"weather",context_query="AIRA project"))

    def test_named_project_does_not_retrieve_unrelated_projects(self):
        prompt=F.memory_prompt(1,"AIRA project details")
        self.assertIn("AIRA project uses a cream theme",prompt)
        self.assertNotIn("Roblox project is a city game",prompt)

    def test_deduplicates_and_bounds_notes(self):
        rows=[("maths exercise",1),("MATHS exercise",2)]+[(f"maths practice {i}",i+3) for i in range(12)]
        notes=F.relevant_memory_notes(rows,"mathematics")
        self.assertEqual(len(notes),8)
        self.assertEqual(len({x.casefold() for x in notes}),8)
        duplicate=F.relevant_memory_notes(rows[:2],"mathematics")
        self.assertEqual(duplicate,["MATHS exercise"])

    def test_memory_off_and_temporary(self):
        response=self.client.put("/api/settings",json={"memory_on":False},headers=self.auth)
        self.assertEqual(response.status_code,200)
        self.assertNotIn("AIRA project",F.memory_prompt(1,"next",context_query="AIRA"))
        self.client.put("/api/settings",json={"memory_on":True},headers=self.auth)
        messages=turns("Explain AIRA design","Some details.","next")
        with patch.object(A,"ai_provider_candidates",return_value=[{}]),patch.object(A,"stream_ai",return_value=["ok"]) as provider:
            for flags in (dict(temporary=True),dict(use_memory=False)):
                r=self.client.post("/api/chat",headers=self.auth,json=dict(messages=messages,**flags))
                self.assertEqual(r.data,b"ok")
                self.assertNotIn("AIRA project uses",provider.call_args.args[1])

    def test_chat_injects_relevant_followup_note(self):
        messages=turns("Explain AIRA design","Assistant mentions Roblox.","next")
        with patch.object(A,"ai_provider_candidates",return_value=[{}]),patch.object(A,"stream_ai",return_value=["ok"]) as provider:
            r=self.client.post("/api/chat",headers=self.auth,json=dict(messages=messages))
            self.assertEqual(r.data,b"ok")
            prompt=provider.call_args.args[1]
            self.assertIn("AIRA project uses a cream theme",prompt)
            self.assertNotIn("Roblox project is a city game",prompt)

if __name__=="__main__":
    unittest.main()
