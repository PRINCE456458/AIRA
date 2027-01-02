"""Offline regression tests for verified arithmetic and context upgrades."""
import json
import unittest
from unittest.mock import patch
from aira_core.verified_math import exact_arithmetic
from aira_core.memory import excerpts
from aira_core.chat_v3_context import resolve_explicit_corrections
import test_brain

class VerifiedMath(unittest.TestCase):
    def test_exact_math(self):
        for prompt,value in [
            ("Calculate 0.1 + 0.2. Only the number.","0.3"),
            ("Calculate 7/8. Return only the number.","0.875"),
            ("Calculate 1/3. Return only the fraction.","1/3"),
            ("Calculate (1.25 + 2.75) * 3. Only the number.","12"),
            ("Calculate -3.5 * 2. Only the number.","-7"),
            ("गणना करें 18÷8. सिर्फ संख्या","2.25"),
            ("17 × 6 = ? Return only the integer.","102"),
        ]:
            with self.subTest(prompt=prompt):
                self.assertEqual(exact_arithmetic(prompt),(value,True))

    def test_ambiguous_and_invalid(self):
        for prompt in ("2/0","2020-12-31","12/04/2023","15-18","2/3","2**999","Calculate 1//2",
                       "Calculate 2**-1","Calculate 3/2. Only the integer.","write 2+3 in Python",
                       "__import__('os')","calculate 1.2.3","9"*160+"*9"):
            with self.subTest(prompt=prompt):self.assertIsNone(exact_arithmetic(prompt))
        self.assertEqual(exact_arithmetic("Calculate 1/3. Only the number."),("1/3",False))

    def test_old_history(self):
        messages=[{"role":"user","content":"Project Atlas deadline is Saturday."}]
        messages.extend({"role":"user","content":f"Unrelated turn {i}"} for i in range(24))
        messages.append({"role":"assistant","content":"Atlas deadline is Monday."})
        self.assertEqual(excerpts([("Atlas",json.dumps(messages))],"Atlas deadline"),
                         [["Atlas","Project Atlas deadline is Saturday."]])

    def test_explicit_hindi_correction(self):
        self.assertEqual(resolve_explicit_corrections([(1,"पोर्ट 8000 नहीं, 8007 रखो"),(2,"port 8007 se 8010 karo")]),
                         [(2,"port","8007","8010")])
        self.assertEqual(resolve_explicit_corrections([(1,"पोर्ट 8000 नहीं, 8007 रखो?"),(2,"port 99999 se 8000 karo")]),[])

# Reuse the real isolated Flask test setup, not its inherited test methods.
class VerifiedChat(unittest.TestCase):
    setUp=test_brain.Brain.setUp
    ask=test_brain.Brain.ask
    def test_direct_decimal_math_no_provider(self):
        with patch("app.stream_ai",return_value=["Wrong"]) as provider:
            self.assertEqual(self.ask("Calculate 0.1+0.2. Return only the number."),"0.3")
            self.assertEqual(self.ask("Calculate 5/3. Return only the fraction."),"5/3")
            provider.assert_not_called()
    def test_explanation_preserves_model(self):
        with patch("app.stream_ai",return_value=["answer"]) as provider:
            self.assertEqual(self.ask("Calculate 7/8."),"answer")
            self.assertIn("0.875",provider.call_args.args[1])

class ObjectiveQuality(unittest.TestCase):
    def test_wrong_math_cannot_pass_on_word_overlap(self):
        from ai_quality_eval import evaluate_answer
        prompt="17 × 6 = ? Return only the integer."
        wrong=evaluate_answer(prompt,"103")
        self.assertFalse(wrong["passed"])
        self.assertEqual(wrong["score"],0.0)
        self.assertFalse(wrong["checks"]["exact_arithmetic"])
        right=evaluate_answer(prompt,"102")
        self.assertTrue(right["passed"])
        self.assertEqual(right["score"],100.0)
        self.assertTrue(right["checks"]["exact_arithmetic"])
        self.assertIsNone(evaluate_answer("Tell me about France","Paris")["checks"]["exact_arithmetic"])

class MultilingualHistory(unittest.TestCase):
    def test_explicit_aliases_and_gujarati_marks(self):
        rows=[("Math",json.dumps([{"role":"user","content":"Mathematics study: practice Taylor series."}])),
              ("Game",json.dumps([{"role":"user","content":"Roblox city game."}]))]
        self.assertEqual(excerpts(rows,"ગણિત"),[["Math","Mathematics study: practice Taylor series."]])
        self.assertEqual(excerpts(rows,"गणित"),[["Math","Mathematics study: practice Taylor series."]])
        self.assertEqual(excerpts(rows,"મને શું અને છે"),[])

class EvidenceQuality(unittest.TestCase):
    def test_explicit_quote_requires_matching_excerpt(self):
        from brain import citation_issue
        sources=[{"title":"Weather","body":"The temperature remained stable throughout the morning.","url":"https://example.org"}]
        self.assertFalse(citation_issue('The report states “The temperature remained stable throughout the morning.” [1]',sources))
        self.assertIn("quotation",citation_issue('The report states “The temperature fell dramatically overnight.” [1]',sources))
        self.assertFalse(citation_issue('The temperature was stable [1].',sources))

class LongConversation(unittest.TestCase):
    setUp=test_brain.Brain.setUp
    def test_deep_multiturn_exact_request_and_stream(self):
        import app
        prompt="  कृपया આ requirements preserve करो.\n"+("Detailed constraint and edge cases; " * 300)+"\nFINAL REQUIREMENT: exact marker.  "
        self.assertLess(len(prompt),app.CFG.max_chars)
        messages=[{"role":"user","content":"Use Python and keep the current architecture."},
                  {"role":"assistant","content":"Understood. Keep the interface unchanged."},
                  {"role":"user","content":"correction: port from 8000 to 8007"},
                  {"role":"assistant","content":"Port updated in the plan."},
                  {"role":"user","content":prompt}]
        parts=["first "*3000,"second "*3000,"final marker"]
        with patch("app.stream_ai",return_value=iter(parts)) as provider:
            response=self.client.post("/api/chat",json={"temporary":True,"search":False,"thinking":"deep","messages":messages})
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.get_data(as_text=True),"".join(parts))
            sent=provider.call_args.args[0]
            self.assertEqual(sent[-1]["content"],prompt)
            self.assertEqual(sent[0]["content"],messages[0]["content"])
            self.assertIn("8007",provider.call_args.args[1])
            self.assertEqual(provider.call_args.kwargs["effort"],"high")
            provider.assert_called_once()
