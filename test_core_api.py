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
        prefix="Create a detailed code example. "
        marker="END-OF-LONG-BRIEF"
        question=prefix+("requirements "*4000)[:50000-len(prefix)-len(marker)]+marker
        self.assertEqual(len(question),50000)
        answer="complete code line\n" * 1500
        with patch.object(A.CFG,"max_chars",50000):
            res=self.send(messages=[{"role":"user","content":question}],answer_size="coding")
            self.assertEqual(res.status_code,200)
            res.get_data()
            self.assertEqual(self.server.calls[-1][2]["messages"][-1]["content"],question.strip())
            rejected=self.send(messages=[{"role":"user","content":"x"*50001}])
            self.assertEqual(rejected.status_code,400)
            saved=self.client.put("/api/chats/0123456789abcdef",headers=self.auth,json={"messages":[{"role":"user","content":question},{"role":"assistant","content":answer}],"title":"Long code"})
            self.assertEqual(saved.status_code,200)
            loaded=self.client.get("/api/chats/0123456789abcdef",headers=self.auth)
            self.assertEqual(loaded.json["messages"][1]["content"],answer)

    def test_exact_multilingual_text_lengths_provider_and_storage(self):
        seed="  Hindi हिंदी Gujarati ગુજરાતી 👋\n    def f():\n        return 42\n"
        for idx, length in enumerate((2001, 12000, 40000, 50000)):
            question=(seed*((length//len(seed))+1))[:length-3]+" \n "
            self.assertEqual(len(question),length)
            with self.subTest(length=length), patch.object(A.CFG,"max_chars",50000):
                reply=self.send(messages=[{"role":"user","content":question}],answer_size="coding")
                self.assertEqual(reply.status_code,200)
                reply.get_data()
                self.assertEqual(self.server.calls[-1][2]["messages"][-1]["content"],question)
                cid="abcdef%010x"%idx
                saved=self.client.put("/api/chats/"+cid,headers=self.auth,json={"messages":[{"role":"user","content":question}],"title":"Exact prompt"})
                self.assertEqual(saved.status_code,200)
                self.assertEqual(self.client.get("/api/chats/"+cid,headers=self.auth).json["messages"][0]["content"],question)

    def test_one_lakh_exact_unicode_prompt_and_save(self):
        seed="  Hindi हिंदी Gujarati ગુજરાતી 👋\n"
        marker="FINAL-ONE-LAKH-नमस्ते"
        question=(seed*((100000//len(seed))+1))[:100000-len(marker)]+marker
        self.assertEqual(len(question),100000)
        with patch.object(A.CFG,"max_chars",100000):
            res=self.send(messages=[{"role":"user","content":question}],thinking="deep")
            self.assertEqual(res.status_code,200);res.get_data()
            self.assertEqual(self.server.calls[-1][2]["messages"][-1]["content"],question)
            rejected=self.send(messages=[{"role":"user","content":question+"x"}])
            self.assertEqual(rejected.status_code,400)
            self.assertEqual(len(self.server.calls),1)
            cid="0123456789abcdef"
            saved=self.client.put("/api/chats/"+cid,headers=self.auth,json={"messages":[{"role":"user","content":question}]})
            self.assertEqual(saved.status_code,200)
            self.assertEqual(self.client.get("/api/chats/"+cid,headers=self.auth).json["messages"][0]["content"],question)

    def test_storage_rejects_oversized_history_without_overwriting_saved_chat(self):
        cid="0123456789abcdef"
        first={"role":"user","content":"Keep me"}
        self.assertEqual(self.client.put("/api/chats/"+cid,headers=self.auth,json={"messages":[first]}).status_code,200)
        bad=self.client.put("/api/chats/"+cid,headers=self.auth,json={"messages":[first]*201})
        self.assertEqual(bad.status_code,400)
        self.assertEqual(self.client.get("/api/chats/"+cid,headers=self.auth).json["messages"],[first])
        answer={"role":"assistant","content":"new reply","versions":["  old reply\n"*3000]}
        saved=self.client.put("/api/chats/"+cid,headers=self.auth,json={"messages":[first,answer]})
        self.assertEqual(saved.status_code,200)
        self.assertEqual(self.client.get("/api/chats/"+cid,headers=self.auth).json["messages"][1]["versions"],answer["versions"])

    def test_all_feature_read_routes_auth_and_page_navigation(self):
        public=["/api/auth/protection","/api/config","/api/me","/api/usage"]
        private=["/api/agents","/api/ai/activity","/api/billing","/api/calendar/events?from=2026-12-01&to=2026-12-31","/api/chat-search","/api/chats","/api/docs","/api/expenses","/api/expenses.csv","/api/items","/api/library/chats","/api/memories","/api/onboarding","/api/opportunities","/api/opportunities.csv","/api/pages","/api/personal","/api/projects","/api/security/devices","/api/security/status","/api/settings","/api/spaces","/api/study/topics","/api/tasks","/api/team/projects","/api/tracker","/api/workflows","/api/workspace-sync"]
        for path in public:
            self.assertEqual(self.client.get(path).status_code,200,path)
        for path in private:
            self.assertEqual(self.client.get(path).status_code,401,path)
            self.assertEqual(self.client.get(path,headers=self.auth).status_code,200,path)
        for path in ("/api/autoheal/overview","/api/templates"):
            self.assertEqual(self.client.get(path).status_code,401,path)
            self.assertEqual(self.client.get(path,headers=self.auth).status_code,403,path)
        for path in set(["/","/login","/spaces","/tracker","/coming-soon","/experience","/features"]+["/"+x for x in A.TOOL_ROUTES]):
            allowed=(200,302,503) if path=="/coming-soon" else (200,302)
            self.assertIn(self.client.get(path).status_code,allowed,path)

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

    def test_preview_database_requires_separate_host_and_token(self):
        env={**self.env(),"TURSO_DATABASE_URL":"libsql://prod-example.turso.io","TURSO_AUTH_TOKEN":"fixture-prod",
             "AIRA_PREVIEW_DB_ENABLED":"1","AIRA_PREVIEW_TURSO_URL":"libsql://preview-example.turso.io",
             "AIRA_PREVIEW_TURSO_TOKEN":"fixture-preview"}
        self.assertEqual(A.isolated_preview_db(env),("libsql://preview-example.turso.io","fixture-preview"))
        self.assertEqual(A.isolated_preview_db({**env,"VERCEL_ENV":"production"}),("",""))
        self.assertEqual(A.isolated_preview_db({**env,"VERCEL_GIT_COMMIT_REF":"main"}),("",""))
        self.assertEqual(A.isolated_preview_db({**env,"AIRA_PREVIEW_DB_ENABLED":"0"}),("",""))
        for changed in ({"AIRA_PREVIEW_TURSO_URL":"https://prod-example.turso.io/"},
                        {"AIRA_PREVIEW_TURSO_TOKEN":"fixture-prod"},
                        {"AIRA_PREVIEW_TURSO_URL":"https://prod-example.turso.io.evil.invalid"},
                        {"AIRA_PREVIEW_TURSO_URL":"https://user:pass@preview-example.turso.io"},
                        {"TURSO_DATABASE_URL":""},{"AIRA_PREVIEW_TURSO_TOKEN":""}):
            with self.assertRaises(RuntimeError):
                A.isolated_preview_db({**env,**changed})

    def test_fresh_only_preview_requires_no_production_credentials(self):
        env={**self.env(),"AIRA_PREVIEW_DB_ENABLED":"1","AIRA_PREVIEW_DB_FRESH_ONLY":"1",
             "AIRA_PREVIEW_TURSO_URL":"libsql://preview-fresh.turso.io","AIRA_PREVIEW_TURSO_TOKEN":"fixture-preview"}
        env.pop("TURSO_DATABASE_URL",None);env.pop("TURSO_AUTH_TOKEN",None)
        self.assertEqual(A.isolated_preview_db(env),("libsql://preview-fresh.turso.io","fixture-preview"))
        with patch.dict(os.environ,env,clear=True):
            cfg=A.Config();cfg.read()
            self.assertTrue(cfg.preview_db_fresh_only)
            self.assertIsNone(cfg.preview_db_error)
        for extra in ({"TURSO_DATABASE_URL":"libsql://prod-fixture.turso.io"},
                      {"TURSO_AUTH_TOKEN":"fixture-prod"}):
            with self.assertRaises(A.PreviewDatabaseConfigurationError) as caught:
                A.isolated_preview_db({**env,**extra})
            self.assertEqual(caught.exception.reason,"fresh_preview_production_credentials_present")
        for extra in ({"AIRA_PREVIEW_TURSO_URL":"https://example.invalid"},
                      {"AIRA_PREVIEW_TURSO_TOKEN":""}):
            with self.assertRaises(A.PreviewDatabaseConfigurationError):
                A.isolated_preview_db({**env,**extra})
        self.assertEqual(A.isolated_preview_db({**env,"VERCEL_ENV":"production"}),("",""))
        self.assertEqual(A.isolated_preview_db({**env,"VERCEL_GIT_COMMIT_REF":"main"}),("",""))
        with self.assertRaises(A.PreviewDatabaseConfigurationError) as caught:
            A.isolated_preview_db({**env,"AIRA_PREVIEW_DB_FRESH_ONLY":"0"})
        self.assertEqual(caught.exception.reason,"production_url_missing_or_invalid")

    def test_invalid_preview_config_returns_controlled_503_without_database_access(self):
        env={**self.env(), "VERCEL_URL":"preview-example.vercel.app",
             "TURSO_DATABASE_URL":"libsql://prod-example.turso.io", "TURSO_AUTH_TOKEN":"fixture-prod",
             "AIRA_PREVIEW_DB_ENABLED":"1", "AIRA_PREVIEW_TURSO_URL":"libsql://preview-example.turso.io",
             "AIRA_PREVIEW_TURSO_TOKEN":"fixture-prod"}
        base="https://preview-example.vercel.app"
        with patch.dict(os.environ,env,clear=True), patch.object(A.diag,"log") as log:
            cfg=A.Config()
            cfg.read()
            self.assertEqual(cfg.preview_db_error,"preview_and_production_token_match")
            self.assertFalse(cfg.turso_url or cfg.turso_token)
            self.assertNotIn("fixture-prod",str(log.call_args_list))
            with patch.object(A,"CFG",cfg), patch.object(A,"store") as store, patch.object(A,"init_db") as init:
                client=A.app.test_client()
                self.assertEqual(client.get("/",base_url=base).status_code,200)
                for route in ("/health","/chat","/spaces","/api/config","/api/chat","/api/login","/api/projects"):
                    with self.subTest(route=route):
                        response=client.get(route,base_url=base)
                        self.assertEqual(response.status_code,503)
                        self.assertIn("no-store",response.headers["Cache-Control"])
                        self.assertNotIn("fixture-prod",response.get_data(as_text=True))
                response=client.post("/api/login",base_url=base,headers={"Origin":base},
                                     json={"email":"demo@example.invalid","password":"fixture-password"})
                self.assertEqual(response.status_code,503)
                self.assertEqual(response.json["category"],"preview_database_configuration")
                with self.assertRaises(A.PreviewDatabaseConfigurationError): A.db()
                store.assert_not_called()
                init.assert_not_called()
            self.assertNotIn("fixture-prod",str(log.call_args_list))

    def test_preview_config_diagnostics_are_specific_and_secret_free(self):
        env={**self.env(),"TURSO_DATABASE_URL":"libsql://prod-example.turso.io","TURSO_AUTH_TOKEN":"fixture-prod",
             "AIRA_PREVIEW_DB_ENABLED":"1","AIRA_PREVIEW_TURSO_URL":"libsql://preview-example.turso.io",
             "AIRA_PREVIEW_TURSO_TOKEN":"fixture-preview"}
        changes=[
            ({"AIRA_PREVIEW_TURSO_URL":"https://example.invalid/studio"},"preview_url_missing_or_invalid"),
            ({"TURSO_DATABASE_URL":""},"production_url_missing_or_invalid"),
            ({"AIRA_PREVIEW_TURSO_URL":"https://prod-example.turso.io/"},"preview_and_production_host_match"),
            ({"AIRA_PREVIEW_TURSO_TOKEN":""},"preview_token_missing"),
            ({"TURSO_AUTH_TOKEN":""},"production_token_missing"),
            ({"AIRA_PREVIEW_TURSO_TOKEN":"fixture-prod"},"preview_and_production_token_match"),
        ]
        for overrides,reason in changes:
            with self.subTest(reason=reason), self.assertRaises(A.PreviewDatabaseConfigurationError) as caught:
                A.isolated_preview_db({**env,**overrides})
            self.assertEqual(caught.exception.reason,reason)
            self.assertNotIn("fixture-prod",str(caught.exception))
            self.assertNotIn("fixture-preview",str(caught.exception))
        with patch.dict(os.environ,env,clear=True):
            cfg=A.Config();cfg.read()
            self.assertIsNone(cfg.preview_db_error)
            self.assertEqual(cfg.turso_url,env["AIRA_PREVIEW_TURSO_URL"])
            self.assertEqual(A.diag.redact("fixture-preview"),"***")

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

    def test_groq_empty_completion_recovers_once_without_exposing_reasoning(self):
        cfg=Settings.groq_preview(self.env())
        def frame(payload):
            r=Mock(status_code=200,headers={"Content-Type":"text/event-stream"})
            r.iter_content.return_value=[b"".join(("data: "+json.dumps(item)+"\n\n").encode() for item in payload)+b"data: [DONE]\n\n"]
            return r
        empty=frame([dict(choices=[dict(delta={"reasoning":"secret reasoning","content":"  "})]),dict(choices=[dict(delta={},finish_reason="stop")])])
        success=frame([dict(choices=[dict(delta={"content":"Here is the complete answer."},finish_reason="stop")])])
        post=Mock(side_effect=[empty,success]);log=Mock();trace={}
        prompt="Build an accessible website with requirements. "+"Details. "*600
        turn=TurnRequest("system",[{"role":"user","content":prompt}],8192,.2,"high",True)
        result="".join(Engine(cfg,post=post,log=log).stream(turn,trace))
        self.assertEqual(result,"Here is the complete answer.")
        self.assertEqual(post.call_count,2)
        self.assertEqual(post.call_args.kwargs["json"]["messages"][-1]["content"],prompt)
        self.assertEqual(post.call_args.kwargs["json"]["reasoning_effort"],"low")
        self.assertEqual(post.call_args.kwargs["json"]["max_completion_tokens"],4096)
        self.assertTrue(trace["empty_reply_retry"])
        self.assertNotIn("secret reasoning",str(log.mock_calls))
        no_retry=Mock(return_value=empty)
        with self.assertRaisesRegex(AIError,"no visible answer"):
            "".join(Engine(cfg,post=no_retry,log=log).stream(TurnRequest("system",turn.messages,1600,.2,"low")))
        self.assertEqual(no_retry.call_count,1)

    def test_groq_partial_completion_never_retries(self):
        cfg=Settings.groq_preview(self.env())
        response=Mock(status_code=200,headers={"Content-Type":"text/event-stream"})
        response.iter_content.return_value=[b'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":"length"}]}\n\n']
        post=Mock(return_value=response);received=[]
        with self.assertRaises(AIError):
            for part in Engine(cfg,post=post,log=Mock()).stream(TurnRequest("system",[{"role":"user","content":"Hello"}],8192,.2,"high",True)):
                received.append(part)
        self.assertEqual(received,["partial"])
        self.assertEqual(post.call_count,1)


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
