"""AIRA Shield regression tests with synthetic users. No external services."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stderr
from pathlib import Path
import io, os, json, time, tempfile, unittest
from unittest.mock import patch, Mock

from cryptography.fernet import InvalidToken

import app as A
from aira_core import vault, server_secrets, shield, uploads


class Security(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.path = Path(d.name)
        self.db = self.path / "fixture.db"
        self.enterContext(patch.multiple(A.CFG, db_path=str(self.db), turso_url=""))
        self.enterContext(patch.dict(os.environ, AIRA_ENV="development"))
        A.init_db()
        self.c = A.app.test_client()
        self.one = {"Authorization": "Bearer 1"}
        self.two = {"Authorization": "Bearer 2"}
        with A.db() as c:
            for uid in (1, 2):
                c.execute(
                    "INSERT INTO users(id,email) VALUES(?,?)",
                    (uid, f"fixture{uid}@example.org"),
                )
                c.execute(
                    "INSERT INTO sessions VALUES(?,?,?)",
                    (A.token_hash(str(uid)), uid, time.time() + 300),
                )

    def test_origin_and_https(self):
        self.c.set_cookie("aira_session", "1")
        self.assertEqual(self.c.post("/api/security/devices", json={}).status_code, 403)
        self.assertEqual(
            self.c.get(
                "/api/personal", headers={"Authorization": "invalid"}
            ).status_code,
            401,
        )
        self.assertEqual(
            self.c.post(
                "/api/personal",
                headers={"Origin": "http://other.localhost"},
                json={"analytics": True},
            ).status_code,
            403,
        )
        with patch.dict(
            os.environ, AIRA_ENV="production", AIRA_PUBLIC_ORIGIN="https://localhost"
        ):
            self.assertEqual(self.c.get("/api/personal").status_code, 503)
            self.assertEqual(
                self.c.get("/api/export", base_url="https://localhost").status_code, 403
            )
            r = self.c.get("/api/personal", base_url="https://localhost")
            self.assertEqual(r.status_code, 200)
            self.assertIn("no-store", r.headers["Cache-Control"])
            self.assertIn("Strict-Transport-Security", r.headers)

    def test_logout_revokes_only_owner(self):
        self.c.post("/api/logout", headers=self.one)
        self.assertEqual(self.c.get("/api/personal", headers=self.one).status_code, 401)
        self.assertEqual(self.c.get("/api/personal", headers=self.two).status_code, 200)

    def test_turnstile_malformed_siteverify_fails_closed(self):
        with patch.dict(os.environ, TURNSTILE_SITE_KEY="fixture-site", TURNSTILE_SECRET_KEY="fixture-secret"):
            for payload in ([], None, "success", {"success":"false"}, {"success":1}, {"success":False}):
                with self.subTest(payload=payload), patch.object(A.requests, "post", return_value=Mock(status_code=200, json=Mock(return_value=payload))) as post:
                    r = self.c.post("/api/login", json={"email":"fixture1@example.org", "password":"fixture-pass", "turnstile_token":"fixture-token"})
                    self.assertEqual(r.status_code, 403)
                    self.assertIn("Security check expired or failed", r.json["error"])
                    self.assertFalse(post.call_args.kwargs["allow_redirects"])

    def test_device_revocation_is_scoped(self):
        with A.db() as c:
            c.execute(
                "INSERT INTO sessions VALUES(?,?,?)",
                (A.token_hash("another"), 1, time.time() + 100),
            )
        path = "/api/security/devices"
        device = next(
            x
            for x in self.c.get(path, headers=self.one).json["sessions"]
            if not x["current"]
        )
        self.assertEqual(
            self.c.post(path, json={"id": device["id"]}, headers=self.two).status_code,
            404,
        )
        self.assertEqual(
            self.c.post(path, json={"id": device["id"]}, headers=self.one).status_code,
            200,
        )
        self.assertEqual(
            self.c.get(
                "/api/personal", headers={"Authorization": "Bearer another"}
            ).status_code,
            401,
        )

    def test_rate_concurrency(self):
        with ThreadPoolExecutor(6) as pool:
            self.assertEqual(
                sum(pool.map(lambda _: not A.too_many("fixture", 3, 60), range(12))), 3
            )

    def test_action_concurrency(self):
        with A.db() as c:
            key = shield.issue(c, 1, "publish", "files")

        def go(_):
            with A.db() as c:
                return shield.consume(c, 1, "publish", "files", key)

        with ThreadPoolExecutor(6) as pool:
            self.assertEqual(sum(pool.map(go, range(8))), 1)

    def test_publish_approval(self):
        wid = "a" * 20
        with A.db() as c:
            c.execute(
                "INSERT INTO site_workspaces VALUES(?,?,?,?,0,0)",
                (
                    wid,
                    1,
                    "demo",
                    json.dumps(
                        [
                            {
                                "path": "index.html",
                                "content": "<html><body>Test</body></html>",
                            }
                        ]
                    ),
                ),
            )

        def send(h=None, **data):
            return self.c.post(
                "/api/builder/publish",
                headers=h or self.one,
                json=dict(workspace_id=wid, **data),
            )

        with (
            patch.dict(os.environ, VERCEL_TOKEN="fixture"),
            patch("site_publisher.requests.post") as api,
        ):
            self.assertEqual(send(self.two, review=True).status_code, 404)
            self.assertEqual(send().status_code, 403)
            ticket = send(review=True).json["approval"]
            with A.db() as c:
                c.execute(
                    "UPDATE site_workspaces SET title='updated' WHERE id=?", (wid,)
                )
            self.assertEqual(send(approval=ticket).status_code, 403)
            api.assert_not_called()
            ticket = send(review=True).json["approval"]
            api.return_value = Mock(
                status_code=200, json=lambda: {"id": "local", "url": "test.invalid"}
            )
            self.assertEqual(send(approval=ticket).status_code, 202)
            self.assertEqual(send(approval=ticket).status_code, 403)
            self.assertEqual(api.call_count, 2)

    def test_scan(self):
        with patch.dict(os.environ, AIRA_ENV="production", AIRA_CLAMD_SOCKET=""):
            with self.assertRaises(uploads.Rejected) as err:
                uploads.check("a.txt", b"hello", 90)
            self.assertEqual(err.exception.status, 503)
        with (
            patch.dict(os.environ, AIRA_CLAMD_SOCKET="test"),
            patch("aira_core.uploads.socket.socket") as sock,
        ):
            recv = sock.return_value.__enter__.return_value.recv
            recv.side_effect = [b"stream: OK\0", b"stream: trial FOUND\0", b""]
            uploads.check("a.txt", b"clean", 88)
            for status in [422, 503]:
                with self.assertRaises(uploads.Rejected) as err:
                    uploads.check("a.txt", b"fixture", 88)
                self.assertEqual(err.exception.status, status)
        for name in ("a.png", "a.jpg", "a.pdf", "a.xlsx", "a.exe"):
            with self.assertRaises(uploads.Rejected):
                uploads.check(name, b"hello", 90)
        with self.assertRaises(uploads.Rejected):
            uploads.check("a.txt", b"hello", 2)

    def test_image_allowlist_rejects_renamed_tiff(self):
        from io import BytesIO
        from PIL import Image
        raw = BytesIO()
        Image.new("RGB", (10, 10), "white").save(raw, format="TIFF")
        for name in ("sample.tiff", "sample.png", "sample.jpg", "sample.gif", "sample.webp"):
            with self.subTest(name=name), self.assertRaises(uploads.Rejected):
                uploads.check(name, raw.getvalue(), 100000)

    def test_vault(self):
        key = self.path / "backup.key"
        archive = self.path / "backup.sealed"
        restored = self.path / "new.db"
        vault.keygen(key)
        info = vault.seal(self.db, archive, key)
        self.assertGreater(len(info["inventory"]["tables"]), 40)
        self.assertNotIn(b"fixture1@example.org", archive.read_bytes())
        self.assertEqual(info, vault.recover(archive, restored, key))
        with self.assertRaises(FileExistsError):
            vault.recover(archive, restored, key)
        buf = bytearray(archive.read_bytes())
        buf[50] ^= 1
        archive.write_bytes(buf)
        with self.assertRaises(InvalidToken):
            vault.recover(archive, self.path / "tampered", key)
        self.assertFalse((self.path / "tampered").exists())

    def test_audit_and_mount(self):
        p = self.path / "AIRA_API_KEY"
        p.write_text("private-fixture")
        p.chmod(0o600)
        with patch.dict(os.environ, AIRA_SECRETS_DIR=str(self.path)):
            server_secrets.load()
            self.assertEqual(os.getenv("AIRA_API_KEY"), "private-fixture")
            p.chmod(0o644)
            with self.assertRaises(PermissionError):
                server_secrets.load()
            output = io.StringIO()
            with redirect_stderr(output):
                A.diag.log(
                    "error",
                    "request_failed",
                    message="private-fixture",
                    body="sensitive chat",
                    trace="login-secret",
                )
                self.c.get("/api/security/devices", headers=self.one)
            self.assertIn("security", output.getvalue())
            for forbidden in (
                "private-fixture",
                "sensitive chat",
                "login-secret",
                "fixture1@",
            ):
                self.assertNotIn(forbidden, output.getvalue())

    def test_delete_is_scoped(self):
        for h in [self.one, self.two]:
            self.c.post(
                "/api/study/topics",
                headers=h,
                json=dict(subject="C", topic="Loops", question="q", answer="a"),
            )
        # A forged user id or another account's confirmation cannot select the target.
        r = self.c.post("/api/delete-account", headers=self.one,
                        json=dict(confirm="fixture2@example.org", user_id=2))
        self.assertEqual(r.status_code, 400)
        r = self.c.post("/api/delete-account", json=dict(confirm="fixture2@example.org", user_id=2))
        self.assertEqual(r.status_code, 401)
        r = self.c.post(
            "/api/delete-account",
            headers=self.one,
            json=dict(confirm="fixture1@example.org", user_id=2),
        )
        self.assertEqual(r.status_code, 200)
        with A.db() as c:
            self.assertEqual(
                c.execute("SELECT user_id FROM study_topics").fetchall(), [(2,)]
            )
        self.assertEqual(
            self.c.get("/api/study/topics", headers=self.one).status_code, 401
        )

    def test_legacy_password(self):
        import hashlib

        salt = os.urandom(16)
        pw = "fixture-password"
        old = (
            salt.hex()
            + "$"
            + hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32).hex()
        )
        self.assertTrue(A.check_password(pw, old))
        self.assertFalse(A.check_password("wrong", old))
        new = A.hash_password(pw)
        self.assertTrue(A.check_password(pw, new))
        self.assertFalse(A.check_password("wrong", new))

    def test_ticket_expiry(self):
        with A.db() as c:
            k = shield.issue(c, 1, "publish", "bound", -1)
            self.assertFalse(shield.consume(c, 1, "publish", "bound", k))
            k = shield.issue(c, 1, "publish", "bound")
            for params in (
                (2, "publish", "bound"),
                (1, "enroll", "bound"),
                (1, "publish", "other"),
            ):
                self.assertFalse(shield.consume(c, *params, k))
            self.assertTrue(shield.consume(c, 1, "publish", "bound", k))
