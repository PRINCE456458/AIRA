"""Real local database/action tests with isolated synthetic Google transport."""
from contextlib import contextmanager
from datetime import datetime,timezone,timedelta
from unittest.mock import patch,Mock
from urllib.parse import parse_qs,urlsplit
import json
import tempfile
import time
import unittest
import base64
from cryptography.fernet import Fernet
import app as A
from aira_core import automation_google as G

class AutomationTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        cfg=patch.multiple(A.CFG,db_path=tmp.name+"/automation.db",turso_url="",turso_token="")
        cfg.start();self.addCleanup(cfg.stop)
        A.init_db(); self.client=A.app.test_client()
        with A.db() as c:
            for uid in (502,503):
                c.execute("INSERT INTO users(id,email) VALUES(?,?)",(uid,f"automation{uid}@example.invalid"))
                c.execute("INSERT INTO sessions VALUES(?,?,?)",(A.token_hash(str(uid)),uid,time.time()+600))
        self.env={"AIRA_AUTOMATION_EXTERNAL_ENABLED":"1","AIRA_AUTOMATION_GOOGLE_CLIENT_ID":"fixture-client",
             "AIRA_AUTOMATION_GOOGLE_CLIENT_SECRET":"fixture-secret","AIRA_AUTOMATION_GOOGLE_REDIRECT_URI":"http://localhost/auth/automation/google/callback",
             "AIRA_AUTOMATION_TOKEN_KEY":Fernet.generate_key().decode()}
    def req(self,path="",payload=None,user=502,status=200,method=None,headers=None):
        response=self.client.open("/api/automation"+path,method=method or ("POST" if payload is not None else "GET"),
             json=payload,headers={"Authorization":"Bearer "+str(user),**(headers or {})})
        self.assertEqual(response.status_code,status,response.get_data(as_text=True)[:600])
        return response.get_json()
    def plan(self,steps,goal="Test workflow"):
        return self.req("/plans",{"goal":goal,"steps":steps},status=201)
    def advance(self,run,status=200,user=502,**changes):
        return self.req("/plans/"+run["id"]+"/execute",{**dict(digest=run["digest"],step_digest=run.get("approval_digest",""),cursor=run["cursor"],approve=True),**changes},user,status)
    def test_local_multistep_real_storage_and_replay(self):
        r=self.plan([{"action":"aira.task_create","params":{"title":"Review API"}},
                     {"action":"aira.note_create","params":{"title":"Meeting","content":"Private note"}},
                     {"action":"aira.calendar_create","params":{"title":"Focus","start":"2027-01-02T11:00","end":"2027-01-02T12:00"}},
                     {"action":"aira.task_list","params":{}}])
        self.req("/plans/"+r["id"],user=503,status=404)
        self.advance(r,user=503,status=404)
        self.req("/plans/"+r["id"]+"/execute",{"digest":r["digest"],"step_digest":r["approval_digest"],"cursor":0,"approve":False},status=403)
        with A.db() as c:self.assertEqual(c.execute("SELECT count(*) FROM tasks WHERE user_id=502").fetchone()[0],0)
        first=self.advance(r);self.assertEqual(first["state"],"ready");self.advance(r,status=409)
        x=self.advance(first);x=self.advance(x);x=self.advance(x)
        self.assertEqual(x["state"],"completed");self.assertIn("Review API",str(x["results"]))
        with A.db() as c:
            self.assertEqual(c.execute("SELECT title FROM tasks WHERE user_id=502").fetchall(),[("Review API",)])
            self.assertEqual(c.execute("SELECT title FROM items WHERE user_id=502").fetchone()[0],"Meeting")
            self.assertEqual(c.execute("SELECT title FROM calendar_events WHERE user_id=502").fetchone()[0],"Focus")
            self.assertEqual(c.execute("SELECT count(*) FROM tasks WHERE user_id=503").fetchone()[0],0)
        self.assertEqual(self.req(user=503)["runs"],[])
        repeat=self.req("/plans/"+x["id"]+"/repeat",{},status=201);self.assertEqual(repeat["cursor"],0)
        self.req("/plans/"+repeat["id"]+"/cancel",{});self.advance(repeat,status=409)
    def test_validation_and_csrf(self):
        for action,params in [
            ("http.fetch",{"url":"http://127.0.0.1"}),("google.gmail_draft",{"to":"a@b.com\nCc:x@y.com","subject":"hi","body":"body"}),
            ("google.sheets_create",{"title":"Sheet","content":"=IMPORTXML(\"https://x\")"}),
            ("aira.task_create",{"title":"x","user_id":503}),("aira.calendar_create",{"title":"x","start":"2027-02-30T00:00","end":"2027-03-01T00:00"})]:
            self.req("/plans",{"goal":"bad","steps":[dict(action=action,params=params)]},status=400)
        self.req("/plans",{"goal":"Create a task: Hello"},status=403,headers={"Origin":"https://evil.example"})
        self.req("/plans",{"goal":"Create a task: Hello"},status=409,headers={"X-Aira-Owner":"503"})
        p=self.req("/plans",{"goal":"Create a task: Hello"},status=201)
        self.assertEqual(p["steps"][0]["params"]["title"],"Hello")
        self.req("/plans",{"goal":"Send emails anywhere"},status=422)
        with patch.object(A.features,"ai_text",return_value=('[{"action":"http.fetch","params":{"url":"http://localhost"}}]',None)):
            self.req("/plans",{"goal":"test AI","ai":True},status=400)
    def test_disabled_never_calls_network(self):
        r=self.plan([{"action":"google.drive_list","params":{}}])
        with patch.dict("os.environ",{"AIRA_AUTOMATION_EXTERNAL_ENABLED":"0"}),patch.object(G,"json_request") as network:
            self.advance(r,status=409)
            self.assertEqual(self.req()["connectors"][0]["status"],"setup_required")
            network.assert_not_called()
    def grant(self,service):
        cipher=Fernet(self.env["AIRA_AUTOMATION_TOKEN_KEY"].encode())
        with A.db() as c:
            c.execute("INSERT OR REPLACE INTO automation_google_grants VALUES(?,?,?,?)",
                (502,service,cipher.encrypt(b"fixture-access-token-xyz").decode(),int(time.time())+900))
    def test_google_pkce_scoped_one_use_token(self):
        with patch.dict("os.environ",self.env):
            r=self.req("/google/gmail/connect",{})
            params=parse_qs(urlsplit(r["url"]).query);state=params["state"][0]
            self.assertEqual(params["scope"],[G.SCOPES["gmail"]])
            self.assertEqual(params["code_challenge_method"],["S256"])
            with patch.object(G,"json_request",return_value={"access_token":"fixture-private-token-abc",
                "token_type":"Bearer","scope":G.SCOPES["gmail"],"expires_in":3600}) as transport:
                with self.assertRaises(G.GoogleError):G.finish(A,503,"localhost",state,"code")
                self.assertEqual(G.finish(A,502,"localhost",state,"code"),"gmail")
                self.assertIn("code_verifier",transport.call_args.kwargs["data"])
                with self.assertRaises(G.GoogleError):G.finish(A,502,"localhost",state,"code")
                self.assertEqual(transport.call_count,1)
            self.assertNotIn("fixture-private-token",str(self.req()))
            self.assertNotIn("fixture-private-token",str(self.req(user=503)))
            with A.db() as c:self.assertNotIn("fixture-private-token",c.execute("SELECT sealed FROM automation_google_grants WHERE user_id=502").fetchone()[0])
            self.req("/google/gmail/disconnect",{})
            with self.assertRaises(G.GoogleError):G.access(A,502,"gmail","localhost")
    def test_google_all_adapters_and_no_send(self):
        with patch.dict("os.environ",self.env):
            for svc in G.SCOPES:self.grant(svc)
            actions=[
             {"action":"google.gmail_draft","params":{"to":"test@example.invalid","subject":"Draft","body":"Example"}},
             {"action":"google.drive_list","params":{}},
             {"action":"google.calendar_list","params":{"days":7}},
             {"action":"google.calendar_create","params":{"title":"Focus","start":"2027-01-02T11:00:00+05:30","end":"2027-01-02T12:00:00+05:30"}},
             {"action":"google.docs_create","params":{"title":"Doc","content":"Example"}},
             {"action":"google.sheets_create","params":{"title":"Sheet","content":"name,score\nA,20"}},
            ]
            p=self.plan(actions)
            with patch.object(G,"json_request",side_effect=[{"id":"draft1"},{"files":[{"id":"f","name":"Doc","secret":"omit"}]},
                     {"items":[{"id":"e","summary":"test","start":{"date":"2027-01-02"},"end":{"date":"2027-01-03"}}]},
                     {"id":"event1"},{"id":"doc1"},{"id":"sheet1"}]) as network:
                for i in range(len(actions)):p=self.advance(p)
                self.assertEqual(p["state"],"completed")
                self.assertEqual(network.call_count,6)
                calls=network.call_args_list
                self.assertTrue(calls[0].args[1].endswith("/drafts"))
                raw=calls[0].kwargs["json"]["message"]["raw"]
                self.assertIn(b"Example",base64.urlsafe_b64decode(raw+"="*(-len(raw)%4)))
                self.assertNotIn("attendees",calls[3].kwargs["json"])
                self.assertIn(b"application/vnd.google-apps.spreadsheet",calls[5].kwargs["data"])
                self.assertNotIn("omit",str(p["results"]))
    def test_uncertain_never_retries(self):
        with patch.dict("os.environ",self.env):
            self.grant("gmail")
            r=self.plan([{"action":"google.gmail_draft","params":{"to":"test@example.invalid","subject":"Draft","body":"Example"}}])
            with patch.object(G,"json_request",side_effect=G.GoogleError("Unknown outcome.",True)) as net:
                x=self.advance(r);self.assertEqual(x["state"],"uncertain");self.advance(r,status=409)
                self.req("/plans/"+r["id"]+"/repeat",{},status=409)
                self.assertEqual(net.call_count,1)
    def test_source_reference_exact_approval_and_private_file(self):
        with A.db() as c:
            c.execute("INSERT INTO docs VALUES(?,502,?,?,1,?,?)",("docfixture","Paper","Exact extracted text",20,time.time()))
            c.execute("INSERT INTO docs VALUES(?,503,?,?,1,?,?)",("otherdoc","Secret","Hidden",6,time.time()))
        r=self.plan([{"action":"aira.file_read","params":{"document_id":"docfixture"}},
                     {"action":"aira.note_create","params":{"title":"Reviewed source","content":"@result:1"}}])
        x=self.advance(r)
        self.assertIn("Exact extracted text",x["next_step"]["params"]["content"])
        self.assertNotEqual(r["approval_digest"],x["approval_digest"])
        self.advance(x,status=409,step_digest=r["approval_digest"])
        result=self.advance(x)
        self.assertEqual(result["state"],"completed")
        with A.db() as c:
            self.assertIn("Exact extracted text",c.execute("SELECT body FROM items WHERE user_id=502").fetchone()[0])
        foreign=self.plan([{"action":"aira.file_read","params":{"document_id":"otherdoc"}}])
        self.assertEqual(self.advance(foreign)["state"],"failed")
        self.req("/plans",{"goal":"bad ref","steps":[{"action":"aira.note_create","params":{"title":"x","content":"@result:1"}}]},status=400)

    def test_app_catalog_discovery_only(self):
        from aira_core import automation_catalog as C
        with patch.dict("os.environ",{"AIRA_AUTOMATION_CATALOG_ENABLED":"1","AIRA_AUTOMATION_CATALOG_KEY":"fixture-catalog-key"}):
            with patch.object(G,"json_request",return_value={"items":[{"slug":"notion","name":"Notion","meta":{"description":"Docs"},"token":"private"},
                 {"slug":"../../bad","name":"Bad"}],"next_cursor":"next","total_items":170}) as api:
                result=self.req("/catalog?search=notion")
                self.assertEqual(result["items"],[{"slug":"notion","name":"Notion","description":"Docs","state":"discovered_only"}])
                self.assertEqual(result["total"],170)
                self.assertNotIn("private",str(result))
                self.assertEqual(api.call_args.args[1],C.BASE+"/toolkits")
        with patch.dict("os.environ",{"AIRA_AUTOMATION_CATALOG_ENABLED":"0"}),patch.object(G,"json_request") as api:
            self.req("/catalog",status=503);api.assert_not_called()

    def test_managed_link_owner_binding_and_callback_verification(self):
        from aira_core import automation_managed as M
        env={"AIRA_AUTOMATION_MANAGED_ENABLED":"1","AIRA_AUTOMATION_MANAGED_VERIFIER_READY":"1",
             "AIRA_AUTOMATION_MANAGED_VERIFIER_URL":"https://preview.example.invalid/auth/automation/managed/callback",
             "AIRA_AUTOMATION_MANAGED_KEY":"fixture-managed-key","AIRA_AUTOMATION_MANAGED_NAMESPACE_KEY":"x"*40,
             "AIRA_AUTOMATION_MANAGED_AUTH_CONFIGS":'{"notion":"ac_fixture"}'}
        host="preview.example.invalid"
        with patch.dict("os.environ",env):
            self.assertEqual(M.status(A,502,host)[0]["status"],"connect")
            data={"connected_account_id":"ca_fixture","redirect_url":"https://connect.composio.dev/link/ln_fixture"}
            with patch.object(M,"request_api",return_value=data) as api:
                self.assertEqual(M.start(A,502,host,"notion"),data["redirect_url"])
                self.assertEqual(api.call_args.kwargs["json"]["user_id"],M.user_ref("x"*40,502))
                with self.assertRaises(G.GoogleError):M.finish(A,503,host,"fake-session")
                self.assertEqual(api.call_count,1)
            details={"id":"ca_fixture","user_id":M.user_ref("x"*40,502),"status":"ACTIVE",
                "toolkit":{"slug":"notion"},"auth_config":{"id":"ac_fixture"},"state":{"token":"must-not-leak"}}
            with patch.object(M,"request_api",side_effect=[{"toolkit_slug":"notion","connected_account_id":"ca_fixture"},details]):
                self.assertEqual(M.finish(A,502,host,"fixture-session"),"notion")
            self.assertEqual(M.status(A,502,host)[0]["status"],"verified")
            self.assertEqual(M.status(A,503,host)[0]["status"],"connect")
            self.assertNotIn("must-not-leak",str(M.status(A,502,host)))
            with patch.object(M,"request_api",return_value={**details,"user_id":M.user_ref("x"*40,503)}):
                with self.assertRaises(G.GoogleError):M.refresh(A,502,host,"notion")
            M.disconnect(A,502,host,"notion")
            with patch.object(M,"request_api",return_value={**data,"redirect_url":"https://evil.example/link/ln"}):
                with self.assertRaises(G.GoogleError):M.start(A,502,host,"notion")
            self.assertEqual(M.status(A,502,host)[0]["status"],"connect")

    def test_provider_reject_redirect_and_size(self):
        class Reply:
            status_code=302
            def __enter__(self):return self
            def __exit__(self,*x):pass
            def iter_content(self,chunk):yield b"x"*512001
        with patch.object(G.requests,"request",return_value=Reply()) as req:
            with self.assertRaises(G.GoogleError):G.json_request("POST","https://gmail.googleapis.com/test",mutation=True)
            self.assertFalse(req.call_args.kwargs["allow_redirects"])
        r=Reply();r.status_code=200
        with patch.object(G.requests,"request",return_value=r):
            with self.assertRaises(G.GoogleError) as e:G.json_request("POST","https://gmail.googleapis.com/test",mutation=True)
            self.assertTrue(e.exception.uncertain)
if __name__=="__main__":unittest.main()
