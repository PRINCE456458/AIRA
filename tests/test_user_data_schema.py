"""Coverage checks for user-owned data lifecycle tables."""
import sqlite3
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as aira


class UserDataSchemaCoverageTests(unittest.TestCase):
    def test_every_user_id_table_is_deleted_or_explicitly_anonymized(self):
        conn = sqlite3.connect(":memory:")
        try:
            aira.migrate(conn)
            tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall()}
            user_id_tables = set()
            for table in tables:
                columns = {row[1] for row in conn.execute(f'PRAGMA table_info("{table}")').fetchall()}
                if "user_id" in columns:
                    user_id_tables.add(table)
            handled = set(aira.USER_DATA_DELETE_TABLES) | {"feedback", "team_members"}
            self.assertEqual(user_id_tables - handled, set())
            self.assertTrue(set(aira.USER_DATA_DELETE_TABLES).issubset(tables))
            self.assertTrue({"site_workspaces", "message_feedback", "workflows"}.issubset(user_id_tables))
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main()
