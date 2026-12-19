import unittest
from tests.test_base import AIraTestCase

class TestProjects(AIraTestCase):
    def test_project_crud(self):
        self._login()
        project_data = {
            'name': 'Test Project',
            'instructions': 'A project for testing'
        }
        response = self.client.post('/api/projects', json=project_data)
        self.assertIn(response.status_code, [200, 201])

    def test_project_isolation(self):
        # User 1 creates a project
        self._login("user1@example.com", "password123")
        res1 = self.client.post("/api/projects", json={"name": "User 1 Secret Project", "instructions": "Private"})
        self.assertIn(res1.status_code, [200, 201])
        p_id = res1.get_json().get("project", {}).get("id")
        self.assertTrue(p_id)

        # User 2 logs in and should not see User 1's project in GET /api/projects
        self._login("user2@example.com", "password123")
        res2 = self.client.get("/api/projects")
        self.assertEqual(res2.status_code, 200)
        user2_projects = res2.get_json().get("projects", [])
        project_ids = [p["id"] for p in user2_projects]
        self.assertNotIn(p_id, project_ids)

if __name__ == '__main__':
    unittest.main()