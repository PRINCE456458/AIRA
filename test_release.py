"""Deployment checks run against isolated local SQLite and Flask requests only."""
import os
import sqlite3
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, MagicMock

import app as A
from aira_core import product, shield, study, vault, backup, chat_v3_context, chat_v3_library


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

    def test_concurrent_preview_initializer_never_migrates_existing_database(self):
        version=A.schema_version()
        ctx=MagicMock();conn=ctx.__enter__.return_value
        conn.execute.return_value.fetchone.return_value=(1,)
        current={"schema_v":version,"salt":"fixture-salt"}
        with patch.dict(os.environ,VERCEL_ENV="preview"), patch.object(A.CFG,"turso_url","libsql://preview-fixture.turso.io"), patch.object(A,"db",return_value=ctx), patch.object(A,"_schema_info",side_effect=[{}, {}, {}, current]), patch.object(A,"migrate") as migration, patch.object(A,"cleanup") as cleanup, patch.object(A.time,"sleep") as sleep, patch.object(A,"_salt_cache",[]):
            A.init_db()
            self.assertEqual(A._salt_cache,["fixture-salt"])
            migration.assert_not_called()
            cleanup.assert_not_called()
            self.assertEqual(sleep.call_count,2)
        with patch.dict(os.environ,VERCEL_ENV="preview"), patch.object(A.CFG,"turso_url","libsql://preview-fixture.turso.io"), patch.object(A,"db",return_value=ctx), patch.object(A,"_schema_info",return_value={}), patch.object(A,"migrate") as migration, patch.object(A.time,"sleep"):
            with self.assertRaisesRegex(A.SchemaApprovalRequired,"approved schema"):
                A.init_db()
            migration.assert_not_called()

    def test_fresh_preview_only_mints_marker_on_empty_db_and_preserves_users(self):
        with sqlite3.connect(":memory:") as conn, patch.object(A,"db",return_value=conn), \
                patch.object(A.CFG,"preview_db_fresh_only",True), \
                patch.object(A.CFG,"turso_url","libsql://preview-fresh.turso.io"), patch.object(A,"_salt_cache",[]):
            A.init_db()
            info=A._schema_info(conn)
            self.assertEqual(info["schema_v"],A.schema_version())
            self.assertTrue(info["preview_db_marker"].startswith("aira-preview-fresh-v1:"))
            conn.execute("INSERT INTO users(email,pw) VALUES(?,?)",("fixture@example.invalid","fixture"))
            with patch.object(A,"migrate") as migration:
                A.init_db()
                migration.assert_not_called()
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],1)
            with patch.object(A.CFG,"turso_url","libsql://different-fresh.turso.io"), \
                    patch.object(A,"migrate") as migration, patch.object(A,"cleanup") as cleanup:
                with self.assertRaises(A.PreviewDatabaseConfigurationError):
                    A.init_db()
                migration.assert_not_called();cleanup.assert_not_called()

    def test_fresh_preview_rejects_even_current_schema_if_no_preview_marker(self):
        with sqlite3.connect(":memory:") as conn, patch.object(A,"db",return_value=conn), \
                patch.object(A.CFG,"preview_db_fresh_only",True), \
                patch.object(A.CFG,"turso_url","libsql://preview-fresh.turso.io"), patch.object(A,"_salt_cache",[]):
            A.migrate(conn)
            conn.execute("INSERT INTO meta VALUES ('schema_v',?)",(A.schema_version(),))
            conn.execute("INSERT INTO users(email,pw) VALUES(?,?)",("old-fixture@example.invalid","fixture"))
            conn.commit()
            before=conn.execute("SELECT key,value FROM meta ORDER BY key").fetchall()
            with patch.object(A,"migrate") as migration,patch.object(A,"cleanup") as cleanup:
                with self.assertRaises(A.PreviewDatabaseConfigurationError) as caught:
                    A.init_db()
                self.assertEqual(caught.exception.reason,"fresh_preview_unmarked_database")
                migration.assert_not_called();cleanup.assert_not_called()
            self.assertEqual(before,conn.execute("SELECT key,value FROM meta ORDER BY key").fetchall())
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],1)

    def test_fresh_preview_does_not_touch_arbitrary_nonempty_db(self):
        with sqlite3.connect(":memory:") as conn, patch.object(A,"db",return_value=conn), \
                patch.object(A.CFG,"preview_db_fresh_only",True), \
                patch.object(A.CFG,"turso_url","libsql://preview-fresh.turso.io"), patch.object(A.time,"sleep"):
            conn.execute("CREATE TABLE private_test(x TEXT)");conn.execute("INSERT INTO private_test VALUES ('keep')");conn.commit()
            with patch.object(A,"migrate") as migration,patch.object(A,"cleanup") as cleanup:
                with self.assertRaises(A.PreviewDatabaseConfigurationError):
                    A.init_db()
                migration.assert_not_called();cleanup.assert_not_called()
            self.assertEqual(conn.execute("SELECT x FROM private_test").fetchone(),("keep",))
            self.assertEqual(conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall(),[("private_test",)])

    def test_schema_blocked_routes_return_safe_503_and_favicon_is_available(self):
        c=A.app.test_client()
        with patch.object(A,"ensure_db",side_effect=A.SchemaApprovalRequired("private detail")) as guard:
            self.assertEqual(c.get("/favicon.ico").status_code,200)
            guard.assert_not_called()
            r=c.get("/chat")
            self.assertEqual(r.status_code,503)
            self.assertNotIn("private detail",r.get_data(as_text=True))
            self.assertEqual(r.headers["Retry-After"],"3")
            r=c.get("/api/config")
            self.assertEqual(r.status_code,503)
            self.assertEqual(r.json["category"],"database_schema_not_ready")

    def test_restored_legacy_database_accepts_only_complete_upgrade(self):
        # Preserve the previous verified historical schema test unchanged,
        # excluding the new V3 tables from its historical snapshot.
        v3=chat_v3_context.SCHEMA+chat_v3_library.SCHEMA+A.automation.SCHEMA
        with patch.object(A,"BASE_SQL",[sql for sql in A.BASE_SQL if sql not in v3]):
            self.verify_historical_upgrade()

    def verify_historical_upgrade(self):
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


    def test_v3_schema_on_verified_local_copy_only(self):
        with patch.object(A,"BASE_SQL",[sql for sql in A.BASE_SQL if sql not in A.automation.SCHEMA]):
            self.verify_v3_schema()

    def verify_v3_schema(self):
        extra=chat_v3_context.SCHEMA+chat_v3_library.SCHEMA
        old=[sql for sql in A.BASE_SQL if sql not in extra]
        with tempfile.TemporaryDirectory() as d:
            source,key,snapshot,restored=[Path(d)/x for x in ("base.db","key","snapshot.sealed","restored.db")]
            with patch.multiple(A.CFG,db_path=str(source),turso_url="",turso_token=""):
                with patch.object(A,"BASE_SQL",old),A.db() as conn:
                    A.migrate(conn)
                    conn.execute("INSERT OR REPLACE INTO meta VALUES('schema_v',?)",(A.schema_version(),))
                    conn.execute("INSERT INTO users(id,email) VALUES(8,'v3fixture@example.invalid')")
                vault.keygen(key);vault.seal(source,snapshot,key);vault.recover(snapshot,restored,key)
                with patch.object(A.CFG,"db_path",str(restored)):
                    with self.assertRaises(A.SchemaApprovalRequired):
                        A.init_db()
                    with A.db() as conn:
                        conn.execute("BEGIN IMMEDIATE")
                        for sql in extra:
                            self.assertTrue(sql.startswith(("CREATE TABLE ","CREATE INDEX ")))
                            conn.execute(sql)
                        self.assertEqual(conn.execute("SELECT email FROM users WHERE id=8").fetchone()[0],"v3fixture@example.invalid")
                        # Only this disposable restored local copy gets the marker
                        # after the explicit test-only migration. No live marker edit.
                        conn.execute("INSERT OR REPLACE INTO meta VALUES('schema_v',?)",(A.schema_version(),))
                    with patch.object(A,"migrate") as automatic:
                        A.init_db();automatic.assert_not_called()

    def test_automation_schema_on_verified_local_v3_copy_only(self):
        extra=A.automation.SCHEMA
        old=[sql for sql in A.BASE_SQL if sql not in extra]
        with tempfile.TemporaryDirectory() as d:
            source,key,snapshot,restored=[Path(d)/x for x in ("v3.db","key","snapshot.sealed","restored.db")]
            with patch.multiple(A.CFG,db_path=str(source),turso_url="",turso_token=""):
                with patch.object(A,"BASE_SQL",old),A.db() as conn:
                    A.migrate(conn)
                    conn.execute("INSERT OR REPLACE INTO meta VALUES('schema_v',?)",(A.schema_version(),))
                    conn.execute("INSERT INTO users(id,email) VALUES(9,'automationfixture@example.invalid')")
                vault.keygen(key);vault.seal(source,snapshot,key);vault.recover(snapshot,restored,key)
                with patch.object(A.CFG,"db_path",str(restored)):
                    with self.assertRaises(A.SchemaApprovalRequired):A.init_db()
                    with A.db() as conn:
                        conn.execute("BEGIN IMMEDIATE")
                        for sql in extra:conn.execute(sql)
                        self.assertEqual(conn.execute("SELECT email FROM users WHERE id=9").fetchone()[0],"automationfixture@example.invalid")
                        conn.execute("INSERT OR REPLACE INTO meta VALUES('schema_v',?)",(A.schema_version(),))
                    with patch.object(A,"migrate") as automatic:
                        A.init_db();automatic.assert_not_called()
