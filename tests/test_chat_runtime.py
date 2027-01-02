"""Flask request/response smoke tests for AIRA's chat runtime.

All provider, quota, identity and database-boundary calls are mocked. No live services or secrets are used.
"""
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira


class ChatRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.client = aira.app.test_client()
        aira.app.config.update(TESTING=True)

        self.patches = [
            patch.object(aira, "ensure_db"),
            patch.object(aira, "ai_provider_candidates", return_value=[
                {"name": "primary", "base_url": "https://provider.example/v1",
                 "api_key": "offline-test-key", "model": "offline-test-model"}
            ]),
            patch.object(aira, "current_user", return_value=None),
            patch.object(aira, "who_is", return_value="visitor-test"),
            patch.object(aira, "reserve", return_value=(True, "", 39)),
            patch.object(aira, "refund"),
            patch.object(aira, "search_available", return_value=False),
            patch.object(aira, "stream_ai", side_effect=lambda *args, **kwargs: iter(["AIRA test response"])),
        ]
        self.mocks = [item.start() for item in self.patches]
        for item in self.patches:
            self.addCleanup(item.stop)

        (self.ensure_db, self.providers, self.current_user, self.who_is,
         self.reserve, self.refund, self.search_available, self.stream_ai) = self.mocks

    def payload(self, text="Hello AIRA", **extra):
        result = {"messages": [{"role": "user", "content": text}]}
        result.update(extra)
        return result

    def test_chat_returns_streamed_answer_and_usage_header(self):
        response = self.client.post("/api/chat", json=self.payload())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/plain")
        self.assertIn("AIRA test response", response.get_data(as_text=True))
        self.assertEqual(response.headers.get("X-Messages-Left"), "39")
        self.reserve.assert_called_once()
        self.stream_ai.assert_called_once()

    def test_text_stream_has_explicit_completion_and_preserves_literal_warning(self):
        self.stream_ai.side_effect=lambda *a,**kw:iter(["⚠ literal user-visible text","\nsecond line"])
        response=self.client.post("/api/chat",json=self.payload("Hello"),headers={"Accept":"text/event-stream"})
        self.assertEqual(response.mimetype,"text/event-stream")
        frames=response.get_data(as_text=True).strip().split("\n\n")
        self.assertEqual([f.splitlines()[0] for f in frames],["event: delta","event: delta","event: done"])
        self.assertEqual(json.loads(frames[0].splitlines()[1][6:])["text"],"⚠ literal user-visible text")
        self.assertEqual(json.loads(frames[-1].splitlines()[1][6:])["status"],"completed")

    def test_text_stream_reports_length_limit_without_polluting_partial_answer(self):
        from aira_core.contracts import CompletionLimited
        def limited(*a,**kw):
            yield "partial code"
            kw["trace_context"]["outcome"]="length_limited"
            raise CompletionLimited("Output limit reached")
        self.stream_ai.side_effect=limited
        res=self.client.post("/api/chat",json=self.payload(),headers={"Accept":"text/event-stream"})
        frames=res.get_data(as_text=True).strip().split("\n\n")
        self.assertEqual(json.loads(frames[0].splitlines()[1][6:])["text"],"partial code")
        self.assertEqual(json.loads(frames[-1].splitlines()[1][6:])["status"],"length_limited")
        self.assertNotIn("The answer was cut off",res.get_data(as_text=True))

    def test_continuation_never_omits_required_partial(self):
        history=[{"role":"user","content":"a"*50000},{"role":"assistant","content":"b"*30000},{"role":"user","content":"Continue"}]
        with patch.object(aira.CFG,"max_chars",50000):
            response=self.client.post("/api/chat",json={"messages":history,"continuation":True},headers={"Accept":"text/event-stream"})
        self.assertEqual(response.status_code,400)
        self.assertIn("partial answer",response.json["error"])
        self.stream_ai.assert_not_called()

    def test_chat_falls_back_to_default_mode_for_non_string_mode(self):
        for invalid_mode in ([], {}, 42):
            with self.subTest(mode=invalid_mode):
                response = self.client.post(
                    "/api/chat",
                    json=self.payload("Hello", mode=invalid_mode),
                )

                self.assertEqual(response.status_code, 200)
                self.assertIn("AIRA test response", response.get_data(as_text=True))

        self.assertEqual(self.stream_ai.call_count, 3)

    def test_live_chat_keeps_base_budget_for_simple_request(self):
        with patch.object(aira.CFG, "max_tokens", 2048), patch.object(aira.CFG, "builder_tokens", 3500):
            response = self.client.post("/api/chat", json=self.payload("hi"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.stream_ai.call_args.args[3], 2048)

    def test_live_chat_expands_budget_for_complex_request(self):
        question = "Deeply audit this architecture, compare trade-offs and edge cases"
        with patch.object(aira.CFG, "max_tokens", 2048), patch.object(aira.CFG, "builder_tokens", 3500):
            response = self.client.post("/api/chat", json=self.payload(question))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.stream_ai.call_args.args[3], 3072)

    def test_live_chat_never_exceeds_configured_builder_ceiling(self):
        question = "Deeply audit this architecture, compare trade-offs and edge cases"
        with patch.object(aira.CFG, "max_tokens", 2048), patch.object(aira.CFG, "builder_tokens", 2500):
            response = self.client.post("/api/chat", json=self.payload(question))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.stream_ai.call_args.args[3], 2500)

    def test_chat_composes_quality_and_untrusted_content_guidance_into_live_prompt(self):
        response = self.client.post("/api/chat", json=self.payload("Explain this clearly",thinking="deep"))

        self.assertEqual(response.status_code, 200)
        system = self.stream_ai.call_args.args[1]
        self.assertIn("Untrusted content boundary:", system)
        self.assertIn("AIRA task execution contract:", system)
        self.assertIn("AIRA silent answer-quality review", system)
        self.assertIn("AIRA self-correction pass", system)

    def test_coder_mode_adds_code_specific_checks_to_live_prompt(self):
        response = self.client.post(
            "/api/chat",
            json=self.payload("Debug this Python function", mode="coder"),
        )

        self.assertEqual(response.status_code, 200)
        system = self.stream_ai.call_args.args[1]
        self.assertIn("Coding: respect the existing stack", system)
        self.assertIn("Code correctness:", system)

    def test_time_sensitive_question_needs_search_permission(self):
        self.search_available.return_value = True
        with patch.object(aira, "web_search", return_value=[]) as search:
            response = self.client.post(
                "/api/chat",
                json=self.payload("What are the latest AI news today?"),
            )

        self.assertEqual(response.status_code, 200)
        search.assert_not_called()
        self.assertFalse(self.stream_ai.call_args.kwargs["trace_context"]["used_search"])
        self.assertIn("No web search was authorized.",self.stream_ai.call_args.args[1])

    def test_general_evergreen_question_does_not_trigger_search_automatically(self):
        self.search_available.return_value = True
        response = self.client.post(
            "/api/chat",
            json=self.payload("Explain what a variable is in C."),
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(self.stream_ai.call_args.kwargs["trace_context"]["used_search"])

    def test_search_mode_adds_evidence_checks_when_search_is_available(self):
        self.search_available.return_value = True
        with patch.object(aira, "web_search", return_value=[]):
            response = self.client.post(
                "/api/chat",
                json=self.payload("Research current facts", search=True),
            )

        self.assertEqual(response.status_code, 200)
        system = self.stream_ai.call_args.args[1]
        self.assertIn("Research with search enabled:", system)
        self.assertIn("Evidence quality:", system)

    def test_chat_rejects_empty_or_malformed_message_list(self):
        response = self.client.post("/api/chat", json={"messages": []})

        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.get_json())
        self.reserve.assert_not_called()
        self.stream_ai.assert_not_called()

    def test_chat_fails_closed_when_no_provider_is_configured(self):
        self.providers.return_value = []
        response = self.client.post("/api/chat", json=self.payload())

        self.assertEqual(response.status_code, 503)
        self.assertIn("custom API is not connected", response.get_json()["error"])
        self.reserve.assert_not_called()
        self.stream_ai.assert_not_called()

    def test_chat_refunds_quota_once_when_provider_fails_before_output(self):
        def fail_before_output(*args, **kwargs):
            if False:
                yield ""
            raise aira.AIError("simulated provider outage")

        self.stream_ai.side_effect = fail_before_output
        response = self.client.post("/api/chat", json=self.payload())

        self.assertEqual(response.status_code, 200)
        self.assertIn("simulated provider outage", response.get_data(as_text=True))
        self.refund.assert_called_once_with("visitor-test")

    def test_partial_stream_is_marked_incomplete_and_not_refunded(self):
        def fail_after_partial_output(*args, **kwargs):
            yield "Partial response"
            raise aira.AIError("simulated connection interruption")

        self.stream_ai.side_effect = fail_after_partial_output
        response = self.client.post("/api/chat", json=self.payload())

        body = response.get_data(as_text=True)
        self.assertEqual(response.status_code, 200)
        self.assertIn("Partial response", body)
        self.assertIn("The answer was cut off:", body)
        self.refund.assert_not_called()

    def test_cross_site_chat_write_is_rejected_before_ai_call(self):
        response = self.client.post(
            "/api/chat",
            json=self.payload(),
            headers={"Sec-Fetch-Site": "cross-site"},
        )

        self.assertEqual(response.status_code, 403)
        self.assertIn("Cross-site requests", response.get_json()["error"])
        self.reserve.assert_not_called()
        self.stream_ai.assert_not_called()

    def test_search_outage_degrades_to_normal_answer(self):
        self.search_available.return_value = True
        with patch.object(aira, "web_search", return_value=[]):
            response = self.client.post("/api/chat", json=self.payload(search=True))

        self.assertEqual(response.status_code, 200)
        self.assertIn("AIRA test response", response.get_data(as_text=True))
        self.assertNotIn("\nSources:", response.get_data(as_text=True))


if __name__ == "__main__":
    unittest.main()
