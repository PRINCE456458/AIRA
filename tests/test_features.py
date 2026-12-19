"""Basic feature tests for AIRA."""
import unittest
from tests.test_base import AIraTestCase


class TestFeatures(AIraTestCase):
    """Test various feature endpoints."""

    def test_write_endpoint(self):
        """The /api/write endpoint should respond."""
        self._login("user@example.com", "password123")
        response = self.client.post(
            "/api/write",
            json={"topic": "test"},
        )
        self.assertIn(response.status_code, [200, 400, 401])

    def test_tasks_endpoint(self):
        """The /api/tasks endpoint should respond."""
        self._login("user@example.com", "password123")
        response = self.client.get("/api/tasks")
        self.assertIn(response.status_code, [200, 401])

    def test_expenses_endpoint(self):
        """The /api/expenses endpoint should respond."""
        self._login("user@example.com", "password123")
        response = self.client.get("/api/expenses")
        self.assertIn(response.status_code, [200, 401])


if __name__ == "__main__":
    unittest.main()
