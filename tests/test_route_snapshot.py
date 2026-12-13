"""Regression guard for the existing Flask URL map.

This manifest records every route path and its HTTP methods on the
aira/premium-dark-redesign baseline. New routes are allowed; an existing
(path, methods) pair may not silently disappear or lose a method.
"""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as aira


def _route(path, method):
    """Mirror Flask's automatic HEAD and OPTIONS methods for GET rules."""
    methods = {method, "OPTIONS"}
    if method == "GET":
        methods.add("HEAD")
    return path, tuple(sorted(methods))


# Snapshot captured from the application's registered routes and blueprints
# before Phase 1 changes. Paths use Flask's rule syntax.
ROUTE_SNAPSHOT = {
    # app.py
    _route("/api/chat", "POST"),
    _route("/api/builder/check", "POST"),
    _route("/api/autoheal/report", "POST"),
    _route("/api/autoheal/overview", "GET"),
    _route("/api/auth/protection", "GET"),
    _route("/api/security/status", "GET"),
    _route("/api/signup", "POST"),
    _route("/api/login", "POST"),
    _route("/api/phone/send", "POST"),
    _route("/api/phone/verify", "POST"),
    _route("/api/logout-all", "POST"),
    _route("/api/logout", "POST"),
    _route("/api/me", "GET"),
    _route("/api/delete-account", "POST"),
    _route("/api/workspace-sync", "GET"),
    _route("/api/workspace-sync/<tool>", "GET"),
    _route("/api/workspace-sync/<tool>", "PUT"),
    _route("/api/chats", "GET"),
    _route("/api/chats/<chat_id>", "GET"),
    _route("/api/chats/<chat_id>", "PUT"),
    _route("/api/chats/<chat_id>/organize", "PATCH"),
    _route("/api/chats/<chat_id>/title", "PATCH"),
    _route("/api/chats/<chat_id>", "DELETE"),
    _route("/api/projects", "GET"),
    _route("/api/projects", "POST"),
    _route("/api/projects/<project_id>", "GET"),
    _route("/api/projects/<project_id>", "PATCH"),
    _route("/api/projects/<project_id>", "DELETE"),
    _route("/api/chats/<chat_id>", "PATCH"),
    _route("/service-worker.js", "GET"),
    _route("/api/preview", "POST"),
    _route("/preview/<preview_id>", "GET"),
    _route("/api/feedback", "POST"),
    _route("/api/message-feedback", "POST"),
    _route("/api/admin/feedback", "GET"),
    _route("/admin", "GET"),
    _route("/api/usage", "GET"),
    _route("/api/config", "GET"),
    _route("/", "GET"),
    _route("/workspace", "GET"),
    _route("/app", "GET"),
    _route("/<path:tool_path>", "GET"),
    _route("/welcome", "GET"),
    _route("/login", "GET"),
    _route("/privacy", "GET"),
    _route("/status", "GET"),
    _route("/health", "GET"),

    # features.py
    _route("/api/workflows", "POST"),
    _route("/api/workflows/<workflow_id>", "DELETE"),
    _route("/api/workflows", "GET"),
    _route("/api/workflows/<workflow_id>", "GET"),
    _route("/api/workflows/<workflow_id>", "PATCH"),
    _route("/api/workflow-stage", "POST"),
    _route("/api/workflow-verify", "POST"),
    _route("/api/write", "POST"),
    _route("/api/research", "POST"),
    _route("/api/docs", "GET"),
    _route("/api/docs", "POST"),
    _route("/api/docs/<doc_id>", "GET"),
    _route("/api/docs/<doc_id>", "DELETE"),
    _route("/api/docs/<doc_id>/ask", "POST"),
    _route("/api/make-file", "POST"),
    _route("/api/items", "GET"),
    _route("/api/items", "POST"),
    _route("/api/items/<item_id>", "GET"),
    _route("/api/items/<item_id>", "DELETE"),
    _route("/api/items/<item_id>/image", "GET"),
    _route("/api/image", "POST"),
    _route("/api/tasks", "GET"),
    _route("/api/tasks", "POST"),
    _route("/api/tasks/<task_id>", "PATCH"),
    _route("/api/tasks/<task_id>", "DELETE"),
    _route("/api/tasks", "DELETE"),
    _route("/api/study-plan", "POST"),
    _route("/api/calendar/events", "GET"),
    _route("/api/calendar/events", "POST"),
    _route("/api/calendar/events/<event_id>", "PATCH"),
    _route("/api/calendar/events/<event_id>", "DELETE"),
    _route("/api/opportunities", "GET"),
    _route("/api/opportunities", "POST"),
    _route("/api/opportunities/<opportunity_id>", "PATCH"),
    _route("/api/opportunities/<opportunity_id>", "DELETE"),
    _route("/api/opportunities.csv", "GET"),
    _route("/api/expenses", "GET"),
    _route("/api/expenses", "POST"),
    _route("/api/expenses/<expense_id>", "DELETE"),
    _route("/api/expenses.csv", "GET"),
    _route("/api/memories", "GET"),
    _route("/api/memories", "POST"),
    _route("/api/memories/<memory_id>", "DELETE"),
    _route("/api/settings", "GET"),
    _route("/api/settings", "PUT"),
    _route("/api/chat-search", "GET"),
    _route("/api/export", "GET"),
    _route("/api/pro-interest", "POST"),

    # team_workspace.py blueprint
    _route("/api/team/projects", "GET"),
    _route("/api/team/projects/<project_id>", "GET"),
    _route("/api/team/projects/<project_id>/invite", "POST"),
    _route("/api/team/invites/accept", "POST"),
    _route("/api/team/projects/<project_id>/tasks", "POST"),
    _route("/api/team/tasks/<int:task_id>", "PATCH"),
    _route("/api/team/tasks/<int:task_id>", "DELETE"),
    _route("/api/team/projects/<project_id>/members/<int:member_id>", "DELETE"),

    # auth_google.py, site_publisher.py and site_workspace.py
    _route("/auth/google", "GET"),
    _route("/auth/google/callback", "GET"),
    _route("/api/builder/publish", "POST"),
    _route("/api/builder/workspaces", "POST"),
    _route("/api/builder/workspaces/<workspace_id>", "GET"),
    _route("/api/builder/workspaces/<workspace_id>", "PUT"),

    # Flask's built-in static-file route
    _route("/static/<path:filename>", "GET"),
}


class RouteSnapshotTests(unittest.TestCase):
    def test_every_existing_route_and_method_is_still_registered(self):
        current = {
            (rule.rule, tuple(sorted(rule.methods)))
            for rule in aira.app.url_map.iter_rules()
        }
        missing = sorted(ROUTE_SNAPSHOT - current)

        self.assertFalse(
            missing,
            "Existing Flask routes or methods disappeared:\n"
            + "\n".join(f"{path} {', '.join(methods)}" for path, methods in missing),
        )


if __name__ == "__main__":
    unittest.main()
