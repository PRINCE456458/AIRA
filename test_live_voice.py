"""Isolated native voice token contract: no Gemini calls or real credentials."""
import json
import os
import unittest
from unittest.mock import patch, Mock
import app as A
from aira_core import live_voice as L

class TokenResponse:
    def __init__(self,data,status=200):
        self.status_code=status
        self.raw=json.dumps(data).encode()
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def iter_content(self,n):yield self.raw

class LiveVoiceTests(unittest.TestCase):
    def setUp(self):
        self.client=A.app.test_client()
        self.env={"AIRA_LIVE_VOICE_ENABLED":"1","AIRA_LIVE_VOICE_FREE_PROJECT_CONFIRMED":"1",
                  "AIRA_LIVE_GEMINI_API_KEY":"fixture-live-secret","VERCEL_ENV":""}
    def post(self,**changes):
        return self.client.post("/api/dot/live/token",
            json={**{"consent":True,"voice":"Puck","language":"auto"},**changes},headers={"X-Aira-Owner":"7"})
    def test_disabled_and_signin(self):
        with patch.dict(os.environ,{**self.env,"AIRA_LIVE_VOICE_ENABLED":"0"}),patch.object(A,"current_user",return_value=(7,)),patch.object(L.requests,"post") as post:
            self.assertEqual(self.post().status_code,503)
            self.assertFalse(self.client.get("/api/config").json["features"]["dotLive"])
            post.assert_not_called()
        with patch.dict(os.environ,self.env),patch.object(A,"current_user",return_value=None):
            self.assertEqual(self.post().status_code,401)
    def test_token_exact_config_and_secret_not_exposed(self):
        with patch.dict(os.environ,self.env),patch.object(A,"current_user",return_value=(7,)),patch.object(A,"too_many",return_value=False),patch.object(L.requests,"post",return_value=TokenResponse({"name":"auth_tokens/fixture_token_123456"})) as post:
            r=self.post(language="hi");self.assertEqual(r.status_code,200,r.get_data(as_text=True))
            self.assertIn("no-store",r.headers["Cache-Control"])
            self.assertNotIn("fixture-live-secret",r.get_data(as_text=True))
            self.assertNotIn("fixture-live-secret",self.client.get("/api/config").get_data(as_text=True))
            self.assertTrue(self.client.get("/api/config").json["features"]["dotLive"])
            self.assertEqual(r.json["setup"]["model"],"models/gemini-live-1")
            self.assertEqual(r.json["maxSeconds"],300)
            args=post.call_args
            self.assertEqual(args.args[0],L.TOKEN_URL)
            self.assertFalse(args.kwargs["allow_redirects"])
            self.assertEqual(args.kwargs["json"]["uses"],1)
            self.assertEqual(args.kwargs["json"]["bidiGenerateContentSetup"],r.json["setup"])
            fn=r.json["setup"]["tools"][0]["functionDeclarations"]
            self.assertEqual([f["name"] for f in fn],["draft_aira_workflow"])
            self.assertNotIn("execute", [f["name"] for f in fn])
            instructions = r.json["setup"]["systemInstruction"]["parts"][0]["text"]
            for phrase in ("Hindi", "background conversations", "uncertain audio", "Confirm exact spoken numbers", "stop the previous reply"):
                self.assertIn(phrase, instructions)
            self.assertIn("wss://generativelanguage.googleapis.com",self.client.get("/chat").headers["Content-Security-Policy"])
            self.assertNotIn("wss://generativelanguage.googleapis.com",self.client.get("/").headers["Content-Security-Policy"])
    def test_consent_owner_origin_quota_no_calls(self):
        with patch.dict(os.environ,self.env),patch.object(A,"current_user",return_value=(7,)),patch.object(A,"too_many",return_value=False),patch.object(L.requests,"post") as post:
            self.assertEqual(self.post(consent=False).status_code,403)
            self.assertEqual(self.post(voice="invalid").status_code,400)
            self.assertEqual(self.post(language=[]).status_code,400)
            self.assertEqual(self.post(model="paid-model").status_code,403)
            self.assertEqual(self.client.post("/api/dot/live/token",json={"consent":True},headers={"X-Aira-Owner":"8"}).status_code,409)
            self.assertEqual(self.client.post("/api/dot/live/token",json={},headers={"X-Aira-Owner":"7","Origin":"https://untrusted.example"}).status_code,403)
            with patch.object(A,"too_many",return_value=True):self.assertEqual(self.post().status_code,429)
            post.assert_not_called()
    def test_provider_failure_and_no_production(self):
        with patch.dict(os.environ,self.env),patch.object(A,"current_user",return_value=(7,)),patch.object(A,"too_many",return_value=False):
            for response,code in [(TokenResponse({"name":"bad"},200),502),(TokenResponse({"error":"fixture-live-secret"},403),502),(TokenResponse({},429),429),(TokenResponse({"name":"auth_tokens/"+"x"*40000},200),502)]:
                with patch.object(L.requests,"post",return_value=response):
                    r=self.post();self.assertEqual(r.status_code,code);self.assertNotIn("fixture-live-secret",r.get_data(as_text=True))
        with patch.dict(os.environ,{**self.env,"VERCEL_ENV":"production","AIRA_PUBLIC_ORIGIN":"https://prod.example.invalid","AIRA_LIVE_VOICE_PRODUCTION_ENABLED":"0"}),patch.object(A,"current_user",return_value=(7,)),patch.object(L.requests,"post") as post:
            self.assertFalse(L.enabled());self.assertEqual(self.client.post("/api/dot/live/token",base_url="https://prod.example.invalid",json={"consent":True,"voice":"Puck","language":"auto"},headers={"X-Aira-Owner":"7"}).status_code,503);post.assert_not_called()
    def test_free_project_gate(self):
        with patch.dict(os.environ,{**self.env,"AIRA_LIVE_VOICE_FREE_PROJECT_CONFIRMED":"0"}),patch.object(A,"current_user",return_value=(7,)),patch.object(L.requests,"post") as post:
            self.assertEqual(self.post().status_code,503);post.assert_not_called()
