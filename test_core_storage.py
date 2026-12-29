import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch
from aira_core.backup import snapshot, restore, verify, manifest
from aira_core.storage import SQLiteStore, TursoStore


class Portability(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db, self.copy, self.new = (
            Path(tmp.name) / n for n in ("db", "copy", "new")
        )
        self.store = SQLiteStore(str(self.db))
        with self.store.connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("CREATE TABLE users(id INTEGER PRIMARY KEY)")
            conn.execute("CREATE TABLE chats(owner REFERENCES users(id), content)")
            conn.execute("INSERT INTO users VALUES(1)")
            conn.execute("INSERT INTO chats VALUES(1,'नमस्ते')")

    def test_restore_and_no_overwrite(self):
        with self.store.connect() as writer:
            writer.execute("INSERT INTO chats VALUES(1,'uncommitted')")
            result = snapshot(self.db, self.copy)
        self.assertEqual(result, verify(self.copy))
        self.assertEqual(result["inventory"]["tables"], {"users": 1, "chats": 1})
        self.assertEqual(restore(self.copy, self.new), result)
        with SQLiteStore(str(self.new)).connect() as db:
            self.assertEqual(
                db.execute("SELECT * FROM chats").fetchall(), [(1, "नमस्ते")]
            )
        with self.assertRaises(FileExistsError):
            restore(self.copy, self.new)
        with self.assertRaises(FileExistsError):
            snapshot(self.db, self.copy)
        with self.store.connect() as conn:
            self.assertEqual(
                conn.execute("SELECT count(*) FROM chats").fetchone()[0], 2
            )

    def test_tampering_and_conflicts(self):
        manifest(self.copy).write_text("existing")
        with self.assertRaises(FileExistsError):
            snapshot(self.db, self.copy)
        self.assertEqual(manifest(self.copy).read_text(), "existing")
        self.assertFalse(self.copy.exists())
        manifest(self.copy).unlink()
        snapshot(self.db, self.copy)
        self.copy.write_bytes(b"truncated")
        with self.assertRaises(ValueError):
            restore(self.copy, self.new)
        self.assertFalse(self.new.exists())

    def test_rollback(self):
        with self.assertRaises(RuntimeError):
            with self.store.connect() as conn:
                conn.execute("INSERT INTO users VALUES(2)")
                raise RuntimeError()
        with self.store.connect() as conn:
            self.assertEqual(conn.execute("SELECT * FROM users").fetchall(), [(1,)])

    def test_remote_configuration_isolation(self):
        with patch("dbx.Turso") as factory:
            for token in ("first", "first", "second"):
                store = TursoStore("libsql://example.invalid", token)
                self.assertNotIn(token, repr(store))
                with store.connect() as client:
                    self.assertEqual(client, factory.return_value)
            self.assertEqual(factory.call_count, 2)
