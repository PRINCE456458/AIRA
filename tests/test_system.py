"""Basic system tests for AIRA."""
import unittest
from tests.test_base import AIraTestCase


class TestSystem(AIraTestCase):
    """Test system-level endpoints."""

    def test_health_check(self):
        """The /health endpoint should return ok."""
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertTrue(data.get("ok"))

    def test_index_page(self):
        """The root endpoint should return the index page."""
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    unittest.main()
