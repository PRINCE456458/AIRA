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

    def test_users_cannot_read_each_others_projects_or_chats(self):
        client_a = self.app.test_client()
        client_b = self.app.test_client()

        for client, email in ((client_a, "owner@test.example"), (client_b, "other@test.example")):
            response = client.post(
                "/api/signup",
                json={"email": email, "password": "pass12345"},
            )
            self.assertEqual(response.status_code, 200, response.get_json())

        project_response = client_a.post("/api/projects", json={"name": "Private project"})
        self.assertEqual(project_response.status_code, 201, project_response.get_json())
        project_id = project_response.get_json()["project"]["id"]

        self.assertEqual(client_a.get("/api/projects").get_json()["projects"][0]["id"], project_id)
        self.assertEqual(client_b.get("/api/projects").get_json()["projects"], [])
        self.assertEqual(client_b.get(f"/api/projects/{project_id}").status_code, 404)

        chat_id = "a1b2c3d4"
        chat_response = client_a.put(
            f"/api/chats/{chat_id}",
            json={
                "title": "Private chat",
                "mode": "aira",
                "project_id": project_id,
                "messages": [{"role": "user", "content": "private conversation"}],
            },
        )
        self.assertEqual(chat_response.status_code, 200, chat_response.get_json())
        self.assertEqual(client_b.get("/api/chats").get_json()["chats"], [])
        self.assertEqual(client_b.get(f"/api/chats/{chat_id}").status_code, 404)
