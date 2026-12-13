"""Access-control regression tests for operational status endpoints."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira


class StatusPageAccessTests(unittest.TestCase):
    def setUp(self):
        self.client = aira.app.test_client()
        aira.app.config.update(TESTING=True)

    def test_anonymous_user_gets_401_and_cannot_trigger_live_ai_test(self):
        with (
            patch.object(aira, "current_user", return_value=None),
            patch.object(aira, "run_status") as run_status,
        ):
            response = self.client.get("/status?test=1")

        self.assertEqual(response.status_code, 401)
        run_status.assert_not_called()

    def test_non_admin_user_gets_403(self):
        with (
            patch.object(aira, "current_user", return_value=(42, "member@example.test")),
            patch.object(aira.auth_google, "is_admin", return_value=False),
            patch.object(aira, "run_status") as run_status,
        ):
            response = self.client.get("/status")

        self.assertEqual(response.status_code, 403)
        run_status.assert_not_called()

    def test_admin_can_access_status_page(self):
        with (
            patch.object(aira, "current_user", return_value=(1, "admin@example.test")),
            patch.object(aira.auth_google, "is_admin", return_value=True),
            patch.object(aira, "run_status", return_value=[]) as run_status,
        ):
            response = self.client.get("/status")

        self.assertEqual(response.status_code, 200)
        self.assertIn("Aira status", response.get_data(as_text=True))
        run_status.assert_called_once_with(False)

    def test_health_remains_public(self):
        with (
            patch.object(aira, "current_user") as current_user,
            patch.object(aira.auth_google, "is_admin") as is_admin,
        ):
            response = self.client.get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"ok": True})
        current_user.assert_not_called()
        is_admin.assert_not_called()


if __name__ == "__main__":
    unittest.main()
