"""Guard the core HTTP route/method contract against accidental removal."""
from tests.test_base import AIraTestCase


class TestRouteContract(AIraTestCase):
    def test_core_routes_keep_their_methods(self):
        expected = {
            "/": {"GET"},
            "/health": {"GET"},
            "/api/signup": {"POST"},
            "/api/login": {"POST"},
            "/api/logout": {"POST"},
            "/api/me": {"GET"},
            "/api/chat": {"POST"},
            "/api/chats": {"GET"},
            "/api/projects": {"GET", "POST"},
            "/api/write": {"POST"},
            "/api/research": {"POST"},
            "/api/docs": {"GET", "POST"},
            "/api/image": {"POST"},
            "/api/tasks": {"GET", "POST", "DELETE"},
            "/api/study-plan": {"POST"},
            "/api/expenses": {"GET", "POST"},
            "/api/memories": {"GET", "POST"},
            "/api/settings": {"GET", "PUT"},
            "/api/export": {"GET"},
        }

        actual = {}
        for rule in self.app.url_map.iter_rules():
            actual.setdefault(rule.rule, set()).update(
                method for method in rule.methods
                if method not in {"HEAD", "OPTIONS"}
            )

        for path, methods in expected.items():
            with self.subTest(path=path):
                self.assertIn(path, actual, f"Missing route: {path}")
                self.assertTrue(
                    methods.issubset(actual[path]),
                    f"{path} expected methods {sorted(methods)}, got {sorted(actual[path])}",
                )
