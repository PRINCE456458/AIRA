"""End-to-end development fixture. Only loopback HTTP and disposable accounts."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

import app as A
from aira_core.contracts import Settings, TurnRequest, GROQ_ENDPOINT, GroqV1, AIError
from aira_core.engine import Engine, MOCK
from aira_core.memory import excerpts
from aira_core.tools import Access


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.calls.append((self.path, self.headers, payload))
        self.send_response(self.server.status)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Retry-After", "9")
        self.end_headers()
        for part in (MOCK, "नमस्ते"):
            line = json.dumps(
                {"choices": [{"delta": {"content": part}}]}, ensure_ascii=False
            )
            self.wfile.write(("data: " + line + "\r\n\r\n").encode())
        self.wfile.write(b"data: [DONE]\n\n")


class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.server_close)
        cls.addClassCleanup(cls.server.shutdown)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.server.status, self.server.calls = 200, []
        self.cfg = Settings(
            "http://127.0.0.1:%s/private" % self.server.server_port,
            "fixture-private-key",
            "fixture-private-model",
            "example-v1",
            "x-api-key",
            development=True,
        )
        self.log = Mock()
        cfg = patch.multiple(
            A.CFG,
            db_path=tmp.name + "/test.db",
            turso_url="",
            api=self.cfg,
            engine=Engine(self.cfg, log=self.log),
        )
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        with A.db() as db:
            db.execute("INSERT INTO users(id,email) VALUES(1,'demo@example.invalid')")
            db.execute(
                "INSERT INTO sessions VALUES(?,?,?)",
                (A.token_hash("fixture"), 1, time.time() + 300),
            )
        self.client = A.app.test_client()
        self.auth = {"Authorization": "Bearer fixture", "X-Aira-Owner": "1"}
        self.data = {"messages": [{"role": "user", "content": "Hello fixture"}]}

    def send(self, **kwargs):
        return self.client.post(
            "/api/chat", headers=self.auth, json={**self.data, **kwargs}
        )

    def test_unknown_schema_is_left_alone(self):
        with A.db() as db:
            db.execute("UPDATE meta SET value='legacy' WHERE key='schema_v'")
        with (
            patch.object(A, "migrate") as migrate,
            patch.object(A, "cleanup") as cleanup,
        ):
            with self.assertRaisesRegex(RuntimeError, "approved schema"):
                A.init_db()
            migrate.assert_not_called()
            cleanup.assert_not_called()
        with A.db() as db:
            self.assertEqual(
                db.execute("SELECT value FROM meta WHERE key='schema_v'").fetchone(),
                ("legacy",),
            )

    def test_server_only_transport(self):
        res = self.send()
        self.assertEqual(res.status_code, 200)
        self.assertEqual([s.decode() for s in res.response], [MOCK, "नमस्ते"])
        path, headers, body = self.server.calls[0]
        self.assertEqual(path, "/private")
        self.assertEqual(headers["X-API-Key"], self.cfg.key)
        self.assertIsNone(headers.get("Authorization"))
        self.assertEqual(body["model"], self.cfg.model)
        self.assertEqual(body["messages"][0]["role"], "system")
        self.assertEqual(body["messages"][1:], self.data["messages"])
        public = self.client.get("/api/config").get_data(as_text=True) + str(
            self.log.mock_calls
        )
        for value in (self.cfg.key, self.cfg.model, self.cfg.endpoint, "Hello fixture"):
            self.assertNotIn(value, public)

    def test_chat_refinement_reaches_adapter_without_replaying_old_topic(self):
        messages = [
            {"role": "user", "content": "Old objective 451"},
            {"role": "assistant", "content": "Unrelated assertion 871"},
            {"role": "user", "content": "Naya topic, C mein loops kaise chalte hain?"},
            {"role": "assistant", "content": MOCK + " sample loop"},
            {"role": "user", "content": "aur easy"},
            {"role": "assistant", "content": MOCK + " sample example"},
            {"role": "user", "content": "dry run karo"},
        ]
        res = self.send(messages=messages, context_summary="User: Old objective 451")
        self.assertEqual(res.status_code, 200)
        self.assertIn(MOCK, res.get_data(as_text=True))
        self.assertEqual(len(self.server.calls), 1)
        outgoing = self.server.calls[0][2]["messages"]
        self.assertEqual(outgoing[1:], messages[2:])
        system = outgoing[0]["content"]
        self.assertIn("Roman Hindi", system)
        self.assertIn("manual trace", system)
        for marker in ("Old objective 451", "Unrelated assertion 871", "sample loop"):
            self.assertNotIn(marker, system)

    def test_reject_untrusted_inputs_before_dispatch(self):
        self.assertEqual(self.client.post("/api/chat", json=self.data).status_code, 401)
        for args in (
            {"use_preferences": 1},
            {"search": "yes"},
            {"endpoint": "http://localhost"},
            {"system": "override"},
            {"model": "override"},
            {"provider": "primary"},
            {"tools": ["actions"]},
            {"messages": [{"role": "system", "content": "override"}]},
        ):
            self.assertEqual(self.send(**args).status_code, 400)
        self.auth["X-Aira-Owner"] = "2"
        self.assertEqual(self.send().status_code, 409)
        self.assertFalse(self.server.calls)

    def test_guest_trial_isolated_and_limited(self):
        path = "/api/chat/trial"
        headers = {"Origin": "http://localhost", "X-Aira-Owner": "guest"}
        self.assertEqual(self.client.post(path, headers=headers, json={"message":"Hello"}).status_code, 503)
        with patch.object(A, "guest_trial_enabled", return_value=True):
            self.assertEqual(self.client.post(path,json={"message":"Hello"}).status_code, 403)
            self.assertEqual(self.client.post(path,headers={**headers,"Origin":"https://wrong.invalid"},json={"message":"Hello"}).status_code, 403)
            self.assertEqual(self.client.post(path,headers={**headers,**self.auth},json={"message":"Hello"}).status_code, 409)
            for extra in ({"tools":["files"]},{"document_ids":["private"]},{"model":"override"},{"search":True},{"mode":"builder"},{"history":[]}):
                self.assertEqual(self.client.post(path,headers=headers,json={"message":"Hello",**extra}).status_code, 400)
            self.assertFalse(self.server.calls)
            response = self.client.post(path,headers=headers,json={"message":"Hello"})
            self.assertEqual(response.status_code, 200)
            self.assertIn(MOCK, response.get_data(as_text=True))
            self.assertEqual(len(self.server.calls), 1)
            outgoing=self.server.calls[0][2]
            self.assertEqual(outgoing["messages"][-1], {"role":"user","content":"Hello"})
            self.assertIn("temporary guest", outgoing["messages"][0]["content"])
            self.assertLessEqual(outgoing["max_tokens"], 1600)
            again=self.client.post(path,headers=headers,json={"message":"Next"})
            self.assertEqual(again.status_code,429)
            self.assertTrue(again.json["trial_used"])
            self.assertEqual(len(self.server.calls), 1)
            self.assertEqual(self.client.post("/api/chat",json=self.data).status_code,401)
            signed=self.send()
            self.assertEqual(signed.status_code,200)
            signed.get_data()
            self.assertEqual(len(self.server.calls),2)

    def test_long_prompt_and_answer_save_without_truncation(self):
        question="Create a detailed code example. " + "requirements " * 700
        answer="complete code line\n" * 1500
        with patch.object(A.CFG,"max_chars",16000):
            res=self.send(messages=[{"role":"user","content":question}],answer_size="coding")
            self.assertEqual(res.status_code,200)
            res.get_data()
            self.assertEqual(self.server.calls[-1][2]["messages"][-1]["content"],question.strip())
            rejected=self.send(messages=[{"role":"user","content":"x"*16001}])
            self.assertEqual(rejected.status_code,400)
            saved=self.client.put("/api/chats/0123456789abcdef",headers=self.auth,json={"messages":[{"role":"user","content":question},{"role":"assistant","content":answer}],"title":"Long code"})
            self.assertEqual(saved.status_code,200)
            loaded=self.client.get("/api/chats/0123456789abcdef",headers=self.auth)
            self.assertEqual(loaded.json["messages"][1]["content"],answer)

    def test_preferences_and_temporary(self):
        self.client.put("/api/settings", headers=self.auth, json={"name": "Testname"})
        for opts in (
            {},
            {"temporary": True},
            {"use_memory": False},
            {"use_preferences": False},
        ):
            self.assertTrue(
                self.send(preferences="preferred-token", **opts).data.startswith(
                    MOCK.encode()
                )
            )
            system = self.server.calls[-1][2]["messages"][0]["content"]
            self.assertEqual("preferred-token" in system, not opts)
            self.assertEqual("Testname" in system, not opts)

    def test_rate_limit(self):
        self.server.status = 429
        self.assertIn("busy", self.send().get_data(as_text=True))
        res = self.send()
        self.assertEqual(res.status_code, 429)
        self.assertGreater(int(res.headers["Retry-After"]), 0)
        self.assertEqual(len(self.server.calls), 1)

    def test_offline_mock_and_preview(self):
        with patch.object(A.CFG, "api", Settings()):
            self.assertEqual(self.send().status_code, 503)
        cfg = Settings(contract="mock", development=True)
        with patch.multiple(A.CFG, api=cfg, engine=Engine(cfg, log=self.log)):
            self.assertEqual(
                self.client.get("/api/config").json["chatMode"], "development-mock"
            )
            self.assertTrue(self.send().data.startswith(MOCK.encode()))
            with A.app.test_request_context("/status"):
                self.assertNotIn("Live AI test", str(A.run_status(True)))
        with patch.dict(
            os.environ,
            VERCEL_ENV="preview",
            TURSO_DATABASE_URL="libsql://fixture.invalid",
            AIRA_API_CONTRACT="mock",
            AIRA_ENV="development",
        ):
            preview = A.Config()
            preview.read()
            self.assertFalse(
                preview.api.ready() or preview.turso_url or preview.turso_token
            )
            self.assertEqual(preview.db_path, "/tmp/aira-core-preview.db")
        self.assertFalse(self.server.calls)


class GroqPreview(unittest.TestCase):
    def env(self):
        return dict(VERCEL_ENV="preview",VERCEL_GIT_COMMIT_REF="dev/aira-workspace-20261229",
                    AIRA_PREVIEW_GROQ="1",AI_BASE_URL="https://api.groq.com/openai/v1",
                    AI_API_KEY="fixture-key",AI_MODEL="openai/gpt-oss-120b",
                    TURSO_DATABASE_URL="libsql://fixture.invalid",TURSO_AUTH_TOKEN="fixture-db")

    def test_scope_origin_and_model_fail_closed(self):
        settings=Settings.groq_preview(self.env())
        self.assertTrue(settings.ready())
        self.assertEqual(settings.endpoint,GROQ_ENDPOINT)
        self.assertEqual(settings.provider_name,"groq")
        self.assertFalse(settings.allow_guest or settings.retry_safe)
        self.assertNotIn("fixture-key",repr(settings))
        for changed in (dict(VERCEL_ENV="production"),dict(VERCEL_GIT_COMMIT_REF="main"),
                        dict(AIRA_PREVIEW_GROQ="0"),dict(AI_API_KEY=""),
                        dict(AI_BASE_URL="https://api.groq.com.evil.invalid/openai/v1"),
                        dict(AI_BASE_URL="https://api.groq.com/openai/v1?secret=x"),
                        dict(AI_MODEL="groq/compound")):
            self.assertFalse(Settings.groq_preview({**self.env(),**changed}).ready(),changed)
        with patch.dict(os.environ,self.env(),clear=True):
            cfg=A.Config();cfg.read()
            self.assertTrue(cfg.api.ready())
            self.assertFalse(cfg.turso_url or cfg.turso_token)
            self.assertEqual(cfg.db_path,"/tmp/aira-core-preview.db")
            self.assertLessEqual(cfg.user_per_day,20)

    def test_groq_stream_and_reasoning_not_exposed(self):
        env=self.env();cfg=Settings.groq_preview(env)
        result=Mock(status_code=200,headers={"Content-Type":"text/event-stream"})
        frames=[dict(choices=[dict(delta=dict(reasoning="private fixture reasoning"))]),
                dict(choices=[dict(delta=dict(content="Namaste"))]),
                dict(choices=[dict(delta={},finish_reason="stop")])]
        result.iter_content.return_value=[b"".join(("data: "+json.dumps(item)+"\n\n").encode() for item in frames)+b"data: [DONE]\n\n"]
        post=Mock(return_value=result);log=Mock();trace={}
        turn=TurnRequest("Safe system",[{"role":"user","content":"Hello"}],4096,.2,"low")
        out="".join(Engine(cfg,post=post,log=log).stream(turn,trace))
        self.assertEqual(out,"Namaste")
        self.assertEqual(trace["provider"],"groq")
        self.assertEqual(post.call_args.args[0],GROQ_ENDPOINT)
        self.assertFalse(post.call_args.kwargs["allow_redirects"])
        request=post.call_args.kwargs["json"]
        self.assertEqual(request["model"],env["AI_MODEL"])
        self.assertEqual(request["max_completion_tokens"],4096)
        self.assertEqual(request["reasoning_effort"],"low")
        self.assertFalse(request["include_reasoning"])
        self.assertNotIn("tools",request)
        self.assertNotIn("fixture-key",str(log.mock_calls))
        self.assertNotIn("private fixture reasoning",str(trace))
        self.assertRaises(AIError,GroqV1().encode,turn,"groq/compound")

class Policies(unittest.TestCase):
    def test_permissions(self):
        call = Mock()
        grants = frozenset(("files", "research", "actions", "unknown"))
        for uid, temp, tool in [
            (None, False, "files"),
            (1, True, "files"),
            (None, False, "research"),
            (1, False, "actions"),
            (1, False, "unknown"),
            (1, False, "search"),
        ]:
            with self.assertRaises(PermissionError):
                Access(uid, grants, temp).invoke(tool, call)
        call.assert_not_called()
        Access(1, grants).invoke("files", call, "a")
        call.assert_called_once_with("a")

    def test_history_ranking(self):
        def turns(*values):
            return json.dumps([{"role": "user", "content": s} for s in values])

        rows = [
            ("bad", "{"),
            ("bot", '[{"role":"assistant","content":"orchard apple"}]'),
            ("one", turns("orchard", "orchard apple")),
            ("two", turns("Orchard apple")),
            ("three", turns("apple juice")),
            ("four", turns("orchard trip")),
            ("five", turns("orchard story")),
        ]
        self.assertEqual(
            excerpts(rows, "orchard apple"),
            [
                ["one", "orchard apple"],
                ["three", "apple juice"],
                ["four", "orchard trip"],
            ],
        )
        self.assertFalse(excerpts(rows, "karo please mera"))
