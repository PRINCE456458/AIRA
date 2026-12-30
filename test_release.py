"""Deployment checks run against isolated local SQLite and Flask requests only."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import app as A
from aira_core import product, shield, study, vault, backup


class Deployment(unittest.TestCase):
    def test_preview_origin_is_bound_to_this_deployment(self):
        client = A.app.test_client()
        with patch.dict(os.environ, VERCEL_ENV="preview",
                        VERCEL_URL="aira-test.vercel.app",
                        VERCEL_BRANCH_URL="aira-branch.vercel.app",
                        AIRA_PUBLIC_ORIGIN="https://live.example.org"):
            for host in ("aira-test.vercel.app", "aira-branch.vercel.app"):
                self.assertEqual(client.get("/health", base_url="https://"+host).status_code, 200)
            for base in ("https://live.example.org", "https://aira-test.vercel.app.invalid",
                         "http://aira-test.vercel.app", "https://other.vercel.app"):
                self.assertEqual(client.get("/health", base_url=base).status_code, 503)

    def test_production_origin_and_persistent_database(self):
        client = A.app.test_client()
        with patch.dict(os.environ, VERCEL_ENV="production", AIRA_PUBLIC_ORIGIN="",
                        VERCEL_PROJECT_PRODUCTION_URL="live.example.org",
                        TURSO_DATABASE_URL="", TURSO_AUTH_TOKEN=""):
            with self.assertRaisesRegex(RuntimeError, "persistent database"):
                A.Config().read()
            self.assertEqual(client.get("/health", base_url="https://live.example.org").status_code, 200)
            os.environ["AIRA_PUBLIC_ORIGIN"] = "https://primary.example.org"
            self.assertEqual(client.get("/health", base_url="https://live.example.org").status_code, 503)
            self.assertEqual(client.get("/health", base_url="https://primary.example.org").status_code, 200)

    def test_production_deployment_navigation_redirects_only_to_canonical_origin(self):
        client = A.app.test_client()
        with patch.dict(os.environ, VERCEL_ENV="production", AIRA_PUBLIC_ORIGIN="https://live.example.org",
                        VERCEL_URL="aira-prod-test.vercel.app",
                        VERCEL_BRANCH_URL="aira-prod-branch.vercel.app",
                        VERCEL_PROJECT_PRODUCTION_URL="aira-secondary.vercel.app"):
            for host in ("aira-prod-test.vercel.app", "aira-prod-branch.vercel.app", "aira-secondary.vercel.app"):
                for path in ("/", "/chat", "/spaces", "/tracker"):
                    response = client.get(path, base_url="https://" + host)
                    self.assertEqual(response.status_code, 302)
                    self.assertEqual(response.headers["Location"], "https://live.example.org" + path)
                    self.assertIn("no-store", response.headers["Cache-Control"])
            for path in ("/api/config", "/auth/google/callback", "/login?token=fixture", "/health"):
                self.assertEqual(client.get(path, base_url="https://aira-prod-test.vercel.app").status_code, 503)
            self.assertEqual(client.post("/api/login", base_url="https://aira-prod-test.vercel.app", json={}).status_code, 503)
            self.assertEqual(client.get("/", base_url="https://aira-prod-test.vercel.app", headers={"Authorization": "Bearer fixture"}).status_code, 503)
            self.assertEqual(client.get("/", base_url="http://aira-prod-test.vercel.app").status_code, 503)
            self.assertEqual(client.get("/", base_url="https://unknown.vercel.app").status_code, 503)
            self.assertEqual(client.get("/health", base_url="https://live.example.org").status_code, 200)

    def test_restored_legacy_database_accepts_only_complete_upgrade(self):
        extra = shield.SCHEMA + product.SCHEMA + study.SCHEMA
        base = [sql for sql in A.BASE_SQL if sql not in extra]
        with tempfile.TemporaryDirectory() as d:
            source, key, archive, restored = [Path(d) / x for x in
                                             ("old.db", "private.key", "snapshot.sealed", "restored.db")]
            with patch.multiple(A.CFG, db_path=str(source), turso_url="", turso_token=""):
                with patch.object(A, "BASE_SQL", base), A.db() as db:
                    self.assertEqual(A.schema_version(), "d41ffe2e443f")
                    A.migrate(db)
                    db.execute("INSERT INTO meta VALUES('schema_v',?)", (A.schema_version(),))
                    db.execute("INSERT INTO users(id,email) VALUES(8,'fixture@example.org')")
                vault.keygen(key)
                before = vault.seal(source, archive, key)
                vault.recover(archive, restored, key)
                with patch.object(A.CFG, "db_path", str(restored)), patch.object(A, "cleanup") as cleanup:
                    with A.db() as db:
                        self.assertEqual(before["inventory"], backup.inventory(db))
                    with self.assertRaisesRegex(RuntimeError, "approved schema"):
                        A.init_db()
                    cleanup.assert_not_called()
                    with A.db() as db:
                        db.execute("BEGIN IMMEDIATE")
                        for statement in extra:
                            self.assertTrue(statement.startswith(("CREATE TABLE ", "CREATE INDEX ")))
                            db.execute(statement.replace("IF NOT EXISTS ", ""))
                        db.execute("INSERT INTO meta VALUES('workspace_schema_v',?)", (A.schema_version(),))
                    with patch.object(A, "migrate") as migrate:
                        A.init_db()
                        migrate.assert_not_called()
                    with A.db() as db:
                        after = backup.inventory(db)["tables"]
                        self.assertEqual(len(after) - len(before["inventory"]["tables"]), 6)
                        self.assertEqual(db.execute("SELECT email FROM users WHERE id=8").fetchone()[0],
                                         "fixture@example.org")
                        self.assertEqual(db.execute("SELECT value FROM meta WHERE key='schema_v'").fetchone()[0],
                                         "d41ffe2e443f")
                        db.execute("UPDATE meta SET value='unknown' WHERE key='workspace_schema_v'")
                    with self.assertRaisesRegex(RuntimeError, "approved schema"):
                        A.init_db()
                with A.db() as db:
                    self.assertEqual(backup.inventory(db), before["inventory"])
