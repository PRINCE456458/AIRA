"""Regression coverage for complete account data exports."""
import json
import sqlite3
import sys
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as aira
import features


class ExportDataTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        definitions = {
            "chats": "id TEXT, title TEXT, mode TEXT, project_id TEXT, updated REAL, messages TEXT, user_id INTEGER",
            "projects": "id TEXT, name TEXT, instructions TEXT, user_id INTEGER, updated REAL",
            "workspace_sync": "tool TEXT, revision INTEGER, payload TEXT, updated REAL, user_id INTEGER",
            "site_workspaces": "id TEXT, title TEXT, files TEXT, created REAL, updated REAL, user_id INTEGER",
            "workflows": "id TEXT, title TEXT, goal TEXT, plan TEXT, status TEXT, created REAL, updated REAL, user_id INTEGER",
            "items": "id TEXT, kind TEXT, title TEXT, body TEXT, created REAL, user_id INTEGER",
            "docs": "id TEXT, name TEXT, text TEXT, pages INTEGER, user_id INTEGER",
            "tasks": "id TEXT, title TEXT, kind TEXT, due TEXT, done INTEGER, priority INTEGER, tag TEXT, user_id INTEGER",
            "calendar_events": "id TEXT, title TEXT, description TEXT, start_at TEXT, end_at TEXT, all_day INTEGER, category TEXT, created REAL, updated REAL, user_id INTEGER",
            "opportunities": "id TEXT, title TEXT, organization TEXT, kind TEXT, stage TEXT, deadline TEXT, applied_on TEXT, follow_up TEXT, priority TEXT, url TEXT, notes TEXT, created REAL, updated REAL, user_id INTEGER",
            "expenses": "id TEXT, amount REAL, category TEXT, note TEXT, day TEXT, created REAL, user_id INTEGER",
            "memories": "id TEXT, text TEXT, created REAL, user_id INTEGER",
            "message_feedback": "chat_id TEXT, message_index INTEGER, rating INTEGER, message_preview TEXT, task_type TEXT, created REAL, user_id INTEGER",
            "team_members": "project_id TEXT, user_id INTEGER",
            "team_tasks": "id TEXT, project_id TEXT, created_by INTEGER, assigned_to INTEGER, title TEXT, priority TEXT, status TEXT, due_date TEXT, created REAL, updated REAL",
        }
        for table, columns in definitions.items():
            self.conn.execute(f"CREATE TABLE {table} ({columns})")
        self.conn.execute("INSERT INTO projects VALUES ('own', 'Owned', '', 7, 20)")
        self.conn.execute("INSERT INTO projects VALUES ('shared', 'Shared', '', 8, 10)")
        self.conn.execute("INSERT INTO team_members VALUES ('shared', 7)")
        self.conn.execute("INSERT INTO team_tasks VALUES ('t1', 'own', 7, 7, 'Own task', 'normal', 'open', '', 1, 2)")
        self.conn.execute("INSERT INTO team_tasks VALUES ('t2', 'shared', 8, 7, 'Shared task', 'normal', 'open', '', 1, 2)")
        self.conn.execute("INSERT INTO site_workspaces VALUES ('w1', 'Website', '[]', 1, 2, 7)")
        self.conn.execute("INSERT INTO workflows VALUES ('wf1', 'Flow', 'Goal', '[]', 'done', 1, 2, 7)")
        self.conn.execute("INSERT INTO message_feedback VALUES ('c1', 0, 1, 'preview', 'chat', 3, 7)")
        self.client = aira.app.test_client()
        self.patches = [
            patch.object(features, "_user", return_value=((7, "user@example.test"), None)),
            patch.object(features, "_settings", return_value={}),
            patch.object(features, "_db", return_value=nullcontext(self.conn)),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.conn.close)

    def test_export_includes_extended_personal_and_team_data(self):
        response = self.client.get("/api/export")
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.get_data(as_text=True))
        self.assertEqual(data["website_workspaces"][0]["id"], "w1")
        self.assertEqual(data["workflows"][0]["id"], "wf1")
        self.assertEqual(data["message_feedback"][0]["chat_id"], "c1")
        self.assertEqual({p["id"] for p in data["team_projects"]}, {"own", "shared"})
        self.assertEqual({t["id"] for t in data["team_tasks"]}, {"t1", "t2"})

    def test_team_export_has_no_duplicate_rows_for_owner_or_members(self):
        self.conn.execute("INSERT INTO projects VALUES ('multi', 'Multi-member', '', 70, 30)")
        self.conn.executemany(
            "INSERT INTO team_members VALUES ('multi', ?)",
            [(80,), (90,)],
        )
        self.conn.execute(
            "INSERT INTO team_tasks VALUES ('tm1', 'multi', 70, 80, 'Shared task', 'normal', 'open', '', 1, 2)"
        )

        for user_id in (70, 80, 90):
            with self.subTest(user_id=user_id):
                with patch.object(
                    features,
                    "_user",
                    return_value=((user_id, f"user{user_id}@example.test"), None),
                ):
                    response = self.client.get("/api/export")
                self.assertEqual(response.status_code, 200)
                data = json.loads(response.get_data(as_text=True))
                own_projects = [p for p in data["team_projects"] if p["id"] == "multi"]
                own_tasks = [task for task in data["team_tasks"] if task["project_id"] == "multi"]
                self.assertEqual(len(own_projects), 1)
                self.assertEqual(len(own_tasks), 1)
                self.assertEqual(own_projects[0]["role"], "owner" if user_id == 70 else "editor")

    def test_export_requires_login(self):
        with patch.object(features, "_user", return_value=(None, ("login required", 401))):
            response = self.client.get("/api/export")
        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
