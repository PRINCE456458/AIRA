"""Owner-only deletion for saved website workspaces."""
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as aira


class BuilderWorkspaceDeleteTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute("CREATE TABLE site_workspaces (id TEXT PRIMARY KEY, user_id INTEGER, title TEXT, files TEXT, created REAL, updated REAL)")
        self.conn.executemany("INSERT INTO site_workspaces VALUES (?, ?, 'Demo', '[]', 1, 1)", [("a" * 20, 7), ("b" * 20, 8)])
        self.client = aira.app.test_client()
        self.patches = [
            patch.object(aira, "ensure_db"),
            patch.object(aira, "db", return_value=self.conn),
            patch.object(aira, "current_user", return_value=(7, "owner@example.test")),
            patch.object(aira, "too_many", return_value=False),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.conn.close)

    def test_owner_can_delete_workspace(self):
        response = self.client.delete("/api/builder/workspaces/" + "a" * 20)
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(self.conn.execute("SELECT id FROM site_workspaces WHERE id=?", ("a" * 20,)).fetchone())

    def test_non_owner_cannot_delete_another_users_workspace(self):
        response = self.client.delete("/api/builder/workspaces/" + "b" * 20)
        self.assertEqual(response.status_code, 404)
        self.assertIsNotNone(self.conn.execute("SELECT id FROM site_workspaces WHERE id=?", ("b" * 20,)).fetchone())

    def test_delete_requires_login(self):
        with patch.object(aira, "current_user", return_value=None):
            response = self.client.delete("/api/builder/workspaces/" + "a" * 20)
        self.assertEqual(response.status_code, 401)

    def test_delete_rejects_invalid_id(self):
        response = self.client.delete("/api/builder/workspaces/not-valid")
        self.assertEqual(response.status_code, 404)

    def test_delete_is_rate_limited(self):
        with patch.object(aira, "too_many", return_value=True):
            response = self.client.delete("/api/builder/workspaces/" + "a" * 20)
        self.assertEqual(response.status_code, 429)


if __name__ == "__main__":
    unittest.main()
