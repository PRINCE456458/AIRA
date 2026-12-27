"""Regression tests for AIRA's multilingual intent routing and memory retrieval."""
from pathlib import Path
import unittest

import app as aira
import features


def user_message(text):
    return [{"role": "user", "content": text}]


class IntelligenceRoutingTests(unittest.TestCase):
    def test_routes_specialist_tasks_to_distinct_profiles(self):
        cases = {
            "Debug this Python function and fix the syntax error": "coding",
            "Create an autonomous AI agent to organize my files": "agent",
            "Find the latest AI research papers and cite sources": "research",
            "Please explain this photo": "multimodal",
            "Make a study timetable for my exam": "planning",
            "Write a short email to my professor": "writing",
            "Compare these two approaches and explain why": "reasoning",
        }
        for prompt, expected in cases.items():
            with self.subTest(prompt=prompt):
                self.assertEqual(aira.ai_task_route(user_message(prompt)), expected)

    def test_old_topic_does_not_override_latest_turn(self):
        messages = [
            {"role": "user", "content": "Help me debug this Python code"},
            {"role": "assistant", "content": "Sure, share the error."},
            {"role": "user", "content": "Aaj ke AI latest news batao"},
        ]
        self.assertEqual(aira.ai_task_route(messages), "research")

    def test_hinglish_requests_are_classified(self):
        cases = {
            "Python code ka error fix karo": "coding",
            "Mere liye ek AI agent banao": "agent",
            "Aaj ke AI latest news batao": "research",
            "Ye photo samjhao": "multimodal",
            "Mera study timetable banao": "planning",
            "Ek email likho": "writing",
        }
        for prompt, expected in cases.items():
            with self.subTest(prompt=prompt):
                self.assertEqual(aira.ai_task_route(user_message(prompt)), expected)

    def test_route_temperature_and_execution_contract_are_specific(self):
        messages = user_message("Research the latest battery recycling methods with sources")
        self.assertEqual(aira.ai_task_temperature(messages), 0.25)
        guidance = aira.aira_intelligence_guidance(messages, messages[-1]["content"], "aira")
        self.assertIn("prioritize primary and recent sources", guidance)
        agent_messages = user_message("Create an AI agent that delegates research tasks")
        self.assertEqual(aira.ai_task_temperature(agent_messages), 0.2)
        agent_guidance = aira.aira_intelligence_guidance(agent_messages, agent_messages[-1]["content"], "aira")
        self.assertIn("request approval", agent_guidance)


class MultilingualMemoryTests(unittest.TestCase):
    def test_research_sources_deduplicate_tracking_urls_and_keep_dates(self):
        sources = features._research_sources([
            {"title": "Primary source", "url": "https://example.com/report?utm_source=mail", "body": "Evidence", "date": "2026-12-20"},
            {"title": "Duplicate", "url": "https://example.com/report", "body": "Duplicate body"},
            {"title": "Second source", "url": "https://research.example/paper", "body": "More evidence"},
            {"title": "Unsafe", "url": "javascript:alert(1)", "body": "Ignore"},
        ])
        self.assertEqual(len(sources), 2)
        self.assertEqual(sources[0]["date"], "2026-12-20")
        self.assertEqual(sources[0]["domain"], "example.com")

    def test_hinglish_and_devanagari_terms_are_retrievable(self):
        self.assertEqual(features._memory_terms("Mujhe maths ke notes batao"), {"maths", "notes"})
        terms = features._memory_terms("मेरी पढ़ाई का समय सुबह है")
        self.assertTrue({"पढ़ाई", "समय", "सुबह"}.issubset(terms))

    def test_tool_router_supports_agent_code_and_hinglish_routes(self):
        root = Path(__file__).resolve().parents[1]
        source = (root / "public/static/tool-intelligence.js").read_text(encoding="utf-8")
        for expected in ('id:"agent"', 'route:"#/agents"', 'route:"#/code-lab"', "aaj ke", "padhai ka plan", 'aria-live="polite"'):
            with self.subTest(expected=expected):
                self.assertIn(expected, source)

    def test_chat_workspace_loads_intelligence_after_chat_core_and_precaches_it(self):
        root = Path(__file__).resolve().parents[1]
        html = (root / "pages/index.html").read_text(encoding="utf-8")
        worker = (root / "public/service-worker.js").read_text(encoding="utf-8")
        # Test the current URLs rather than locking the application to an old
        # asset version. Exact query versions matter to the cache.
        import re
        chat_core = re.search(r'/static/app\.js(?:\?[^"]*)?', html).group(0)
        intelligence = re.search(r'/static/tool-intelligence\.js(?:\?[^"]*)?', html).group(0)
        css = re.search(r'/static/tool-intelligence\.css(?:\?[^"]*)?', html).group(0)
        self.assertLess(html.index(chat_core), html.index(intelligence))
        for url in (chat_core, intelligence, css):
            self.assertIn('"' + url + '"', worker)

    def test_voice_replies_select_a_local_voice_and_sync_avatar_speech(self):
        root = Path(__file__).resolve().parents[1]
        source = (root / "public/static/app.js").read_text(encoding="utf-8")
        self.assertIn("speechSynthesis.getVoices()", source)
        self.assertIn('new CustomEvent("aira:avatar-speech"', source)
        self.assertIn("utterance.onstart", source)
        self.assertIn("utterance.onend", source)
        avatar = (root / "public/static/aira-avatar-3d.js").read_text(encoding="utf-8")
        self.assertIn('document.addEventListener("aira:avatar-speech"', avatar)
        self.assertIn("mode === 3 || speechActive", avatar)


if __name__ == "__main__":
    unittest.main()
