"""Route-level regression tests for chat quota refunds on streamed AI failures."""

import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira


class ChatQuotaReliabilityTests(unittest.TestCase):
    def setUp(self):
        aira.app.config.update(TESTING=True)
        self.client = aira.app.test_client()
        self.patches = [
            patch.object(aira, "current_user", return_value=None),
            patch.object(aira, "who_is", return_value="guest-test"),
            patch.object(aira, "ai_provider_candidates", return_value=[{
                "name": "primary",
                "base_url": "https://provider.example/v1",
                "api_key": "test-key",
                "model": "test-model",
            }]),
            patch.object(aira, "reserve", return_value=(True, "", 9)),
            patch.object(aira.diag, "log"),
        ]
        self.mocks = [item.start() for item in self.patches]
        for item in self.patches:
            self.addCleanup(item.stop)
        self.refund = patch.object(aira, "refund")
        self.refund_mock = self.refund.start()
        self.addCleanup(self.refund.stop)

    def send(self):
        return self.client.post("/api/chat", json={
            "messages": [{"role": "user", "content": "Hello AIRA"}],
            "mode": "aira",
        })

    def test_refunds_quota_once_when_provider_fails_before_first_token(self):
        def failed_stream(*args, **kwargs):
            raise aira.AIError("provider unavailable")

        with patch.object(aira, "stream_ai", side_effect=failed_stream):
            response = self.send()
            body = response.get_data(as_text=True)

        self.assertEqual(response.status_code, 200)
        self.assertIn("provider unavailable", body)
        self.refund_mock.assert_called_once_with("guest-test")

    def test_does_not_refund_quota_after_partial_answer_was_streamed(self):
        def interrupted_stream(*args, **kwargs):
            yield "AIRA started answering."
            raise aira.AIError("connection interrupted")

        with patch.object(aira, "stream_ai", side_effect=interrupted_stream):
            response = self.send()
            body = response.get_data(as_text=True)

        self.assertEqual(response.status_code, 200)
        self.assertIn("AIRA started answering.", body)
        self.assertIn("The answer was cut off", body)
        self.refund_mock.assert_not_called()


if __name__ == "__main__":
    unittest.main()
