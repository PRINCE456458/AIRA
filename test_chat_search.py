import unittest
from unittest.mock import patch, Mock
import app as A

BODY = "The city library now opens at nine every morning except Sunday and closes at five."
SOURCES = [{"title":"Library","body":BODY,"url":"https://example.org/library"},
           {"title":"Other","body":"unrelated","url":"https://example.org/other"}]


class SearchQuality(unittest.TestCase):
    def test_routing(self):
        for question in ["Electric current kya hai?", "How to add numbers?", "Make a study schedule",
                         "Price elasticity kya hai?", "Search mat karo latest news",
                         "Translate today's news into Hindi", "Research methodology kya hai?"]:
            self.assertFalse(A.should_auto_search(question), question)
        for question in ["USD to INR", "Aaj ka mausam kaisa hai?", "Latest news",
                         "Search karo laptop prices", "Research solar panels", "Who won yesterday?"]:
            self.assertTrue(A.should_auto_search(question), question)

    def test_rewrite(self):
        generate = Mock(side_effect=[BODY.lower(), "Visit after 9 on Monday. [1]"])
        self.assertEqual(A.reviewed_search_answer(generate, SOURCES, "hours"), "Visit after 9 on Monday. [1]")
        self.assertEqual(generate.call_count, 2)

    def test_reject_repeated_copy_or_invalid_id(self):
        for draft in [BODY, "Monday [3]"]:
            with self.assertRaises(A.AIError):
                A.reviewed_search_answer(lambda _:draft, SOURCES, "hours")

    def test_chat_response(self):
        with patch.object(A, "ai_provider_candidates", return_value=[{}]), patch.object(A,"current_user",return_value=None), \
             patch.object(A,"reserve",return_value=(True,"",10)), patch.object(A,"search_available",return_value=True), \
             patch.object(A,"web_search",return_value=SOURCES) as search, \
             patch.object(A,"stream_ai",side_effect=[[BODY],["Go after 9. [1]"],["Offline"]]) as model:
            def ask(q):
                return A.app.test_client().post("/api/chat",json={"messages":[{"role":"user","content":q}],
                    "search":True, "temporary":True}).get_data(as_text=True)
            self.assertEqual(ask("What are the hours?"), "Go after 9. [1]\n\nSources:\n[1] Library - https://example.org/library")
            self.assertEqual(ask("Don't search. Compare options."), "Offline")
            self.assertEqual(model.call_args.kwargs["effort"], "high")
            self.assertEqual(search.call_count,1)
