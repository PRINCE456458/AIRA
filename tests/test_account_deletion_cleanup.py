"""Regression tests for complete account-data deletion."""

import sqlite3
import sys
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira


class AccountDeletionCleanupTests(unittest.TestCase):
    def setUp(self):
        aira.app.config.update(TESTING=True)
        self.client = aira.app.test_client()

    def test_account_deletion_removes_workflows_and_website_workspaces(self):
        connection = sqlite3.connect(":memory:")
        try:
            connection.executescript(
                """
                CREATE TABLE users (id INTEGER PRIMARY KEY, pw TEXT);
                CREATE TABLE feedback (
                    user_id INTEGER, google_sub TEXT, email TEXT, name TEXT,
                    whatsapp TEXT, consent INTEGER
                );
                CREATE TABLE more_data (owner INTEGER,section TEXT,payload TEXT);
                CREATE TABLE projects (id TEXT PRIMARY KEY, user_id INTEGER);
                CREATE TABLE team_members (
                    project_id TEXT, user_id INTEGER, role TEXT, added REAL
                );
                CREATE TABLE team_tasks (
                    id INTEGER PRIMARY KEY, project_id TEXT, created_by INTEGER,
                    assigned_to INTEGER, title TEXT, priority TEXT, status TEXT,
                    due_date TEXT, created REAL, updated REAL
                );
                CREATE TABLE team_invites (
                    token_hash TEXT, project_id TEXT, created_by INTEGER,
                    created REAL, expires REAL, used_by INTEGER, used REAL
                );
                CREATE TABLE workflows (id TEXT PRIMARY KEY, user_id INTEGER);
                CREATE TABLE site_workspaces (id TEXT PRIMARY KEY, user_id INTEGER);
                CREATE TABLE ai_traces (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, provider TEXT);
                INSERT INTO users VALUES (17, 'existing-password-hash');
                INSERT INTO workflows VALUES ('workflow-1', 17);
                INSERT INTO site_workspaces VALUES ('workspace-1', 17);
                INSERT INTO ai_traces VALUES ('trace-1', 17, 'primary');
                """
            )

            with (
                patch.object(aira, "ensure_db"),
                patch.object(aira, "current_user", return_value=(17, "owner@example.test")),
                patch.object(aira, "too_many", return_value=False),
                patch.object(aira, "check_password", return_value=True),
                patch.object(aira, "db", return_value=nullcontext(connection)),
            ):
                response = self.client.post(
                    "/api/delete-account", json={"password": "valid-password"}
                )

            self.assertEqual(response.status_code, 200)
            self.assertEqual(
                connection.execute(
                    "SELECT COUNT(*) FROM workflows WHERE user_id = ?", (17,)
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                connection.execute(
                    "SELECT COUNT(*) FROM site_workspaces WHERE user_id = ?", (17,)
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                connection.execute(
                    "SELECT COUNT(*) FROM ai_traces WHERE user_id = ?", (17,)
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                connection.execute("SELECT COUNT(*) FROM users WHERE id = ?", (17,)).fetchone()[0],
                0,
            )
        finally:
            connection.close()


if __name__ == "__main__":
    unittest.main()
