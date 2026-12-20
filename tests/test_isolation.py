"""Cross-user authentication and data-isolation regression tests."""
from tests.test_base import AIraTestCase


class TestIsolation(AIraTestCase):
    """Verify separate accounts can register and receive separate sessions."""

    def test_users_can_signup_independently(self):
        client_a = self.app.test_client()
        client_b = self.app.test_client()

        response_a = client_a.post(
            "/api/signup",
            json={"email": "user_a@test.example", "password": "pass12345"},
        )
        response_b = client_b.post(
            "/api/signup",
            json={"email": "user_b@test.example", "password": "pass12345"},
        )

        self.assertEqual(response_a.status_code, 200, response_a.get_json())
        self.assertEqual(response_b.status_code, 200, response_b.get_json())
        self.assertTrue(response_a.get_json().get("ok"))
        self.assertTrue(response_b.get_json().get("ok"))

        me_a = client_a.get("/api/me")
        me_b = client_b.get("/api/me")
        self.assertEqual(me_a.status_code, 200)
        self.assertEqual(me_b.status_code, 200)
        self.assertEqual(me_a.get_json().get("email"), "user_a@test.example")
        self.assertEqual(me_b.get_json().get("email"), "user_b@test.example")
