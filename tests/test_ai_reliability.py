"""Offline regression tests for AIRA's provider resilience.

These tests mock provider HTTP responses; they never contact an AI vendor or require API keys.
"""
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira
import features as aira_features


def provider(name="primary", base_url="https://provider.example/v1", model="test-model"):
    return {
        "name": name,
        "base_url": base_url,
        "api_key": "test-key",
        "model": model,
    }


def response(status=200, events=()):
    item = MagicMock()
    item.status_code = status
    item.iter_lines.return_value = iter(events)
    return item


def event(text):
    import json
    return "data: " + json.dumps({"choices": [{"delta": {"content": text}, "finish_reason": None}]})


class ProviderResilienceTests(unittest.TestCase):
    def setUp(self):
        self.routing = patch.object(aira.CFG, "routing_enabled", False)
        self.routing.start()
        self.addCleanup(self.routing.stop)
        self.log = patch.object(aira.diag, "log")
        self.log_mock = self.log.start()
        self.addCleanup(self.log.stop)

    def run_stream(self, providers, http_side_effect, messages=None):
        provider_patch = patch.object(aira, "ai_provider_candidates", return_value=providers)
        http_patch = patch.object(aira.requests, "post", side_effect=http_side_effect)
        provider_patch.start()
        http_mock = http_patch.start()
        self.addCleanup(provider_patch.stop)
        self.addCleanup(http_patch.stop)
        return http_mock

    def test_falls_back_after_http_error_before_any_text(self):
        first = response(status=503)
        second = response(events=[event("recovered"), "data: [DONE]"])
        http = self.run_stream([provider(), provider("gemini")], [first, second])

        output = "".join(aira.stream_ai([{"role": "user", "content": "hello"}]))

        self.assertEqual(output, "recovered")
        self.assertEqual(http.call_count, 2)
        first.close.assert_called_once()
        second.close.assert_called_once()

    def test_falls_back_after_stream_disconnect_before_any_text(self):
        first = response()
        first.iter_lines.side_effect = aira.requests.exceptions.ChunkedEncodingError("connection ended")
        second = response(events=[event("fallback answer"), "data: [DONE]"])
        http = self.run_stream([provider(), provider("openrouter")], [first, second])

        output = "".join(aira.stream_ai([{"role": "user", "content": "hello"}]))

        self.assertEqual(output, "fallback answer")
        self.assertEqual(http.call_count, 2)

    def test_does_not_restart_on_another_provider_after_partial_output(self):
        first = response()

        def broken_stream():
            yield event("partial answer")
            raise aira.requests.exceptions.ChunkedEncodingError("connection ended")

        first.iter_lines.return_value = broken_stream()
        http = self.run_stream([provider(), provider("gemini")], [first])
        stream = aira.stream_ai([{"role": "user", "content": "hello"}])

        self.assertEqual(next(stream), "partial answer")
        with self.assertRaises(aira.AIError):
            next(stream)
        self.assertEqual(http.call_count, 1)

    def test_rejects_stream_that_ends_without_completion_marker(self):
        first = response(events=[event("partial but unconfirmed")])
        http = self.run_stream([provider()], [first])
        stream = aira.stream_ai([{"role": "user", "content": "hello"}])

        self.assertEqual(next(stream), "partial but unconfirmed")
        with self.assertRaisesRegex(aira.AIError, "before confirming"):
            next(stream)
        self.assertEqual(http.call_count, 1)
        first.close.assert_called_once()

    def test_accepts_finish_reason_as_completion_without_done_sentinel(self):
        import json
        final_event = "data: " + json.dumps({
            "choices": [{
                "delta": {"content": "complete answer"},
                "finish_reason": "stop",
            }]
        })
        first = response(events=[final_event])
        self.run_stream([provider()], [first])

        self.assertEqual(
            "".join(aira.stream_ai([{"role": "user", "content": "hello"}])),
            "complete answer",
        )

    def test_provider_request_uses_task_specific_temperature(self):
        cases = (
            ("Debug this Python function", 0.2),
            ("Compare these strategies and trade-offs", 0.25),
            ("Write a short story", 0.8),
            ("Hello there", 0.6),
        )
        for prompt, expected_temperature in cases:
            with self.subTest(prompt=prompt):
                fake_response = response(events=[event("answer"), "data: [DONE]"])
                with patch.object(aira, "ai_provider_candidates", return_value=[provider()]):
                    with patch.object(aira.requests, "post", return_value=fake_response) as http:
                        output = "".join(aira.stream_ai([{"role": "user", "content": prompt}]))
                self.assertEqual(output, "answer")
                self.assertEqual(
                    http.call_args.kwargs["json"]["temperature"],
                    expected_temperature,
                )
                fake_response.close.assert_called_once()

    def test_adaptive_reasoning_recognizes_hinglish_requests_for_careful_thinking(self):
        cases = (
            ("Is problem ko detail mein soch ke step by step solve karo", "high"),
            ("Aira, soch samajh ke jawab dena aur logic bhi samjhana", "high"),
            ("Compare the options carefully and explain the trade-offs", "high"),
            ("Hi Aira", "low"),
        )
        for prompt, expected in cases:
            with self.subTest(prompt=prompt):
                messages = [{"role": "user", "content": prompt}]
                self.assertEqual(aira.adaptive_reasoning_effort(messages), expected)

    def test_high_reasoning_profile_asks_for_explanation_and_verification_not_private_thought(self):
        messages = [{"role": "user", "content": "Think carefully and solve this step by step"}]
        guidance = aira.adaptive_reasoning_guidance(messages, messages[-1]["content"])
        self.assertIn("quick verification", guidance)
        self.assertIn("never private chain-of-thought", guidance)
        self.assertGreater(
            aira.adaptive_response_token_budget(messages, 1000, 3500),
            1000,
        )

    def test_provider_success_logs_latency_without_prompt_or_output_text(self):
        prompt = "private prompt phrase that must not enter diagnostics"
        generated = "private generated answer text"
        first = response(events=[event(generated), "data: [DONE]"])
        self.run_stream([provider()], [first])

        self.assertEqual(
            "".join(aira.stream_ai([{"role": "user", "content": prompt}])),
            generated,
        )
        records = [
            call for call in self.log_mock.call_args_list
            if len(call.args) > 1 and call.args[1] == "ai_provider_stream_complete"
        ]
        self.assertEqual(len(records), 1)
        fields = records[0].kwargs
        self.assertEqual(fields["outcome"], "complete")
        self.assertEqual(fields["provider"], "primary")
        self.assertEqual(fields["output_chars"], len(generated))
        self.assertIsInstance(fields["elapsed_ms"], int)
        self.assertIsInstance(fields["first_token_ms"], int)
        self.assertLessEqual(fields["first_token_ms"], fields["elapsed_ms"])
        logged = repr(records[0])
        self.assertNotIn(prompt, logged)
        self.assertNotIn(generated, logged)
        self.assertNotIn("test-key", logged)

    def test_incomplete_stream_logs_outcome_without_content(self):
        generated = "partial secret-free text"
        first = response(events=[event(generated)])
        self.run_stream([provider()], [first])
        with self.assertRaises(aira.AIError):
            "".join(aira.stream_ai([{"role": "user", "content": "hello"}]))
        records = [
            call for call in self.log_mock.call_args_list
            if len(call.args) > 1 and call.args[1] == "ai_provider_stream_complete"
        ]
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0].kwargs["outcome"], "incomplete")
        self.assertEqual(records[0].kwargs["output_chars"], len(generated))
        self.assertNotIn(generated, repr(records[0]))

    def test_accepts_typed_text_content_parts(self):
        import json
        typed = "data: " + json.dumps({
            "choices": [{
                "delta": {"content": [{"type": "text", "text": "typed "}, {"type": "text", "text": "answer"}]},
                "finish_reason": None,
            }]
        })
        first = response(events=[typed, "data: [DONE]"])
        self.run_stream([provider()], [first])

        self.assertEqual(
            "".join(aira.stream_ai([{"role": "user", "content": "hello"}])),
            "typed answer",
        )

    def test_skips_invalid_provider_url_and_uses_next_provider(self):
        second = response(events=[event("valid provider"), "data: [DONE]"])
        http = self.run_stream(
            [provider(base_url="javascript:alert(1)"), provider("gemini")],
            [second],
        )

        output = "".join(aira.stream_ai([{"role": "user", "content": "hello"}]))

        self.assertEqual(output, "valid provider")
        self.assertEqual(http.call_count, 1)

    def test_falls_back_after_unexpected_stream_error_before_any_text(self):
        first = response()
        first.iter_lines.side_effect = RuntimeError("provider parser failed")
        second = response(events=[event("recovered after parser error"), "data: [DONE]"])
        http = self.run_stream([provider(), provider("gemini")], [first, second])

        output = "".join(aira.stream_ai([{"role": "user", "content": "hello"}]))

        self.assertEqual(output, "recovered after parser error")
        self.assertEqual(http.call_count, 2)

    def test_fallback_timeout_budget_scales_with_provider_count(self):
        first = response(status=503)
        second = response(events=[event("answer"), "data: [DONE]"])
        http = self.run_stream([provider(), provider("gemini")], [first, second])

        "".join(aira.stream_ai([{"role": "user", "content": "hello"}]))

        self.assertEqual(http.call_args_list[0].kwargs["timeout"], (5, 40))
        self.assertEqual(http.call_args_list[1].kwargs["timeout"], (5, 40))

    def test_feature_ai_helper_uses_any_configured_provider(self):
        from types import SimpleNamespace

        fake_app = SimpleNamespace(
            CFG=SimpleNamespace(user_per_day=80),
            ai_provider_candidates=lambda allow_fallback=True: [{"name": "gemini"}],
            reserve=lambda who, limit: (True, "", 10),
            stream_ai=lambda *args: iter(["feature answer"]),
            AIError=aira.AIError,
            refund=MagicMock(),
            diag=SimpleNamespace(log=MagicMock()),
        )
        with patch.object(aira_features, "_A", fake_app):
            result, error = aira_features.ai_text(1, "system", "write a note", 256)

        self.assertEqual(result, "feature answer")
        self.assertIsNone(error)

    def test_feature_ai_helper_refunds_quota_after_ai_error(self):
        from types import SimpleNamespace

        def fail_stream(*args):
            raise aira.AIError("provider unavailable")

        refund_mock = MagicMock()
        fake_app = SimpleNamespace(
            CFG=SimpleNamespace(user_per_day=80),
            ai_provider_candidates=lambda allow_fallback=True: [{"name": "gemini"}],
            reserve=lambda who, limit: (True, "", 10),
            stream_ai=fail_stream,
            AIError=aira.AIError,
            refund=refund_mock,
            diag=SimpleNamespace(log=MagicMock()),
        )
        with patch.object(aira_features, "_A", fake_app):
            with aira.app.app_context():
                result, error = aira_features.ai_text(1, "system", "write a note", 256)

        self.assertIsNone(result)
        self.assertEqual(error[1], 502)
        refund_mock.assert_called_once_with("u1")

    def test_redacts_optional_provider_keys_from_diagnostic_text(self):
        secrets = {
            "AI_GEMINI_API_KEY": "gemini-secret-test-123",
            "AI_OPENROUTER_API_KEY": "openrouter-secret-test-456",
            "AI_CEREBRAS_API_KEY": "cerebras-secret-test-789",
        }
        raw = " ".join(secrets.values())
        with patch.dict(os.environ, secrets, clear=False):
            cleaned = aira.diag.redact(raw)

        for secret in secrets.values():
            self.assertNotIn(secret, cleaned)
        self.assertEqual(cleaned.count("***"), len(secrets))

    def test_optional_provider_can_be_the_only_configured_provider(self):
        with patch.object(aira.CFG, "base_url", ""), patch.object(aira.CFG, "model", ""):
            with patch.dict(os.environ, {
                "AI_GEMINI_API_KEY": "offline-test-key",
                "AI_GEMINI_MODEL": "gemini-test-model",
            }, clear=False):
                providers = aira.ai_provider_candidates(model=None, allow_fallback=True)

        self.assertTrue(any(item["name"] == "gemini" for item in providers))
        self.assertFalse(any(item["name"] == "primary" for item in providers))


if __name__ == "__main__":
    unittest.main()
