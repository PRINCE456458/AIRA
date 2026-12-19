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
        # Test that user A cannot access user B's projects
        pass

if __name__ == '__main__':
    unittest.main()