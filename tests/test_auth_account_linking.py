"""Regression tests for safe Google and phone account separation."""
import sqlite3
import unittest
from unittest.mock import patch
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira
import auth_google


class GooglePhoneAccountLinkingTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript("""
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE,
                pw TEXT,
                created TEXT,
                google_sub TEXT,
                custom_name INTEGER NOT NULL DEFAULT 0, name TEXT,
                picture TEXT,
                last_login TEXT,
                email_verified INTEGER DEFAULT 0,
                phone TEXT,
                phone_verified INTEGER DEFAULT 0
            );
            CREATE TABLE sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER,
                expires REAL
            );
        """)
        self.claims = {
            "sub": "google-subject-owner",
            "email": "owner@example.test",
            "email_verified": True,
            "name": "Verified Owner",
            "picture": "https://example.test/avatar.png",
        }
        self.addCleanup(self.conn.close)

    def add_phone_account(self):
        cursor = self.conn.execute(
            """INSERT INTO users
               (email, pw, created, name, email_verified, phone, phone_verified)
               VALUES (?, '', '2026-01-01', 'Phone user', 0, ?, 1)""",
            ("owner@example.test", "+919876543210"),
        )
        user_id = cursor.lastrowid
        self.conn.execute(
            "INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)",
            ("existing-phone-session", user_id, 9999999999),
        )
        return user_id

    def test_google_identity_does_not_take_over_unverified_phone_account(self):
        phone_user_id = self.add_phone_account()

        google_user_id = auth_google.save_google_user(self.conn, self.claims)

        self.assertNotEqual(google_user_id, phone_user_id)
        phone_user = self.conn.execute(
            "SELECT email, google_sub, phone, phone_verified, email_verified FROM users WHERE id = ?",
            (phone_user_id,),
        ).fetchone()
        google_user = self.conn.execute(
            "SELECT email, google_sub, phone, phone_verified, email_verified FROM users WHERE id = ?",
            (google_user_id,),
        ).fetchone()

        self.assertEqual(phone_user[0], f"phone-account-{phone_user_id}@accounts.aira.invalid")
        self.assertIsNone(phone_user[1])
        self.assertEqual(phone_user[2], "+919876543210")
        self.assertEqual(phone_user[3], 1)
        self.assertEqual(phone_user[4], 0)

        self.assertEqual(google_user[0], "owner@example.test")
        self.assertEqual(google_user[1], "google-subject-owner")
        self.assertIsNone(google_user[2])
        self.assertEqual(google_user[3], 0)
        self.assertEqual(google_user[4], 1)

        session = self.conn.execute(
            "SELECT user_id FROM sessions WHERE token = ?",
            ("existing-phone-session",),
        ).fetchone()
        self.assertEqual(session[0], phone_user_id)

    def test_unverified_email_with_phone_is_not_auto_linked_even_if_phone_flag_is_false(self):
        cursor = self.conn.execute(
            """INSERT INTO users
               (email, pw, created, name, email_verified, phone, phone_verified)
               VALUES (?, 'existing-password-hash', '2026-01-01', 'Phone user', 0, ?, 0)""",
            ("owner@example.test", "+919876543210"),
        )
        phone_user_id = cursor.lastrowid
        self.conn.execute(
            "INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)",
            ("unverified-phone-session", phone_user_id, 9999999999),
        )

        google_user_id = auth_google.save_google_user(self.conn, self.claims)

        self.assertNotEqual(google_user_id, phone_user_id)
        phone_user = self.conn.execute(
            "SELECT email, google_sub, pw, phone, phone_verified, email_verified FROM users WHERE id = ?",
            (phone_user_id,),
        ).fetchone()
        self.assertEqual(
            phone_user,
            (
                f"phone-account-{phone_user_id}@accounts.aira.invalid",
                None,
                "existing-password-hash",
                "+919876543210",
                0,
                0,
            ),
        )
        google_user = self.conn.execute(
            "SELECT email, google_sub, email_verified FROM users WHERE id = ?",
            (google_user_id,),
        ).fetchone()
        self.assertEqual(google_user, ("owner@example.test", "google-subject-owner", 1))
        session = self.conn.execute(
            "SELECT user_id FROM sessions WHERE token = ?",
            ("unverified-phone-session",),
        ).fetchone()
        self.assertEqual(session[0], phone_user_id)

    def test_verified_google_owner_can_still_link_legacy_password_account(self):
        cursor = self.conn.execute(
            """INSERT INTO users
               (email, pw, created, name, email_verified, phone_verified)
               VALUES (?, 'legacy-password-hash', '2026-01-01', 'Legacy user', 0, 0)""",
            ("owner@example.test",),
        )
        legacy_user_id = cursor.lastrowid
        self.conn.execute(
            "INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)",
            ("legacy-session", legacy_user_id, 9999999999),
        )

        linked_id = auth_google.save_google_user(self.conn, self.claims)

        self.assertEqual(linked_id, legacy_user_id)
        row = self.conn.execute(
            "SELECT google_sub, pw, email_verified, phone, phone_verified FROM users WHERE id = ?",
            (legacy_user_id,),
        ).fetchone()
        self.assertEqual(row, ("google-subject-owner", "", 1, None, 0))
        self.assertIsNone(self.conn.execute(
            "SELECT token FROM sessions WHERE token = ?", ("legacy-session",)
        ).fetchone())

    def test_existing_google_identity_keeps_its_account(self):
        cursor = self.conn.execute(
            """INSERT INTO users
               (email, pw, created, google_sub, name, email_verified)
               VALUES (?, '', '2026-01-01', ?, 'Existing Google user', 1)""",
            ("old-address@example.test", "google-subject-owner"),
        )
        user_id = cursor.lastrowid

        result_id = auth_google.save_google_user(self.conn, self.claims)

        self.assertEqual(result_id, user_id)
        row = self.conn.execute(
            "SELECT email, google_sub, email_verified FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        self.assertEqual(row, ("owner@example.test", "google-subject-owner", 1))

    def test_email_already_bound_to_another_google_identity_is_rejected(self):
        self.conn.execute(
            """INSERT INTO users
               (email, pw, created, google_sub, email_verified)
               VALUES (?, '', '2026-01-01', ?, 1)""",
            ("owner@example.test", "different-google-subject"),
        )

        with self.assertRaises(auth_google.AuthError) as caught:
            auth_google.save_google_user(self.conn, self.claims)

        self.assertEqual(caught.exception.code, "conflict")
        row = self.conn.execute(
            "SELECT google_sub FROM users WHERE email = ?",
            ("owner@example.test",),
        ).fetchone()
        self.assertEqual(row[0], "different-google-subject")

    def test_reserved_unverified_phone_email_is_never_sent_a_login_notice(self):
        self.conn.execute("INSERT INTO users(id,email) VALUES(17,'phone-account-17@accounts.aira.invalid')")
        for statement in aira.billing.SCHEMA:
            self.conn.execute(statement)
        self.conn.execute("INSERT INTO email_log(event,user_id,status) VALUES('login-17',17,'queued')")
        with patch.dict(aira.os.environ,RESEND_API_KEY="fixture",AIRA_EMAIL_FROM="test@example.org"), patch.object(aira,"db",return_value=self.conn),patch.object(aira.requests, "post") as post:
            result = aira.billing.deliver(aira,"login-17",17,"Sign-in","Fixture")
        self.assertFalse(result)
        post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
