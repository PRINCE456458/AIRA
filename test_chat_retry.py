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
