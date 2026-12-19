"""Tests for database schema, migration, and contract parity."""
import app
from tests.test_base import AIraTestCase


class TestDB(AIraTestCase):
    """Verify database schema integrity and migration behavior."""

    def test_tables_exist(self):
        """All core tables should exist after migration."""
        expected_tables = [
            "users", "sessions", "chats", "projects", "feedback",
            "usage", "items", "docs", "tasks", "expenses",
            "memories", "settings", "message_feedback",
            "previews", "hits", "meta",
        ]
        with app.db() as conn:
            for table in expected_tables:
                cursor = conn.execute(f"SELECT name FROM sqlite_master WHERE type='table' AND name=?", (table,))
                self.assertIsNotNone(cursor.fetchone(), f"Table '{table}' should exist")

    def test_meta_schema_version(self):
        """The meta table should record a schema version."""
        with app.db() as conn:
            cursor = conn.execute("SELECT value FROM meta WHERE key='schema_v'")
            row = cursor.fetchone()
            self.assertIsNotNone(row)

    def test_user_columns(self):
        """Users table should have expected columns."""
        with app.db() as conn:
            cursor = conn.execute("PRAGMA table_info(users)")
            columns = [row[1] for row in cursor.fetchall()]
            for col in ["id", "email", "pw"]:
                self.assertIn(col, columns, f"users table should have '{col}' column")

    def test_chat_columns(self):
        """Chats table should have expected columns."""
        with app.db() as conn:
            cursor = conn.execute("PRAGMA table_info(chats)")
            columns = [row[1] for row in cursor.fetchall()]
            for col in ["id", "user_id", "title", "mode"]:
                self.assertIn(col, columns, f"chats table should have '{col}' column")

    def test_project_columns(self):
        """Projects table should have expected columns."""
        with app.db() as conn:
            cursor = conn.execute("PRAGMA table_info(projects)")
            columns = [row[1] for row in cursor.fetchall()]
            for col in ["id", "user_id", "name"]:
                self.assertIn(col, columns, f"projects table should have '{col}' column")


if __name__ == "__main__":
    import unittest
    unittest.main()
