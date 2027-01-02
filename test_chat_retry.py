"""Offline transport and configuration tests. All replies here are test fixtures."""

import threading
import unittest
from dataclasses import replace
from unittest.mock import Mock
import requests
from aira_core.contracts import AIError, Settings, TurnRequest
from aira_core.engine import Engine, MOCK

TURN = TurnRequest("system", [{"role": "user", "content": "hi"}], 128, 0.3)
CFG = Settings(
    "https://example.invalid/chat",
    "test-only",
    "fixture",
    "example-v1",
    "bearer",
    retry_safe=True,
)


def response(status=200, body=b'{"reply":"ok"}', mime="application/json", delay="1"):
    r = Mock(status_code=status, headers={"Content-Type": mime, "Retry-After": delay})
    r.iter_content.return_value = [body]
    return r


class ChatRetry(unittest.TestCase):
    def setUp(self):
        self.now = 0
        self.post = Mock()
        self.cancel = threading.Event()
        self.cancel.wait = lambda delay: setattr(self, "now", self.now + delay)
        self.engine = Engine(CFG, post=self.post, log=Mock(), clock=lambda: self.now)

    def run_stream(self, *items):
        self.post.side_effect = items
        return self.engine.stream(TURN, cancel=self.cancel)

    def test_recovery(self):
        self.assertEqual(list(self.run_stream(response(429), response())), ["ok"])
        self.assertEqual(self.now, 1)
        first, last = self.post.call_args_list
        self.assertEqual(first, last)
        self.assertFalse(first.kwargs["allow_redirects"])
        self.assertEqual(first.kwargs["headers"]["Authorization"], "Bearer test-only")
        self.assertTrue(first.kwargs["headers"]["Idempotency-Key"])
        self.assertEqual(first.kwargs["json"]["model"], "fixture")

    def test_transient(self):
        self.assertEqual(
            list(self.run_stream(requests.ConnectTimeout(), response())), ["ok"]
        )
        self.assertEqual(list(self.run_stream(response(503), response())), ["ok"])

    def test_limit(self):
        with self.assertRaisesRegex(AIError, "busy"):
            list(self.run_stream(response(429), response(429)))
        self.assertEqual(self.post.call_count, 2)

    def test_respect_long_wait(self):
        with self.assertRaisesRegex(AIError, "171 seconds"):
            list(self.run_stream(response(429, delay="171")))
        with self.assertRaises(AIError):
            list(self.run_stream(response()))
        self.assertEqual(self.post.call_count, 1)
        self.assertEqual(self.now, 0)

    def test_no_replay_by_default(self):
        self.engine.settings = replace(CFG, retry_safe=False)
        with self.assertRaises(AIError):
            list(self.run_stream(response(503), response()))
        self.post.assert_called_once()

    def test_provider_rejection_safe_status(self):
        for status, message, category in ((400,"format or size","provider_error"),(401,"authentication","provider_auth"),(402,"credits","provider_error"),(404,"endpoint","provider_error"),(413,"format or size","provider_error"),(422,"format or size","provider_error"),(500,"temporarily unavailable","provider_unavailable")):
            with self.subTest(status=status):
                trace={}
                self.post.reset_mock(side_effect=True)
                self.post.return_value=response(status,body=b'{"error":"PRIVATE RESPONSE BODY"}')
                with self.assertRaisesRegex(AIError, message) as exc:
                    list(self.engine.stream(TURN,trace,cancel=self.cancel))
                self.assertIn(f"HTTP {status}",str(exc.exception))
                self.assertNotIn("PRIVATE RESPONSE BODY",str(exc.exception))
                self.assertEqual(trace["provider_http_status"],status)
                self.assertEqual(trace["transport_status"],category)
                self.post.assert_called_once()

    def test_cancel(self):
        r = response(
            body=b'data: {"choices":[{"delta":{"content":"one"}}]}\ndata: [DONE]\n',
            mime="text/event-stream",
        )
        it = self.run_stream(r)
        self.assertEqual(next(it), "one")
        self.cancel.set()
        with self.assertRaisesRegex(AIError, "cancelled"):
            next(it)
        r.close.assert_called_once()

    def test_disconnect(self):
        r = response(
            body=b'data: {"choices":[{"delta":{"content":"one"}}]}\n',
            mime="text/event-stream",
        )
        it = self.run_stream(r)
        next(it)
        it.close()
        r.close.assert_called_once()
        self.post.assert_called_once()

    def test_timeout(self):
        def slow(**kw):
            self.now += 51
            yield b'{"reply":"late"}'

        r = response()
        r.iter_content.side_effect = slow
        with self.assertRaisesRegex(AIError, "timed out"):
            list(self.run_stream(r))
        r.close.assert_called_once()

    def test_sse_heartbeat_and_partial_frame_obey_deadline(self):
        for heartbeat in (b":keepalive\n\n", b'data: {"choices":['):
            with self.subTest(heartbeat=heartbeat):
                self.now = 0
                r = response(mime="text/event-stream")
                def slow(**kw):
                    self.now += 51
                    yield heartbeat
                r.iter_content.side_effect = slow
                trace = {}
                self.post.side_effect = [r]
                with self.assertRaisesRegex(AIError, "timed out"):
                    list(self.engine.stream(TURN, trace, self.cancel))
                self.assertEqual(trace["transport_status"], "timeout")
                r.close.assert_called_once()

    def test_cancel_between_raw_stream_frames(self):
        r = response(mime="text/event-stream")
        def frames(**kw):
            yield b":heartbeat\n"
            self.cancel.set()
            yield b":heartbeat\n"
        r.iter_content.side_effect = frames
        with self.assertRaisesRegex(AIError, "cancelled"):
            list(self.run_stream(r))
        r.close.assert_called_once()

    def test_oversize_frame_terminated_in_same_chunk_is_rejected(self):
        r = response(mime="text/event-stream", body=b": "+b"a"*262144+b"\n"+b"data: [DONE]\n")
        with self.assertRaisesRegex(AIError, "frame too large"):
            list(self.run_stream(r))
        r.close.assert_called_once()

    def test_malformed_answer_does_not_leak_provider_payload(self):
        for body in (b'{"choices": {"private":"upstream"}}',
                     b'{"choices":[{"message":"private"}]}',
                     b'{"choices":[{"message":{"content":[{"text":1234}]}}]}'):
            with self.subTest(body=body):
                r = response(body=body)
                with self.assertRaisesRegex(AIError, "invalid answer frame|Invalid API content") as error:
                    list(self.run_stream(r))
                self.assertNotIn("private", str(error.exception))
                r.close.assert_called_once()

    def test_disconnect_after_text_does_not_replay(self):
        r = response(mime="text/event-stream")
        def frames(**kw):
            yield b'data: {"choices":[{"delta":{"content":"one"}}]}\n'
            raise requests.ConnectionError("raw private upstream payload")
        r.iter_content.side_effect = frames
        trace = {}
        self.post.side_effect = [r]
        it = self.engine.stream(TURN, trace, self.cancel)
        self.assertEqual(next(it), "one")
        with self.assertRaisesRegex(AIError, "connection was interrupted") as error:
            next(it)
        self.assertNotIn("private", str(error.exception))
        self.assertEqual(trace["transport_status"], "connection_lost")
        self.post.assert_called_once()
        r.close.assert_called_once()

    def test_cleanup_failure_does_not_discard_completed_answer(self):
        r = response()
        r.close.side_effect = RuntimeError("private cleanup error")
        self.assertEqual(list(self.run_stream(r)), ["ok"])
        self.engine.log.assert_any_call("warning", "ai_provider_response_close_failed", provider="custom")

    def test_dev_only(self):
        env = {"AIRA_API_CONTRACT": "mock", "AIRA_ENV": "development"}
        self.assertFalse(Settings.load(dict(env, VERCEL="1")).ready())
        self.assertFalse(Settings.load({"AIRA_API_CONTRACT": "mock"}).ready())
        self.engine.settings = Settings.load(env)
        self.assertTrue("".join(self.run_stream()).startswith(MOCK))
        self.post.assert_not_called()

    def test_configuration(self):
        for url in [
            "http://example.invalid",
            "https://x@host",
            "https://host/?secret=1",
            "file:///etc/passwd",
            "https://host:99999",
        ]:
            self.assertFalse(replace(CFG, endpoint=url).ready())
        for contract in ["", "future", "mock"]:
            self.assertFalse(replace(CFG, contract=contract).ready())
        self.assertNotIn("test-only", repr(CFG))
        self.assertFalse(replace(CFG, key="").ready())

    def test_fail_closed(self):
        for r in (
            response(302),
            response(403),
            response(body=b"{}"),
            response(body=b'{"error":"secret"}'),
        ):
            with self.assertRaises(AIError) as e:
                list(self.run_stream(r))
            self.assertNotIn("secret", str(e.exception))
            r.close.assert_called_once()
