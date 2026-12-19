"""Basic chat tests for AIRA with mocked AI responses."""
import unittest
from tests.test_base import AIraTestCase


class TestChat(AIraTestCase):
    """Test chat-related endpoints."""

    def test_chat_modes(self):
        """Valid chat modes should be accepted."""
        modes = ["aira", "study", "coder", "friend", "builder"]
        self.assertEqual(len(modes), 5)
        import app
        for mode in modes:
            self.assertIn(mode, app.MODES)

    def test_chat_endpoint_mocked(self):
        """Chat endpoint should work with a mocked AI response."""
        self._login("user@example.com", "password123")
        with self._mock_ai_response("This is a mocked AI response."):
            response = self.client.post(
                "/api/chat",
                json={"messages": [{"role": "user", "content": "Hello"}], "mode": "aira"},
            )
            self.assertEqual(response.status_code, 200)
            data = response.get_data(as_text=True)
            self.assertIn("mocked AI", data)


if __name__ == "__main__":
    unittest.main()