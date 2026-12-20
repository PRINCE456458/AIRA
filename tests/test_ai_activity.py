"""Privacy and account-isolation tests for optional AIRA AI activity traces."""
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira
import features


class AIActivityTraceTests(unittest.TestCase):
    USER = (7, "trace-user@example.test")
    OTHER_USER = (8, "other-user@example.test")

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.row_factory = None
        features.create_tables(self.conn)
        self.conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS chats (
                id TEXT, user_id INTEGER, title TEXT, mode TEXT,
                project_id TEXT, updated REAL, messages TEXT
            );
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT, user_id INTEGER, name TEXT, instructions TEXT
            );
            CREATE TABLE IF NOT EXISTS items (
                id TEXT, user_id INTEGER, kind TEXT, title TEXT, body TEXT, created REAL
            );
            CREATE TABLE IF NOT EXISTS docs (
                id TEXT, user_id INTEGER, name TEXT, text TEXT, pages INTEGER
            );
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT, user_id INTEGER, title TEXT, kind TEXT, due TEXT,
                done INTEGER, priority INTEGER, tag TEXT
            );
            CREATE TABLE IF NOT EXISTS opportunities (
                id TEXT, user_id INTEGER, title TEXT, organization TEXT, kind TEXT,
                stage TEXT, deadline TEXT, applied_on TEXT, follow_up TEXT,
                priority TEXT, url TEXT, notes TEXT
            );
            CREATE TABLE IF NOT EXISTS expenses (
                id TEXT, user_id INTEGER, amount REAL, category TEXT, note TEXT, day TEXT
            );
            """
        )
        self.client = aira.app.test_client()
        aira.app.config.update(TESTING=True)
        self.patches = [
            patch.object(aira, "ensure_db"),
            patch.object(aira, "db", return_value=self.conn),
            patch.object(aira, "login_needed", return_value=(self.USER, None)),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.conn.close)

    def metadata(self, trace_id="a" * 16):
        return {
            "trace_id": trace_id,
            "mode": "aira",
            "task_route": "reasoning",
            "provider": "primary",
            "model": "test-model",
            "outcome": "completed",
            "elapsed_ms": 1450,
            "first_token_ms": 210,
            "output_chars": 320,
            "used_search": True,
            "used_image": False,
            "fallback_used": False,
            "attempts": 1,
            "search_results_count": 3,
            # These must never become trace columns or API response fields.
            "prompt": "PRIVATE PROMPT TEXT",
            "answer": "PRIVATE ANSWER TEXT",
            "image_data": "PRIVATE IMAGE DATA",
        }

    def test_tracking_is_off_by_default_and_does_not_store_traces(self):
        self.assertFalse(features._settings(self.USER[0])["ai_activity_enabled"])
        self.assertFalse(features.record_ai_trace(self.USER[0], self.metadata()))

        response = self.client.get("/api/ai/activity")
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertFalse(payload["enabled"])
        self.assertEqual(payload["traces"], [])
        count = self.conn.execute("SELECT COUNT(*) FROM ai_traces").fetchone()[0]
        self.assertEqual(count, 0)

    def test_opt_in_trace_contains_only_technical_metadata(self):
        saved = self.client.put("/api/settings", json={"ai_activity_enabled": True})
        self.assertEqual(saved.status_code, 200)
        self.assertTrue(saved.get_json()["settings"]["ai_activity_enabled"])
        self.assertTrue(features.record_ai_trace(self.USER[0], self.metadata()))

        response = self.client.get("/api/ai/activity")
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertTrue(payload["enabled"])
        self.assertEqual(payload["summary"]["total_runs"], 1)
        self.assertEqual(payload["summary"]["completed_runs"], 1)
        self.assertEqual(payload["summary"]["completion_rate"], 100)
        self.assertEqual(payload["summary"]["fallback_runs"], 0)
        trace = payload["traces"][0]
        self.assertEqual(trace["provider"], "primary")
        self.assertEqual(trace["model"], "test-model")
        self.assertEqual(trace["first_token_ms"], 210)
        self.assertNotIn("prompt", trace)
        self.assertNotIn("answer", trace)
        self.assertNotIn("image_data", trace)

        columns = {
            row[1] for row in self.conn.execute("PRAGMA table_info(ai_traces)").fetchall()
        }
        self.assertNotIn("prompt", columns)
        self.assertNotIn("answer", columns)
        self.assertNotIn("image_data", columns)

    def test_activity_is_scoped_to_each_account_and_clear_is_scoped(self):
        self.client.put("/api/settings", json={"ai_activity_enabled": True})
        self.assertTrue(features.record_ai_trace(self.USER[0], self.metadata("1" * 16)))

        with patch.object(aira, "login_needed", return_value=(self.OTHER_USER, None)):
            other_client = aira.app.test_client()
            enabled = other_client.put("/api/settings", json={"ai_activity_enabled": True})
            self.assertEqual(enabled.status_code, 200)
            self.assertTrue(features.record_ai_trace(self.OTHER_USER[0], self.metadata("2" * 16)))
            other_payload = other_client.get("/api/ai/activity").get_json()
            self.assertEqual(len(other_payload["traces"]), 1)
            self.assertEqual(other_payload["traces"][0]["id"], "2" * 16)

        own_payload = self.client.get("/api/ai/activity").get_json()
        self.assertEqual(len(own_payload["traces"]), 1)
        self.assertEqual(own_payload["traces"][0]["id"], "1" * 16)

        cleared = self.client.delete("/api/ai/activity")
        self.assertEqual(cleared.status_code, 200)
        remaining = self.conn.execute(
            "SELECT id,user_id FROM ai_traces ORDER BY user_id"
        ).fetchall()
        self.assertEqual(remaining, [("2" * 16, self.OTHER_USER[0])])

    def test_activity_preference_requires_a_boolean(self):
        for invalid in ("true", 1, None, []):
            with self.subTest(value=invalid):
                response = self.client.put(
                    "/api/settings", json={"ai_activity_enabled": invalid}
                )
                self.assertEqual(response.status_code, 400)

    def test_trace_recorder_rejects_invalid_user_and_unknown_outcome_safely(self):
        self.client.put("/api/settings", json={"ai_activity_enabled": True})
        self.assertFalse(features.record_ai_trace(True, self.metadata()))
        metadata = self.metadata("3" * 16)
        metadata["outcome"] = "not-an-outcome"
        self.assertTrue(features.record_ai_trace(self.USER[0], metadata))
        payload = self.client.get("/api/ai/activity").get_json()
        self.assertEqual(payload["traces"][0]["outcome"], "failed")

    def test_trace_storage_is_capped_per_account(self):
        self.client.put("/api/settings", json={"ai_activity_enabled": True})
        for index in range(features.AI_TRACE_LIMIT + 5):
            trace_id = f"{index:016x}"
            self.assertTrue(features.record_ai_trace(self.USER[0], self.metadata(trace_id)))
        count = self.conn.execute(
            "SELECT COUNT(*) FROM ai_traces WHERE user_id=?", (self.USER[0],)
        ).fetchone()[0]
        self.assertEqual(count, features.AI_TRACE_LIMIT)

    def test_chat_records_trace_after_successful_authenticated_opt_in_run(self):
        saved = self.client.put("/api/settings", json={"ai_activity_enabled": True})
        self.assertEqual(saved.status_code, 200)

        def fake_stream(messages, system, model, max_tokens, allow_fallback=True, trace_context=None):
            trace_context.update(
                provider="primary", model="offline-test-model",
                first_token_ms=18, attempts=1, outcome="completed",
            )
            yield "AIRA response for trace test"

        with (
            patch.object(aira, "current_user", return_value=self.USER),
            patch.object(aira, "ai_provider_candidates", return_value=[{
                "name": "primary", "base_url": "https://provider.example/v1",
                "api_key": "not-a-real-key", "model": "offline-test-model",
            }]),
            patch.object(aira, "reserve", return_value=(True, "", 39)),
            patch.object(aira, "search_available", return_value=False),
            patch.object(aira, "stream_ai", side_effect=fake_stream),
        ):
            response = self.client.post(
                "/api/chat",
                json={"messages": [{"role": "user", "content": "Explain a simple test"}]},
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("AIRA response for trace test", response.get_data(as_text=True))
        payload = self.client.get("/api/ai/activity").get_json()
        self.assertEqual(len(payload["traces"]), 1)
        self.assertEqual(payload["traces"][0]["provider"], "primary")
        self.assertEqual(payload["traces"][0]["model"], "offline-test-model")
        self.assertEqual(payload["traces"][0]["first_token_ms"], 18)

    def test_export_includes_technical_ai_activity_without_prompts_or_answers(self):
        self.client.put("/api/settings", json={"ai_activity_enabled": True})
        self.assertTrue(features.record_ai_trace(self.USER[0], self.metadata()))
        exported = self.client.get("/api/export")
        self.assertEqual(exported.status_code, 200)
        payload = exported.get_json()
        self.assertEqual(len(payload["ai_activity"]), 1)
        self.assertNotIn("prompt", payload["ai_activity"][0])
        self.assertNotIn("answer", payload["ai_activity"][0])


if __name__ == "__main__":
    unittest.main()
