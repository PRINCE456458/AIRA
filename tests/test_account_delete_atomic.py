"""Account deletion cleans team references and every user_id-owned table atomically."""
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as aira


class AccountDeletionAtomicityTests(unittest.TestCase):
    def make_database(self, block_project_delete=False):
        conn = sqlite3.connect(":memory:")
        conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, pw TEXT)")
        conn.execute("CREATE TABLE feedback (user_id INTEGER, google_sub TEXT, email TEXT, name TEXT, whatsapp TEXT, consent INTEGER)")
        conn.execute("CREATE TABLE projects (id TEXT PRIMARY KEY, user_id INTEGER)")
        tables = [
            "chats", "workspace_sync", "items", "docs", "tasks",
            "calendar_events", "opportunities", "expenses", "memories",
            "settings", "sessions", "workflows", "site_workspaces",
            "message_feedback", "future_user_data",
        ]
        for table in tables:
            conn.execute(f"CREATE TABLE {table} (user_id INTEGER)")
            conn.execute(f"INSERT INTO {table} VALUES (7)")
        conn.execute(aira.more_tools.SCHEMA[0])
        conn.execute("INSERT INTO projects VALUES ('owned-project', 7)")
        conn.execute("CREATE TABLE team_members (project_id TEXT, user_id INTEGER, role TEXT, added REAL)")
        conn.execute("CREATE TABLE team_invites (token_hash TEXT, project_id TEXT, created_by INTEGER, created REAL, expires REAL, used_by INTEGER, used REAL)")
        conn.execute("CREATE TABLE team_tasks (id INTEGER PRIMARY KEY, project_id TEXT, created_by INTEGER, assigned_to INTEGER, title TEXT, priority TEXT, status TEXT, due_date TEXT, created REAL, updated REAL)")
        conn.execute("INSERT INTO users VALUES (7, 'hashed-password')")
        conn.execute("INSERT INTO feedback VALUES (7, 'sub', 'user@example.test', 'User', '123', 1)")
        if block_project_delete:
            conn.execute(
                "CREATE TRIGGER block_project_delete BEFORE DELETE ON projects "
                "BEGIN SELECT RAISE(ABORT, 'simulated failure'); END"
            )
        conn.commit()
        return conn

    def invoke(self, conn):
        client = aira.app.test_client()
        with patch.object(aira, "ensure_db"), \
             patch.object(aira, "db", return_value=conn), \
             patch.object(aira, "current_user", return_value=(7, "user@example.test")), \
             patch.object(aira, "too_many", return_value=False), \
             patch.object(aira, "check_password", return_value=True):
            return client.post("/api/delete-account", json={"password": "correct-password"})

    def test_failed_delete_rolls_back_feedback_and_prior_table_deletes(self):
        conn = self.make_database(block_project_delete=True)
        try:
            response = self.invoke(conn)
            self.assertEqual(response.status_code, 503)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users WHERE id=7").fetchone()[0], 1)
            self.assertEqual(conn.execute("SELECT user_id, email FROM feedback").fetchone(), (7, "user@example.test"))
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM chats WHERE user_id=7").fetchone()[0], 1)
        finally:
            conn.close()

    def test_account_deletion_cleans_team_references_and_discovers_new_user_tables(self):
        conn = self.make_database()
        try:
            conn.execute("INSERT INTO projects VALUES ('shared-project', 8)")
            conn.executemany(
                "INSERT INTO team_members VALUES (?, ?, 'editor', 1)",
                [("owned-project", 8), ("shared-project", 7)],
            )
            conn.executemany(
                "INSERT INTO team_tasks VALUES (?, ?, ?, ?, 'Task', 'Medium', 'Backlog', NULL, 1, 1)",
                [
                    (1, "owned-project", 8, 7),
                    (2, "shared-project", 7, 7),
                    (3, "shared-project", 8, 7),
                ],
            )
            conn.executemany(
                "INSERT INTO team_invites VALUES (?, ?, ?, 1, 9999999999, NULL, NULL)",
                [("owned-invite", "owned-project", 8), ("created-invite", "shared-project", 7)],
            )
            conn.commit()

            response = self.invoke(conn)

            self.assertEqual(response.status_code, 200)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users WHERE id=7").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT user_id, email, consent FROM feedback").fetchone(), (None, None, 0))
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM message_feedback WHERE user_id=7").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM future_user_data WHERE user_id=7").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM team_members WHERE project_id='owned-project' OR user_id=7").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM team_tasks WHERE project_id='owned-project' OR assigned_to=7 OR created_by=7").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT created_by, assigned_to FROM team_tasks WHERE id=2").fetchone(), (8, None))
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM team_invites WHERE created_by=7 OR project_id='owned-project'").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM projects WHERE user_id=7").fetchone()[0], 0)
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main()
