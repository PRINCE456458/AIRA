import unittest
from unittest.mock import Mock, patch
import app


class ChatRetry(unittest.TestCase):
    def setUp(self):
        isolated=patch.dict(app._review_after,clear=True)
        isolated.start()
        self.addCleanup(isolated.stop)

    def simulate(self, statuses, delay="3"):
        providers = [dict(name=name, base_url="https://example.org", model="test")
                     for name in ("primary", "gemini")]
        replies = []
        for status in statuses:
            response = Mock(status_code=status, headers={"Retry-After": delay})
            response.iter_lines.return_value = [
                'data: {"choices":[{"delta":{"content":"ok"}}]}', "data: [DONE]"]
            replies.append(response)
        with patch.object(app, "ai_provider_candidates", return_value=providers), \
             patch.object(app.requests, "post", side_effect=replies) as post, \
             patch.object(app.time, "sleep") as sleep:
            try:
                return "".join(app.stream_ai([{"role":"user","content":"hello"}]))
            finally:
                self.assertEqual(post.call_count, len(statuses))
                self.assertEqual(sleep.call_count, int(len(statuses)==3))

    def test_recovery(self):
        self.assertEqual(self.simulate([429,404,200]), "ok")

    def test_working_backup(self):
        self.assertEqual(self.simulate([429,200]), "ok")

    def test_limit(self):
        with self.assertRaisesRegex(app.AIError, "busy"):
            self.simulate([429,404,429])

    def test_respect_long_wait(self):
        with self.assertRaisesRegex(app.AIError, "busy"):
            self.simulate([429,404], "60")

    def test_healthy_backup_first(self):
        app._review_after["primary"]=float("inf")
        self.assertEqual(self.simulate([200]),"ok")

    def test_all_providers_cooling(self):
        app._review_after.update(primary=float("inf"),gemini=float("inf"))
        with self.assertRaisesRegex(app.AIError, "busy"):
            self.simulate([])
