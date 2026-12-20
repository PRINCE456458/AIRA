"""Security regression tests for public diagnostics, CSRF checks, and production DB setup."""
import os
from unittest.mock import patch

import app
import dbx
from tests.test_base import AIraTestCase


class TestSecurity(AIraTestCase):
    def test_public_status_hides_operational_configuration(self):
        response = self.client.get("/status")
        self.assertEqual(response.status_code, 200)
        body = response.get_data(as_text=True)
        self.assertIn("Detailed diagnostics are restricted", body)
        self.assertNotIn(app.CFG.base_url, body)
        self.assertNotIn(app.CFG.model, body)
        self.assertNotIn("AI_API_KEY", body)
        self.assertNotIn("TURSO_DATABASE_URL", body)

    def test_public_user_cannot_trigger_live_ai_status_test(self):
        with patch.object(app, "run_status") as run_status:
            response = self.client.get("/status?test=1")
        self.assertEqual(response.status_code, 403)
        run_status.assert_not_called()

    def test_admin_can_view_detailed_status(self):
        self.client.set_cookie("aira_session", "test-session")
        with patch.object(app, "current_user", return_value=(1, "admin@test.example")), \
             patch.object(app.auth_google, "is_admin", return_value=True), \
             patch.object(app, "run_status", return_value=[("AI model", True, "test-model")]):
            response = self.client.get("/status")
        self.assertEqual(response.status_code, 200)
        self.assertIn("AI model", response.get_data(as_text=True))

    def test_cross_origin_logout_is_rejected_without_ending_session(self):
        self._login("csrf@test.example", "password123")
        response = self.client.post(
            "/api/logout",
            headers={"Origin": "https://attacker.example"},
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            self.client.get("/api/me").get_json().get("email"),
            "csrf@test.example",
        )

    def test_same_origin_logout_is_allowed(self):
        self._login("same-origin@test.example", "password123")
        response = self.client.post(
            "/api/logout",
            headers={"Origin": "http://localhost"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(self.client.get("/api/me").get_json().get("email"))

    def test_vercel_requires_turso_instead_of_temporary_sqlite(self):
        with patch.dict(os.environ, {"VERCEL": "1", "TURSO_DATABASE_URL": "", "TURSO_AUTH_TOKEN": ""}):
            app.CFG.read()
            try:
                with self.assertRaises(dbx.TursoError) as caught:
                    with app.db():
                        pass
                self.assertEqual(caught.exception.kind, "config")
            finally:
                app.CFG.read()


if __name__ == "__main__":
    import unittest
    unittest.main()
