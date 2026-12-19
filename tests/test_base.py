"""Shared test base class for AIRA tests.

Sets up a fresh temporary SQLite database for every test class, configures
the Flask app for test mode (no Turso, password login enabled, high limits),
and provides helpers to mock the external AI service so tests never call a
real AI provider.

IMPORTANT: This only touches temporary test databases. It never reads or
writes production data, .env files, or secrets.
"""
import hashlib
import os
import sys
import tempfile
import unittest
from unittest.mock import patch, MagicMock

# Ensure the repository root is on sys.path so `app`, `features`, etc. import.
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

os.environ.setdefault("DB_PATH", "")
os.environ["TURSO_DATABASE_URL"] = ""
os.environ["TURSO_AUTH_TOKEN"] = ""
os.environ["PASSWORD_LOGIN"] = "1"
os.environ["SEARCH_ENABLED"] = "0"
os.environ["SESSION_SECRET"] = "test-secret-key-for-testing-only-12345678"
os.environ["PER_DAY"] = "100000"
os.environ["GLOBAL_PER_DAY"] = "1000000"
os.environ["USER_PER_DAY"] = "100000"
os.environ["PER_MINUTE"] = "10000"
os.environ["AI_BASE_URL"] = "https://example.com/v1"
os.environ["AI_MODEL"] = "test-model"
os.environ["AI_API_KEY"] = "test-key"
os.environ["ADMIN_EMAIL"] = "admin@test.example"
os.environ["GOOGLE_CLIENT_ID"] = "test-client-id"
os.environ["GOOGLE_CLIENT_SECRET"] = "test-client-secret"
os.environ["GOOGLE_REDIRECT_URI"] = "http://localhost/auth/google/callback"

# Import after env vars are set so the app reads test configuration.
import app  # noqa: E402


class AIraTestCase(unittest.TestCase):
    """Base test case with a fresh temp DB and Flask test client per test."""

    def setUp(self):
        # Fresh temp SQLite database for each test.
        self._db_fd, self._db_path = tempfile.mkstemp(suffix=".db")
        os.environ["DB_PATH"] = self._db_path
        os.environ["TURSO_DATABASE_URL"] = ""
        os.environ["TURSO_AUTH_TOKEN"] = ""

        # Force the app to re-read config and rebuild its CFG/db path.
        app.CFG.read()
        app._ready.clear()
        app._salt_cache.clear()
        app._turso.clear()

        # Mock slow scrypt password hashing for fast tests (production uses real scrypt).
        self._hash_patch = patch.object(app, "hash_password", side_effect=lambda p: "test$" + hashlib.sha256(p.encode()).hexdigest())
        self._check_patch = patch.object(app, "check_password", side_effect=lambda pw, stored: stored == "test$" + hashlib.sha256(pw.encode()).hexdigest())
        self._hash_patch.start()
        self._check_patch.start()

        # Initialize the DB schema
        with app.app.app_context():
            app.init_db()

        self.client = app.app.test_client()
        self.app = app.app

    def tearDown(self):
        # Stop the hashing mocks.
        self._check_patch.stop()
        self._hash_patch.stop()

        # Clean up the temp database file.
        try:
            os.close(self._db_fd)
        except OSError:
            pass
        try:
            os.unlink(self._db_path)
        except OSError:
            pass
        # Reset module state so the next test starts clean.
        app._ready.clear()
        app._salt_cache.clear()
        app._turso.clear()

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _mock_ai_stream(self, text="This is a mocked AI response."):
        """Patch app.stream_ai to yield a fixed response.

        Returns the patcher so the caller can start/stop it as needed.
        """
        def fake_stream(messages, system=None, model=None, max_tokens=None,
                        temperature=0.7):
            yield text
        return patch.object(app, "stream_ai", side_effect=fake_stream)

    def _mock_ai_response(self, text="Mocked AI answer."):
        """Returns a patcher for stream_ai that yields one chunk of text."""
        return self._mock_ai_stream(text)

    def _login(self, email="user@test.example", password="password123"):
        """Register and log in a user, returning (user_id, email)."""
        self.client.post(
            "/api/signup",
            json={"email": email, "password": password},
            content_type="application/json",
        )
        resp = self.client.post(
            "/api/login",
            json={"email": email, "password": password},
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 200, f"login failed: {resp.get_json()}")
        me = self.client.get("/api/me")
        self.assertEqual(me.status_code, 200)
        data = me.get_json()
        return data, resp

    def _auth_headers(self):
        """Return cookie header from a logged-in client (test_client handles cookies automatically)."""
        return {}

    def _assert_json_ok(self, resp, status_code=200):
        self.assertEqual(resp.status_code, status_code)
        data = resp.get_json()
        self.assertIsNotNone(data, f"Expected JSON body, got {resp.data!r}")
        return data
