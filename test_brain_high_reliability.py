"""Local, fixture-only high-mode regressions: exact prompts, model fit, streams."""
import json
import unittest
from unittest.mock import patch,MagicMock
import test_brain
import test_model_hub
from aira_core.chat_context import fitting_free_models
from aira_core.chat_v3_policy import current_correction_guidance

class HighModeChat(unittest.TestCase):
    setUp=test_brain.Brain.setUp
    ask=test_brain.Brain.ask

    def test_high_math_is_not_guessed(self):
        with patch("app.stream_ai",return_value=["incorrect"]) as provider:
            self.assertEqual(self.ask("Calculate 7/8.",thinking="deep"),"0.875")
            self.assertEqual(self.ask("17 × 6 = ?",thinking="deep"),"102")
            provider.assert_not_called()

    def test_no_visible_reply_is_failure_not_success(self):
        for pieces in ([],[" ","\n"]):
            with self.subTest(pieces=pieces),patch("app.stream_ai",return_value=iter(pieces)):
                res=self.client.post("/api/chat",json={"messages":[{"role":"user","content":"Hello"}],"temporary":True,"thinking":"deep","search":False},headers={"Accept":"text/event-stream"})
                self.assertEqual(res.status_code,200)
                frames=res.get_data(as_text=True).strip().split("\n\n")
                self.assertEqual(len(frames),1)
                status=json.loads(frames[0].splitlines()[1][6:])["status"]
                self.assertEqual(status,"failed")

    def test_long_high_budget_and_exact_stream(self):
        import app
        text="Constraints: "+("Read each detail carefully. "*350)+"\nFinal marker."
        history=[{"role":"user","content":"Use Python."},{"role":"assistant","content":"Understood."},{"role":"user","content":text}]
        with patch.object(app.CFG,"max_tokens",2048),patch.object(app.CFG,"builder_tokens",8192),patch("app.stream_ai",return_value=iter(["  ","Hello"," complete"])) as provider:
            r=self.client.post("/api/chat",json={"messages":history,"temporary":True,"thinking":"deep","search":False})
            self.assertEqual(r.get_data(as_text=True),"  Hello complete")
            self.assertEqual(provider.call_args.args[0][-1]["content"],text)
            self.assertEqual(provider.call_args.args[3],4096)

class ModelAndContext(unittest.TestCase):
    def test_context_fit_prioritizes_full_history_and_never_paid(self):
        models={"s/selected:free":{"enabled":True,"free":True,"context_length":800},
                "a/full:free":{"enabled":True,"free":True,"context_length":20000},
                "b/small:free":{"enabled":True,"free":True,"context_length":1100},
                "p/paid":{"enabled":True,"free":False,"context_length":1000000},
                "u/unknown:free":{"enabled":True,"free":True}}
        messages=[{"role":"user","content":"a"*3000},{"role":"assistant","content":"b"*3000},{"role":"user","content":"latest "*100}]
        got=fitting_free_models("Instructions",messages,1000,models,selected="s/selected:free")
        self.assertEqual([x["id"] for x in got],["a/full:free"])
        self.assertEqual(got[0]["estimated_omitted"],0)

    def test_cooldown_shared_per_model_not_bypassed(self):
        from aira_core.model_hub import ModelHub
        from aira_core.contracts import AIError
        hub=ModelHub("fixture-key",get=MagicMock(return_value=test_model_hub.cat_response([test_model_hub.row(test_model_hub.FREE)])))
        log=lambda *a,**k:None
        first=hub.engine(test_model_hub.FREE,log=log)
        first.until=first.clock()+30
        second=hub.engine(test_model_hub.FREE,log=log)
        self.assertIs(first,second)
        self.assertGreater(second.cooldown(),0)
        with self.assertRaises(AIError):hub.engine(test_model_hub.PAID,log=log)

    def test_older_explicit_user_correction_survives_window(self):
        history=[{"role":"user","content":"port 8000 se 8007 karo"}]
        for n in range(15):history += [{"role":"assistant","content":"Noted."},{"role":"user","content":"Follow-up "+str(n)}]
        history.append({"role":"user","content":"Continue"})
        guide=current_correction_guidance(history,"Continue")
        self.assertIn("8007",guide)

class TutorMode(unittest.TestCase):
    setUp=test_brain.Brain.setUp
    ask=test_brain.Brain.ask
    def test_high_study_keeps_explanation_provider(self):
        with patch("app.stream_ai",return_value=["Worked explanation"]) as provider:
            self.assertEqual(self.ask("Calculate 7/8.",thinking="deep",mode="study"),"Worked explanation")
            self.assertIn("0.875",provider.call_args.args[1])
