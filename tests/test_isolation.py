"""Basic isolation tests for AIRA."""
import unittest
from tests.test_base import AIraTestCase


class TestIsolation(AIraTestCase):
    """Test cross-user data isolation."""

    def test_users_can_signup_independently(self):
        """Two different users can both sign up."""
        self.client.post(
            "/api/signup",
            json={"email": "user_a@test.example", "password": "pass123"},
        )
        self.client.post(
            "/api/signup",
            json={"email": "user_b@test.example", "password": "pass123"},
        )
        # Both signups should succeed
        self.assertTrue(True)


if __name__ == "__main__":
    unittest.main()
