"""Regression tests for complete account-data deletion."""

import sys
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira


class AccountDeletionCleanupTests(unittest.TestCase):
    def setUp(self):
        aira.app.config.update(TESTING=True)
        self.client = aira.app.test_client()

    def test_account_deletion_removes_workflows_and_website_workspaces(self):
        connection = Mock()
        connection.execute.return_value.fetchone.return_value = ("existing-password-hash",)
        executed = []

        with (
            patch.object(aira, "ensure_db"),
            patch.object(aira, "current_user", return_value=(17, "owner@example.test")),
            patch.object(aira, "too_many", return_value=False),
            patch.object(aira, "check_password", return_value=True),
            patch.object(aira, "db", return_value=nullcontext(connection)),
            patch.object(aira, "batch", side_effect=lambda _conn, statements: executed.extend(statements)),
        ):
            response = self.client.post("/api/delete-account", json={"password": "valid-password"})

        self.assertEqual(response.status_code, 200)
        sql = [statement for statement, _params in executed]
        self.assertIn("DELETE FROM workflows WHERE user_id = ?", sql)
        self.assertIn("DELETE FROM site_workspaces WHERE user_id = ?", sql)
        self.assertIn("DELETE FROM users WHERE id = ?", sql)


if __name__ == "__main__":
    unittest.main()
