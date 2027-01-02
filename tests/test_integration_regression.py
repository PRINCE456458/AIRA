"""Offline integration tests for AIRA's connected feature modules.

The suite exercises Flask routes and account boundaries with an in-memory SQLite database.
Google, image providers and Vercel are never contacted.
"""
import base64
import json
import os
import re
import sqlite3
import sys
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from flask import Flask
import app as aira
import auth_google
import features
import site_publisher
import team_workspace


class WorkflowIntegrationTests(unittest.TestCase):
    USER = (71, "workflow@example.test")

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        features.create_tables(self.conn)
        self.client = aira.app.test_client()
        aira.app.config.update(TESTING=True)
        self.patches = [
            patch.object(aira, "ensure_db"),
            patch.object(aira, "db", return_value=self.conn),
            patch.object(aira, "login_needed", return_value=(self.USER, None)),
            patch.object(aira, "too_many", return_value=False),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.conn.close)

    def test_workflow_plan_is_validated_persisted_and_listed(self):
        plan = {
            "stages": [
                {"name": "Research", "tool": "search", "task": "Collect reliable evidence"},
                {"name": "Draft", "tool": "writing", "task": "Create a clear final report"},
            ]
        }
        with patch.object(features, "ai_text", return_value=(json.dumps(plan), None)) as ai:
            response = self.client.post("/api/workflows", json={
                "goal": "Prepare a project research report",
                "context": "Use reliable sources",
            })

        self.assertEqual(response.status_code, 201)
        created = response.get_json()
        self.assertEqual(created["status"], "awaiting approval")
        self.assertEqual([stage["tool"] for stage in created["stages"]], ["research", "writing"])
        self.assertEqual(created["stages"][1]["depends_on"], [0])
        ai.assert_called_once()

        listed = self.client.get("/api/workflows").get_json()["workflows"]
        self.assertEqual(len(listed), 1)
        fetched = self.client.get("/api/workflows/" + created["id"]).get_json()
        self.assertEqual(fetched["goal"], "Prepare a project research report")

    def test_workflow_update_persists_approval_and_stage_output(self):
        plan = {"stages": [
            {"name": "Build", "tool": "builder", "task": "Create a prototype",
             "status": "pending", "output": "", "depends_on": []}
        ]}
        with self.conn:
            self.conn.execute(
                "INSERT INTO workflows VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                ("a" * 16, self.USER[0], "Prototype", "Build a prototype",
                 json.dumps(plan["stages"]), "awaiting approval", 1, 1),
            )
        response = self.client.patch("/api/workflows/" + "a" * 16, json={
            "status": "approved", "stage_index": 0, "stage_status": "completed",
            "output": "Prototype specification saved.",
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["status"], "approved")
        self.assertEqual(response.get_json()["stages"][0]["status"], "completed")
        self.assertEqual(
            self.client.get("/api/workflows/" + "a" * 16).get_json()["stages"][0]["output"],
            "Prototype specification saved.",
        )

    def test_workflow_rejects_invalid_plan_without_saving(self):
        with patch.object(features, "ai_text", return_value=('{"stages":[]}', None)):
            response = self.client.post("/api/workflows", json={"goal": "Make a project plan"})
        self.assertEqual(response.status_code, 502)
        self.assertEqual(self.client.get("/api/workflows").get_json()["workflows"], [])

    def test_workflow_stage_rejects_unsupported_tool_before_ai_call(self):
        with patch.object(features, "ai_text") as ai:
            response = self.client.post("/api/workflow-stage", json={
                "tool": "shell", "goal": "Build a safe project", "task": "Run arbitrary commands"
            })
        self.assertEqual(response.status_code, 400)
        ai.assert_not_called()

    def test_workflow_builder_stage_saves_the_specialist_output(self):
        output = "A complete responsive prototype specification with layout, navigation and accessible controls."
        with patch.object(features, "ai_text", return_value=(output, None)) as ai:
            response = self.client.post("/api/workflow-stage", json={
                "tool": "builder", "goal": "Create a portfolio website",
                "task": "Design the responsive homepage",
            })
        self.assertEqual(response.status_code, 200)
        payload = response.get_json()
        self.assertEqual(payload["tool"], "builder")
        self.assertEqual(payload["output"], output)
        item = self.conn.execute("SELECT kind, body FROM items WHERE id = ?", (payload["id"],)).fetchone()
        self.assertEqual(item[0], "note")
        self.assertEqual(item[1], output)
        ai.assert_called_once()

    def test_workflow_verification_requires_structured_review_json(self):
        review = {
            "verdict": "revise", "summary": "A test is still missing.",
            "issues": ["No executable test evidence"],
            "unsupported_claims": [], "limitations": ["Run the project tests"],
        }
        with patch.object(features, "ai_text", return_value=(json.dumps(review), None)):
            response = self.client.post("/api/workflow-verify", json={
                "goal": "Create and verify a website",
                "task": "Provide an implementation and test evidence",
                "output": "The implementation plan is complete, but tests have not been run.",
            })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["review"]["verdict"], "revise")
        self.assertIn("does not execute code", response.get_json()["disclaimer"])

    def test_workflow_verification_fails_closed_on_invalid_model_json(self):
        with patch.object(features, "ai_text", return_value=("not json", None)):
            response = self.client.post("/api/workflow-verify", json={
                "goal": "Create and verify a website",
                "task": "Review implementation quality",
                "output": "A sufficiently long result for the reviewer to inspect.",
            })
        self.assertEqual(response.status_code, 502)


class TeamWorkspaceIntegrationTests(unittest.TestCase):
    OWNER = (1, "owner@example.test")
    MEMBER = (2, "member@example.test")

    def setUp(self):
        self.app = Flask("aira-team-integration-tests")
        self.app.config.update(TESTING=True)
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript("""
            CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
            CREATE TABLE projects (id TEXT PRIMARY KEY, user_id INTEGER, name TEXT,
                                   instructions TEXT, created REAL, updated REAL);
            CREATE TABLE team_members (project_id TEXT, user_id INTEGER, role TEXT, added REAL,
                                       PRIMARY KEY (project_id, user_id));
            CREATE TABLE team_invites (token_hash TEXT PRIMARY KEY, project_id TEXT,
                                       created_by INTEGER, created REAL, expires REAL,
                                       used_by INTEGER, used REAL);
            CREATE TABLE team_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT,
                                     created_by INTEGER, assigned_to INTEGER, title TEXT,
                                     priority TEXT, status TEXT, due_date TEXT,
                                     created REAL, updated REAL);
        """)
        self.conn.executemany("INSERT INTO users (id, name) VALUES (?, ?)", [
            (1, "Owner"), (2, "Member"), (3, "Outside user"),
        ])
        self.conn.execute(
            "INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)",
            ("a" * 16, 1, "AIRA Test Project", "Project instructions", 1, 1),
        )
        aira.tracker.migrate(self.conn,aira.add_columns,aira.batch)
        self.conn.commit()
        self.active_user = self.OWNER

        @contextmanager
        def db():
            yield self.conn

        def login_needed():
            return self.active_user, None

        team_workspace.register(
            self.app, db, login_needed, lambda *_args: False, re.compile(r"^[a-f0-9]{16}$")
        )
        self.client = self.app.test_client()
        self.addCleanup(self.conn.close)

    def test_owner_invite_member_and_reject_invite_reuse(self):
        created = self.client.post("/api/team/projects/" + "a" * 16 + "/invite", json={})
        self.assertEqual(created.status_code, 201)
        token = created.get_json()["invite_token"]
        self.assertNotIn(token, self.conn.execute(
            "SELECT token_hash FROM team_invites"
        ).fetchone()[0])

        self.active_user = self.MEMBER
        accepted = self.client.post("/api/team/invites/accept", json={"token": token})
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(accepted.get_json()["project_id"], "a" * 16)

        reused = self.client.post("/api/team/invites/accept", json={"token": token})
        self.assertEqual(reused.status_code, 410)
        project = self.client.get("/api/team/projects/" + "a" * 16).get_json()
        self.assertEqual(project["project"]["role"], "editor")
        self.assertEqual(len(project["members"]), 2)

    def test_only_project_owner_can_create_invites(self):
        self.conn.execute(
            "INSERT INTO team_members VALUES (?, ?, 'editor', 1)", ("a" * 16, 2)
        )
        self.conn.commit()
        self.active_user = self.MEMBER
        response = self.client.post("/api/team/projects/" + "a" * 16 + "/invite", json={})
        self.assertEqual(response.status_code, 403)

    def test_team_member_can_create_and_update_task_for_member(self):
        self.conn.execute(
            "INSERT INTO team_members VALUES (?, ?, 'editor', 1)", ("a" * 16, 2)
        )
        self.conn.commit()
        self.active_user = self.MEMBER
        created = self.client.post("/api/team/projects/" + "a" * 16 + "/tasks", json={
            "title": "Prepare sprint notes", "priority": "High",
            "due_date": "2026-12-20", "assigned_to": 1,
        })
        self.assertEqual(created.status_code, 201)
        task_id = created.get_json()["task_id"]

        invalid = self.client.patch(f"/api/team/tasks/{task_id}", json={"status": "Unknown"})
        self.assertEqual(invalid.status_code, 400)
        updated = self.client.patch(f"/api/team/tasks/{task_id}", json={"status": "Completed"})
        self.assertEqual(updated.status_code, 200)
        row = self.conn.execute("SELECT status FROM team_tasks WHERE id = ?", (task_id,)).fetchone()
        self.assertEqual(row[0], "Completed")

    def test_team_task_cannot_be_assigned_to_non_member(self):
        self.active_user = self.OWNER
        response = self.client.post("/api/team/projects/" + "a" * 16 + "/tasks", json={
            "title": "Restricted assignment", "assigned_to": 999,
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn("belong to this workspace", response.get_json()["error"])

    def test_non_member_cannot_read_or_modify_project_tasks(self):
        self.active_user = (3, "outside@example.test")
        response = self.client.get("/api/team/projects/" + "a" * 16)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.client.post(
            "/api/team/projects/" + "a" * 16 + "/tasks", json={"title": "No access"}
        ).status_code, 404)


class GoogleOAuthIntegrationTests(unittest.TestCase):
    def test_state_cookie_round_trip_and_tampering_protection(self):
        with patch.dict(os.environ, {"SESSION_SECRET": "offline-test-session-secret-123"}):
            cookie = auth_google.make_state_cookie("state-a", "nonce-b", "verifier-c")
            self.assertEqual(auth_google.read_state_cookie(cookie)["s"], "state-a")
            self.assertIsNone(auth_google.read_state_cookie(cookie + "tampered"))

    def test_state_cookie_expires_after_allowed_window(self):
        with patch.dict(os.environ, {"SESSION_SECRET": "offline-test-session-secret-123"}):
            with patch.object(auth_google.time, "time", return_value=1000):
                cookie = auth_google.make_state_cookie("state-a", "nonce-b", "verifier-c")
            with patch.object(auth_google.time, "time", return_value=1000 + auth_google.STATE_SECONDS + 1):
                self.assertIsNone(auth_google.read_state_cookie(cookie))

    def test_id_token_rejects_non_rs256_algorithm_before_key_lookup(self):
        head = auth_google.b64e(json.dumps({"alg": "none", "kid": "not-used"}).encode())
        body = auth_google.b64e(json.dumps({"sub": "offline-user"}).encode())
        with self.assertRaises(auth_google.AuthError) as caught:
            auth_google.verify_id_token(head + "." + body + ".", "expected-nonce", now=1000)
        self.assertEqual(caught.exception.code, "token")

    def test_google_login_start_generates_pkce_and_secure_state_cookie(self):
        env = {
            "GOOGLE_CLIENT_ID": "offline-client-id",
            "GOOGLE_REDIRECT_URI": "https://aira.example.test/auth/google/callback",
            "SESSION_SECRET": "offline-test-session-secret-123",
        }
        with patch.object(aira, "ensure_db"), \
             patch.object(auth_google, "enabled", return_value=True), \
             patch.object(aira, "too_many", return_value=False), \
             patch.object(aira, "who_is", return_value="offline-visitor"), \
             patch.dict(os.environ, env, clear=False):
            response = aira.app.test_client().get("/auth/google")

        self.assertEqual(response.status_code, 302)
        location = urlsplit(response.headers["Location"])
        query = parse_qs(location.query)
        self.assertEqual(query["code_challenge_method"], ["S256"])
        self.assertIn("code_challenge", query)
        cookie = response.headers.get("Set-Cookie", "")
        self.assertIn("aira_oauth=", cookie)
        self.assertIn("HttpOnly", cookie)
        self.assertIn("Secure", cookie)

    def test_google_login_fails_closed_when_not_configured(self):
        with patch.object(aira, "ensure_db"), patch.object(auth_google, "enabled", return_value=False):
            response = aira.app.test_client().get("/auth/google")
        self.assertEqual(response.status_code, 302)
        self.assertIn("/login?auth_error=not_configured", response.headers["Location"])
        self.assertEqual(response.headers.get("Cache-Control"), "no-store, max-age=0")


class ImageStudioIntegrationTests(unittest.TestCase):
    USER = (73, "image@example.test")
    ENV = {
        "CLOUDFLARE_ACCOUNT_ID": "",
        "CLOUDFLARE_API_TOKEN": "",
        "CLOUDFLARE_IMAGE_MODEL": "@cf/black-forest-labs/flux-1-schnell",
        "IMAGE_API_BASE_URL": "https://image-provider.example/v1",
        "IMAGE_MODEL": "offline-image-model",
        "IMAGE_API_KEY": "offline-test-key",
        "IMAGE_SIZE": "",
    }

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        features.create_tables(self.conn)
        self.patches = [
            patch.object(aira, "ensure_db"),
            patch.object(aira, "db", return_value=self.conn),
            patch.object(aira, "login_needed", return_value=(self.USER, None)),
            patch.object(aira, "reserve", return_value=(True, "", 9)),
            patch.object(aira, "refund"),
            patch.dict(os.environ, self.ENV, clear=False),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.client = aira.app.test_client()
        aira.app.config.update(TESTING=True)
        self.addCleanup(self.conn.close)

    def test_image_studio_returns_clear_error_when_provider_not_configured(self):
        with patch.dict(os.environ, {"IMAGE_API_BASE_URL": "", "IMAGE_MODEL": ""}), \
             patch.object(features.requests, "post") as post:
            response = self.client.post("/api/image", json={"prompt": "A purple landscape"})
        self.assertEqual(response.status_code, 503)
        post.assert_not_called()

    def test_image_studio_validates_prompt_before_reserving_quota(self):
        with patch.object(aira, "reserve") as reserve, patch.object(features.requests, "post") as post:
            response = self.client.post("/api/image", json={"prompt": "  "})
        self.assertEqual(response.status_code, 400)
        reserve.assert_not_called()
        post.assert_not_called()

    def test_image_provider_failure_refunds_user_quota(self):
        class ProviderFailure:
            status_code = 403
            text = "offline test failure"

        with patch.object(features.requests, "post", return_value=ProviderFailure()), \
             patch.object(aira, "refund") as refund:
            response = self.client.post("/api/image", json={"prompt": "A purple landscape"})

        self.assertEqual(response.status_code, 502)
        refund.assert_called_once_with("img:u73", count_global=False)

    def test_image_provider_success_returns_saved_image_without_live_network(self):
        image_bytes = b"\x89PNG\r\n\x1a\n" + b"offline-test-image"
        encoded = base64.b64encode(image_bytes).decode("ascii")

        class ProviderSuccess:
            status_code = 200
            def json(self):
                return {"data": [{"b64_json": encoded}]}

        with patch.object(features.requests, "post", return_value=ProviderSuccess()) as post:
            response = self.client.post("/api/image", json={"prompt": "A purple landscape"})

        self.assertEqual(response.status_code, 200)
        result = response.get_json()
        self.assertEqual(result["prompt"], "A purple landscape")
        self.assertTrue(result["id"])
        post.assert_called_once()
        self.assertEqual(post.call_args.kwargs["json"]["response_format"], "b64_json")
        saved = self.conn.execute("SELECT kind, title FROM items WHERE id = ?", (result["id"],)).fetchone()
        self.assertEqual(saved, ("image", "A purple landscape"))


    def test_exact_reviewed_prompt_and_official_gpt_image_contract(self):
        encoded = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaPgPAAIDAYAkYfWXAAAAAElFTkSuQmCC"
        response_fixture = Mock(status_code=200)
        response_fixture.json.return_value = {"data":[{"b64_json": encoded}]}
        prompt = 'Poster\nExact text: "AIRA  Study"'
        with patch.dict(os.environ, {"IMAGE_API_BASE_URL":"https://api.openai.com/v1", "IMAGE_MODEL":"gpt-image-2.6-flare"}), \
             patch.object(features.requests,"post",return_value=response_fixture) as post, \
             patch.object(features.requests,"get") as get:
            result=self.client.post("/api/image",json={"prompt":prompt})
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.json["prompt"],prompt)
        post.assert_called_once()
        self.assertEqual(post.call_args.args[0],"https://api.openai.com/v1/images/generations")
        self.assertEqual(post.call_args.kwargs["json"],{"model":"gpt-image-2.6-flare","prompt":prompt,"n":1})
        self.assertFalse(post.call_args.kwargs["allow_redirects"])
        get.assert_not_called()

    def test_official_image_never_fetches_provider_returned_url(self):
        response_fixture=Mock(status_code=200)
        response_fixture.json.return_value={"data":[{"url":"https://example.invalid/image"}]}
        with patch.dict(os.environ,{"IMAGE_API_BASE_URL":"https://api.openai.com/v1","IMAGE_MODEL":"gpt-image-2.6-flare"}), \
             patch.object(features.requests,"post",return_value=response_fixture) as post, \
             patch.object(features.requests,"get") as get, patch.object(aira,"refund") as refund:
            result=self.client.post("/api/image",json={"prompt":"Poster"})
        self.assertEqual(result.status_code,502)
        post.assert_called_once();get.assert_not_called();refund.assert_called_once_with("img:u73",count_global=False)

    def test_image_prompt_size_no_silent_truncation(self):
        with patch.object(aira,"reserve") as reserve,patch.object(features.requests,"post") as post:
            result=self.client.post("/api/image",json={"prompt":"x"*501})
        self.assertEqual(result.status_code,400)
        post.assert_not_called();reserve.assert_not_called()


class SitePublishingIntegrationTests(unittest.TestCase):
    USER = (75, "publisher@example.test")

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            "CREATE TABLE site_workspaces (id TEXT PRIMARY KEY, user_id INTEGER, title TEXT, files TEXT, created REAL, updated REAL)"
        )
        self.client = aira.app.test_client()
        aira.app.config.update(TESTING=True)
        self.patches = [
            patch.object(aira, "ensure_db"),
            patch.object(aira, "current_user", return_value=self.USER),
            patch.object(aira, "db", return_value=self.conn),
            patch.object(aira, "too_many", return_value=False),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.addCleanup(self.conn.close)

    def test_publisher_requires_server_side_vercel_token(self):
        with patch.dict(os.environ, {"VERCEL_TOKEN": "", "VERCEL_TEAM_ID": ""}, clear=False), \
             patch.object(site_publisher.requests, "post") as post:
            response = self.client.post("/api/builder/publish", json={"workspace_id": "a" * 20})
        self.assertEqual(response.status_code, 503)
        post.assert_not_called()

    def test_publisher_rejects_invalid_workspace_identifier_before_network(self):
        with patch.dict(os.environ, {"VERCEL_TOKEN": "offline-test-token"}, clear=False), \
             patch.object(site_publisher.requests, "post") as post:
            response = self.client.post("/api/builder/publish", json={"workspace_id": "../bad"})
        self.assertEqual(response.status_code, 400)
        post.assert_not_called()

    def test_publisher_blocks_invalid_saved_site_before_network(self):
        workspace_id = "b" * 20
        files = [
            {"path": "index.html", "content": "<html><body>Test</body></html>"},
            {"path": "styles.css", "content": "body { color: purple;"},
        ]
        self.conn.execute(
            "INSERT INTO site_workspaces VALUES (?, ?, ?, ?, ?, ?)",
            (workspace_id, self.USER[0], "Broken website", json.dumps(files), 1, 1),
        )
        self.conn.commit()
        with patch.dict(os.environ, {"VERCEL_TOKEN": "offline-test-token"}, clear=False), \
             patch.object(site_publisher.requests, "post") as post:
            response = self.client.post("/api/builder/publish", json={"workspace_id": workspace_id})
        self.assertEqual(response.status_code, 400)
        self.assertIn("Project checks found errors", response.get_json()["error"])
        post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
