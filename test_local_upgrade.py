"""Safety contract for a local-only, copy-based migration rehearsal."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sqlite3
import unittest
import app as A
from aira_core import backup
from scripts.prepare_local_upgrade import prepare


class LocalUpgradeTests(unittest.TestCase):
    def test_upgrade_preserves_original_backup_and_account_rows(self):
        with TemporaryDirectory() as folder:
            source, baseline, candidate = [Path(folder) / n for n in ("source.db","backup.db","candidate.db")]
            with sqlite3.connect(source) as conn:
                A.migrate(conn)
                conn.execute("INSERT INTO users(email,pw,created) VALUES('fixture@example.invalid','fixture','2026-01-01')")
                conn.execute("INSERT OR REPLACE INTO meta VALUES ('schema_v','older-fixture')")
                conn.execute("INSERT OR REPLACE INTO meta VALUES ('preview_db_marker','fixture-marker')")
            original = backup.fingerprint(source)
            result=prepare(source,baseline,candidate,A.migrate,A.schema_version())
            self.assertTrue(result["candidate_verified"])
            self.assertTrue(result["existing_row_counts_preserved"])
            self.assertFalse(result["live_database_modified"])
            self.assertEqual(backup.fingerprint(source),original)
            backup.verify(baseline)
            backup.verify(candidate)
            with sqlite3.connect(candidate) as conn:
                self.assertEqual(conn.execute("SELECT email FROM users").fetchone()[0],"fixture@example.invalid")
                self.assertEqual(conn.execute("SELECT value FROM meta WHERE key='schema_v'").fetchone()[0],A.schema_version())
                self.assertIsNone(conn.execute("SELECT value FROM meta WHERE key='preview_db_marker'").fetchone())
            with self.assertRaises(FileExistsError):
                prepare(source,baseline,candidate,A.migrate,A.schema_version())

    def test_row_loss_refuses_candidate_and_preserves_backup(self):
        with TemporaryDirectory() as folder:
            source, baseline, candidate=[Path(folder)/n for n in ("source.db","backup.db","candidate.db")]
            with sqlite3.connect(source) as conn:
                A.migrate(conn)
                conn.execute("INSERT INTO users(email,pw,created) VALUES('fixture@example.invalid','fixture','2026-01-01')")
            def corrupt(conn):
                A.migrate(conn)
                conn.execute("DELETE FROM users")
            with self.assertRaisesRegex(ValueError,"row counts"):
                prepare(source,baseline,candidate,corrupt,A.schema_version())
            self.assertFalse(candidate.exists())
            backup.verify(baseline)
            with sqlite3.connect(source) as conn:
                self.assertEqual(conn.execute("SELECT count(*) FROM users").fetchone()[0],1)
