"""Model Hub tests use synthetic catalog and inference responses only."""
import json
import unittest
from unittest.mock import MagicMock, patch
import tempfile
import app as A
from aira_core import model_hub, chat_context
from aira_core.contracts import AIError, OPENROUTER_ENDPOINT

FREE = "qwen/qwen3-32b:free"
PAID = "openai/gpt-4o"

def row(mid, prices=None):
    return {"id":mid,"name":mid,"pricing":prices if prices is not None else {"prompt":"0","completion":"0","request":"0"},
            "architecture":{"input_modalities":["text"],"output_modalities":["text"]},"supported_parameters":["max_tokens"]}

def cat_response(rows):
    r=MagicMock(status_code=200)
    r.__enter__.return_value=r
    r.iter_content.return_value=[json.dumps({"data":rows}).encode()]
    return r

def inference():
    r=MagicMock(status_code=200,headers={"Content-Type":"text/event-stream"})
    r.iter_content.return_value=[b'data: {"model":"qwen/qwen3-32b","choices":[{"delta":{"content":"Fixture selected model"},"finish_reason":"stop"}]}\n']
    return r


class ModelHubTests(unittest.TestCase):
    def test_preview_alias_requires_separate_production_opt_in(self):
        env = {"AIRA_API_OPENROUTER": "fixture-alias", "VERCEL_ENV": "preview"}
        self.assertFalse(model_hub.ModelHub.load(env).configured())
        env["AIRA_MODEL_HUB_ENABLED"] = "1"
        self.assertEqual(model_hub.ModelHub.load(env).key, "fixture-alias")
        for target in ("production", "development", ""):
            self.assertFalse(model_hub.ModelHub.load({**env, "VERCEL_ENV": target}).configured())
        self.assertEqual(model_hub.ModelHub.load({**env, "VERCEL_ENV": "production", "AIRA_MODEL_HUB_PRODUCTION_ALIAS_ENABLED": "1"}).key, "fixture-alias")
        self.assertEqual(model_hub.ModelHub.load({**env, "AIRA_OPENROUTER_API_KEY": "fixture-primary"}).key, "fixture-primary")

    def test_selected_model_metadata_and_context_budget(self):
        raw=row(FREE)
        raw.update(context_length=10000,top_provider={"context_length":8000,"max_completion_tokens":1200},reasoning={"supported_efforts":["low","high","invalid"]},supported_parameters=["max_tokens","reasoning"])
        metadata=model_hub.parse_catalog({"data":[raw]})[FREE]
        self.assertEqual(metadata["context_length"],8000)
        self.assertEqual(metadata["max_completion_tokens"],1200)
        self.assertEqual(metadata["reasoning_efforts"],["low","high"])
        last={"role":"user","content":"  नमस्ते 😀\n"*100}
        turns=[{"role":"user","content":"a"*5000},{"role":"assistant","content":"b"*5000},last]
        filtered,output,removed=chat_context.plan("Instructions",turns,2048,metadata)
        self.assertEqual(removed,2);self.assertEqual(filtered,[last]);self.assertEqual(output,1200)
        self.assertEqual(len(turns),3)
        with self.assertRaises(AIError):
            chat_context.plan("Instructions",turns,2048,metadata,keep_last=3)
        with self.assertRaises(AIError):
            chat_context.plan("Instructions",[{"role":"user","content":"😀"*4000}],2048,metadata)
        turn=A.TurnRequest("Instruction",[last],output,.2,"high",supported_parameters=tuple(metadata["supported_parameters"]),reasoning_efforts=tuple(metadata["reasoning_efforts"]))
        from aira_core.contracts import OpenRouterFreeV1
        payload=OpenRouterFreeV1().encode(turn, FREE)
        self.assertNotIn("temperature",payload)
        self.assertEqual(payload["reasoning"],{"effort":"high","exclude":True})
        self.assertEqual(payload["messages"][-1]["content"],last["content"])

    def test_paid_and_unverified_catalog_entries_never_enable(self):
        cases=[row(FREE),row(PAID,{"prompt":"0.00001","completion":"0"}),
               row("test/bad:free",{"prompt":"0","completion":"1"}),row("test/unknown:free",{"prompt":"0"}),
               row("openrouter/free"),row("test/fee:free",{"prompt":"0","completion":"0","request":"0.01"})]
        rows=model_hub.parse_catalog({"data":cases})
        self.assertEqual([mid for mid,r in rows.items() if r["enabled"]],[FREE])
        hub=model_hub.ModelHub("fixture-key",get=MagicMock(return_value=cat_response(cases)))
        options=hub.options()
        self.assertTrue(any(o["id"]==FREE and o["enabled"] for o in options))
        self.assertTrue(any(o["id"]==PAID and not o["enabled"] for o in options))
        self.assertTrue(any("Planner" in o["label"] and not o["enabled"] for o in options))
        for mid in (PAID,"test/bad:free","openrouter/free","https://evil.invalid/a","test/unknown:free",None):
            with self.subTest(mid=mid),self.assertRaises(AIError):
                hub.engine(mid,log=lambda *a,**k:None)
        self.assertNotIn("fixture-key",json.dumps(options))
        hub.get.assert_called_once()
        self.assertEqual(hub.get.call_args.args[0],model_hub.CATALOG_URL)
        self.assertIs(hub.get.call_args.kwargs["allow_redirects"],False)

    def test_inference_cannot_silently_return_a_different_model(self):
        hub=model_hub.ModelHub("fixture-key",get=MagicMock(return_value=cat_response([row(FREE)])))
        eng=hub.engine(FREE,log=lambda *a,**k:None)
        for reported in ("another/model",None):
            res=inference()
            data={"choices":[{"delta":{"content":"wrong model"},"finish_reason":"stop"}]}
            if reported is not None:data["model"]=reported
            res.iter_content.return_value=[("data: "+json.dumps(data)+"\n").encode()]
            with patch.object(A.requests,"post",return_value=res) as post, self.assertRaises(AIError):
                list(eng.stream(A.TurnRequest("System",[{"role":"user","content":"hello"}],100,.2)))
            post.assert_called_once()

    def test_sanitized_usage_and_content_refusal(self):
        from aira_core.contracts import CompletionRefused
        hub=model_hub.ModelHub("fixture-key",get=MagicMock(return_value=cat_response([row(FREE)])))
        engine=hub.engine(FREE,log=lambda *a,**kw:None)
        resp=inference()
        resp.iter_content.return_value=[b'data: {"model":"qwen/qwen3-32b","usage":{"prompt_tokens":12,"completion_tokens":2,"total_tokens":14,"private":"ignore"},"choices":[{"delta":{"content":"Hello"},"finish_reason":"stop"}]}\n']
        trace={}
        with patch.object(A.requests,"post",return_value=resp):
            self.assertEqual("".join(engine.stream(A.TurnRequest("System",[{"role":"user","content":"hello"}],100,.2),trace)),"Hello")
        self.assertEqual(trace["provider_usage"],{"prompt_tokens":12,"completion_tokens":2,"total_tokens":14})
        resp=inference()
        resp.iter_content.return_value=[b'data: {"model":"qwen/qwen3-32b","choices":[{"delta":{},"finish_reason":"content_filter"}]}\n']
        trace={}
        with patch.object(A.requests,"post",return_value=resp),self.assertRaises(CompletionRefused):
            list(engine.stream(A.TurnRequest("System",[{"role":"user","content":"hello"}],100,.2),trace))
        self.assertEqual(trace["outcome"],"refused")

    def test_catalog_failure_does_not_reuse_stale_price(self):
        clock=MagicMock(return_value=1)
        hub=model_hub.ModelHub("fixture-key",get=MagicMock(side_effect=[cat_response([row(FREE)]),OSError()]),clock=clock)
        self.assertTrue(hub.engine(FREE,log=lambda *a,**k:None))
        clock.return_value=80
        with self.assertRaises(AIError):hub.engine(FREE,log=lambda *a,**k:None)
        with self.assertRaises(AIError):hub.engine(FREE,log=lambda *a,**k:None)

    def test_selected_chat_uses_only_fixed_free_provider_and_auth(self):
        temp=tempfile.TemporaryDirectory();self.addCleanup(temp.cleanup)
        hub=model_hub.ModelHub("fixture-key",get=MagicMock(return_value=cat_response([row(FREE),row(PAID)])))
        with patch.multiple(A.CFG,db_path=temp.name+"/test.db",turso_url="",turso_token="",model_hub=hub), patch.object(A,"_ready",[]):
            A.ensure_db()
            with A.db() as c:
                c.execute("INSERT INTO users(id,email) VALUES(1,'hub@example.invalid')")
                c.execute("INSERT INTO sessions VALUES(?,?,?)",(A.token_hash("hub-token"),1,99999999999))
            client=A.app.test_client()
            headers={"Authorization":"Bearer hub-token","X-Aira-Owner":"1"}
            data={"hub_model":FREE,"messages":[{"role":"user","content":"Hello selected model"}],"temporary":True}
            with patch.object(A.requests,"post",return_value=inference()) as post:
                self.assertEqual(client.get("/api/model-hub").status_code,401)
                self.assertEqual(client.post("/api/chat",json=data).status_code,401)
                catalog=client.get("/api/model-hub",headers=headers)
                self.assertEqual(catalog.status_code,200)
                self.assertNotIn("fixture-key",catalog.get_data(as_text=True))
                for bad in ({**data,"hub_model":PAID},{**data,"hub_model":"https://evil.invalid/api"},
                            {**data,"endpoint":"https://evil.invalid"},{**data,"numeric_tools":True}):
                    self.assertEqual(client.post("/api/chat",headers=headers,json=bad).status_code,400)
                self.assertEqual(client.post("/api/chat",headers={**headers,"X-Aira-Owner":"2"},json=data).status_code,409)
                post.assert_not_called()
                result=client.post("/api/chat",headers=headers,json=data)
                self.assertEqual(result.status_code,200)
                self.assertEqual(result.headers["X-AIRA-Selected-Model"],FREE)
                self.assertIn("Fixture selected model",result.get_data(as_text=True))
                post.assert_called_once()
                self.assertEqual(post.call_args.args[0],OPENROUTER_ENDPOINT)
                payload=post.call_args.kwargs["json"]
                self.assertEqual(payload["model"],FREE)
                self.assertEqual(payload["provider"]["max_price"],{"prompt":0,"completion":0,"request":0})
                self.assertFalse(payload["provider"]["allow_fallbacks"])
                self.assertNotIn("models",payload)
                self.assertNotIn("plugins",payload)
                self.assertFalse(post.call_args.kwargs["allow_redirects"])
                self.assertEqual(post.call_args.kwargs["headers"]["Authorization"],"Bearer fixture-key")
