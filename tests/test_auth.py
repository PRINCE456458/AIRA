"""Basic auth tests for AIRA with proper cookie handling."""
import unittest
from tests.test_base import AIraTestCase


class TestAuth(AIraTestCase):
    """Test authentication-related endpoints with proper cookie handling."""

    def test_signup_login_logout_flow(self):
        """Complete auth flow test."""
        # Sign up
        response = self.client.post(
            "/api/signup",
            json={"email": "test@example.com", "password": "securepassword123"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json().get("ok"))

        # Login - this should set cookies automatically
        response = self.client.post(
            "/api/login",
            json={"email": "test@example.com", "password": "securepassword123"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json().get("ok"))

        # Check that cookies are set
        self.assertIsNotNone(self.client.get_cookie("aira_session"))

        # Get user info
        response = self.client.get("/api/me")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data.get("email"), "test@example.com")

        # Logout
        response = self.client.post("/api/logout")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(self.client.get_cookie("aira_session"))

        # Verify logout
        response = self.client.get("/api/me")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.get_json().get("email"))

    def test_weak_password_rejected(self):
        """Signup with a weak password should return 400."""
        response = self.client.post(
            "/api/signup",
            json={"email": "test@example.com", "password": "weak"},
        )
        self.assertEqual(response.status_code, 400)

    def test_me_endpoint_after_login(self):
        """The /api/me endpoint should return user info after login."""
        # Register and login using the helper (sets cookies on test client)
        self._login("test@example.com", "securepassword123")
        response = self.client.get("/api/me")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertIn("email", data)

    def test_logout_endpoint(self):
        """The /api/logout endpoint should clear the session."""
        self._login("test@example.com", "securepassword123")
        response = self.client.post("/api/logout")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(self.client.get_cookie("aira_session"))


if __name__ == "__main__":
    unittest.main()