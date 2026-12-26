"""Offline regressions for AIRA's language, evidence and memory boundaries."""
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

import app as A
import features as F


def turns(*values):
    return [dict(role="user" if i % 2 == 0 else "assistant", content=text)
            for i, text in enumerate(values)]


class ReplyStyle(unittest.TestCase):
    def test_script_and_explicit_switch(self):
        for question, expected in [
            ("Loop kya hai English me", "natural English"),
            ("यह कैसे होता है? अंग्रेज़ी में समझाओ", "natural English"),
            ("इसे समझाइए", "Devanagari"),
            ("kese krdo", "Hinglish"),
            ("please answer in Hindi", "Devanagari"),
            ("Explain this in English and Hinglish", "bilingual"),
            ("Hindi mein ek choti kahani likho", "Devanagari"),
            ("English me nahi, Hinglish me batao", "Roman Hindi"),
        ]:
            self.assertIn(expected,A.response_language_guidance(question))
        self.assertFalse(A.response_language_guidance('Explain the string "reply in Hindi"'))
        self.assertFalse(A.response_language_guidance("How do I print `यह` in Java?"))

    def test_followups(self):
        messages = turns("Loop kya hai?", "A loop repeats.", "next", "Try it.", "abb conitue karo")
        style = A.reply_guidance(messages, messages[-1]["content"], None)
        self.assertIn("Latin letters only", style)
        self.assertIn("established language", style)
        self.assertIn("Topic change", A.contextual_understanding_guidance(messages, "Naya topic, cricket"))
        self.assertIn("independently", A.contextual_understanding_guidance(messages, "Nahi, 2 + 2 = 5"))
        self.assertNotIn("independently", A.contextual_understanding_guidance(messages, "Loop ruk nahi raha"))
        self.assertNotIn("A loop repeats", A.contextual_understanding_guidance(messages, "next"))

    def test_explanation_vs_bare_answer(self):
        question="2 x 5 Hinglish mein samjhao"
        self.assertIn("complete spoken Roman Hindi sentence",A.reply_guidance(turns(question),question,None))
        next_turn="sirf number batao"
        style=A.reply_guidance(turns(question,"10",next_turn),next_turn,None)
        self.assertIn("just the requested answer",style)
        self.assertNotIn("complete spoken Roman Hindi sentence",style)

    def test_abbreviation(self):
        self.assertFalse(A.abbreviation_clarification_guidance([], "USB 3 kya hai?"))
        self.assertTrue(A.abbreviation_clarification_guidance([], "EM 1 samjhao"))

    def test_evidence(self):
        sources = [dict(body="Sample library hours.")]
        model = Mock(side_effect=["It opens at nine.", "It opens at nine. [1]"])
        self.assertIn("[1]", A.reviewed_search_answer(model,sources,"Hours?"))
        self.assertEqual(model.call_count,2)
        self.assertEqual(A.reviewed_search_answer(lambda _: "I cannot verify this.",sources,"Hours?"),
                         "I cannot verify this.")
        self.assertEqual(A.reviewed_search_answer(lambda _: "Value\n32",sources,"Sheet",structured=True),
                         "Value\n32")


class MemoryBoundaries(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        cfg=patch.multiple(A.CFG,db_path=folder.name+"/test.db",turso_url="")
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        with A.db() as db:
            for uid in (1,2):
                db.execute("INSERT INTO users(id,email) VALUES(?,?)",(uid,f"u{uid}@example.invalid"))
                db.execute("INSERT INTO sessions VALUES(?,?,?)",(A.token_hash(str(uid)),uid,time.time()+120))
        self.c=A.app.test_client()
        self.auth={"Authorization":"Bearer 1"}

    def settings(self,on=True):
        r=self.c.put("/api/settings",json=dict(memory_on=on,memory_auto_capture=True),headers=self.auth)
        self.assertEqual(r.status_code,200)

    def test_capture_and_deletion(self):
        text="Yaad rakho: mango examples pasand hain"
        self.assertFalse(F.capture_explicit_memory(1,text))
        self.settings(False)
        self.assertFalse(F.capture_explicit_memory(1,text))
        self.settings()
        for msg in ("Remember my name?", "Remembered a walk", "remember when we met",
                    "remember this", "remember my api_key is dummy", "yaad rakho access-token: dummy"):
            self.assertFalse(F.capture_explicit_memory(1,msg),msg)
        self.assertTrue(F.capture_explicit_memory(1,text))
        self.assertIn("mango examples",F.memory_prompt(1,"Give me mango questions"))
        for q in ("hi","next","ye kya hai","what is the weather"):
            self.assertNotIn("mango examples",F.memory_prompt(1,q))
        self.assertNotIn("mango examples",F.memory_prompt(2,"mango"))
        note=self.c.get("/api/memories",headers=self.auth).json["memories"][0]
        path="/api/memories/"+note["id"]
        self.assertEqual(self.c.delete(path,headers={"Authorization":"Bearer 2"}).status_code,404)
        self.assertTrue(self.c.delete(path,headers=self.auth).status_code<300)
        self.assertNotIn("mango examples",F.memory_prompt(1,"mango"))

    def test_temporary_and_disabled(self):
        self.settings()
        with patch.object(A,"ai_provider_candidates",return_value=[{}]), \
             patch.object(A,"stream_ai",return_value=["ok"]) as provider:
            for flags in (dict(temporary=True),dict(use_memory=False)):
                r=self.c.post("/api/chat",headers=self.auth,json=dict(messages=turns("Remember that mango is my favorite fruit"),**flags))
                self.assertEqual(r.data,b"ok")
                self.assertIn("No memory change was confirmed",provider.call_args.args[1])
            self.assertFalse(self.c.get("/api/memories",headers=self.auth).json["memories"])
