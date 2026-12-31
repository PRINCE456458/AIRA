"""Synthetic, local SQLite and Flask API checks. Never a real model or user DB."""
import contextlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from flask import Flask, jsonify, request
from aira_core import chat_v3_library as L


class LibraryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.path=Path(self.tmp.name)/"test.db"
        @contextlib.contextmanager
        def db():
            conn=sqlite3.connect(self.path)
            conn.execute("PRAGMA foreign_keys=ON")
            try:
                with conn:yield conn
            finally:conn.close()
        app=Flask(__name__)
        app.testing=True
        def login():
            uid=request.headers.get("X-Test-Account")
            return ((int(uid),),None) if uid in ("1","2") else (None,(jsonify(error="Sign in"),401))
        self.A=SimpleNamespace(app=app,db=db,login_needed=login,too_many=lambda *a:False)
        with db() as conn:
            conn.execute("CREATE TABLE users(id INTEGER PRIMARY KEY)")
            conn.execute("CREATE TABLE chats(id TEXT PRIMARY KEY,user_id INTEGER,messages TEXT)")
            conn.executemany("INSERT INTO users VALUES(?)",[(1,),(2,)])
            for statement in L.SCHEMA:conn.execute(statement)
        L.register(self.A)
        self.c=app.test_client()
        self.assertFalse(L.quality_enabled(self.A,1))
        self.assertFalse(self.attempt("no-consent"))
        for uid in (1,2):self.assertEqual(self.req("PUT","/api/v3/quality/consent",{"enabled":True},uid=uid).status_code,200)

    def tearDown(self):self.tmp.cleanup()

    def req(self, method, route, data=None, uid=1):
        return self.c.open(route,method=method,json=data,headers=({"X-Test-Account":str(uid)} if uid else {}))

    def save_chat(self, cid, uid, content, versions=None):
        messages=[{"role":"user","content":"Question"},{"role":"assistant","content":content,"versions":versions or [],"hubModel":"untrusted/model:free"}]
        with self.A.db() as conn:
            conn.execute("INSERT INTO chats VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET messages=excluded.messages",
                         (cid,uid,json.dumps(messages)))

    def attempt(self, run,cid="chat-a",uid=1,model="verified/model:free",completion="completed",answer="Answer A",**kw):
        return L.record_attempt(self.A,user_id=uid,chat_id=cid,run_id=run,model=model,completion=completion,
                                answer=answer,**kw)

    def test_template_crud_preview_isolation_temporary_literal_and_limits(self):
        create={"name":"Language tutor","body":"Teach {{topic}} in {{language}}. Again {{topic}}."}
        self.assertEqual(self.req("POST","/api/v3/templates",create,uid=None).status_code,401)
        self.assertEqual(self.req("POST","/api/v3/templates",{**create,"temporary":True}).status_code,403)
        r=self.req("POST","/api/v3/templates",create);self.assertEqual(r.status_code,201)
        t=r.json["template"];route="/api/v3/templates/"+t["id"]
        self.assertEqual(t["variables"],["topic","language"])
        self.assertEqual(self.req("GET","/api/v3/templates?q=LANGUAGE").json["templates"][0]["id"],t["id"])
        self.assertEqual(self.req("GET","/api/v3/templates",uid=2).json["templates"],[])
        self.assertEqual(self.req("POST",route+"/preview",{"revision":1,"values":{}},uid=2).status_code,404)
        self.assertEqual(self.req("PUT",route,{**create,"revision":1},uid=2).status_code,404)
        self.assertEqual(self.req("DELETE",route,{"revision":1},uid=2).status_code,404)
        r=self.req("POST",route+"/preview",{"revision":1,"values":{"topic":"{{literal}} <b>"}})
        self.assertEqual(r.json["unresolved"],["language"]);self.assertFalse(r.json["ready"])
        r=self.req("POST",route+"/preview",{"revision":1,"values":{"topic":"  x\n<svg> {{literal}}  ","language":"ગુજરાતી"}})
        self.assertTrue(r.json["ready"]);self.assertEqual(r.json["draft"],"Teach   x\n<svg> {{literal}}   in ગુજરાતી. Again   x\n<svg> {{literal}}  .")
        self.assertEqual(self.req("POST",route+"/preview",{"revision":1,"values":{"topic":"x"*50000,"language":"Hindi"}}).status_code,400)
        self.assertEqual(self.req("POST",route+"/preview",{"revision":1,"values":{},"temporary":True}).status_code,403)
        self.assertEqual(self.req("PUT",route,{"name":"Renamed","body":"  {{topic}}\n😀  ","revision":1}).json["template"]["revision"],2)
        self.assertEqual(self.req("PUT",route,{**create,"revision":1}).status_code,409)
        self.assertEqual(self.req("DELETE",route,{"revision":1}).status_code,409)
        self.assertEqual(self.req("DELETE",route,{"revision":2}).status_code,200)
        self.assertEqual(self.req("GET","/api/v3/templates").json["templates"],[])
        self.assertEqual(self.req("POST","/api/v3/templates",{"name":"Invalid","body":"{{bad variable}}"}).status_code,400)

    def test_feedback_provenance_revision_regeneration_and_retraction(self):
        self.save_chat("chat-a",1,"Answer A")
        old={"chat_id":"chat-a","message_index":1,"revision":L.revision("chat-a",1,"Answer A")}
        # Client-stored hubModel does not attest actual generation.
        self.assertEqual(self.req("POST","/api/v3/feedback/resolve",old).status_code,409)
        self.assertFalse(self.attempt("cross-owner",uid=2))
        self.assertFalse(self.attempt("temp-run",temporary=True))
        self.assertTrue(self.attempt("run-a"))
        res=self.req("POST","/api/v3/feedback/resolve",old)
        self.assertEqual(res.json["run_id"],"run-a");self.assertEqual(res.json["model"],"verified/model:free")
        self.assertEqual(self.req("PUT","/api/v3/feedback",{**old,"rating":1,"temporary":True}).status_code,403)
        self.assertEqual(self.req("PUT","/api/v3/feedback",{**old,"rating":1},uid=2).status_code,409)
        self.assertEqual(self.req("PUT","/api/v3/feedback",{**old,"rating":1,"model":"fake/model","reason":"Good","correction":"Fix number"}).json["model"],"verified/model:free")
        self.save_chat("chat-a",1,"Answer B",["Answer A"])
        self.assertTrue(self.attempt("run-b",model="other/model:free",answer="Answer B"))
        new={"chat_id":"chat-a","message_index":1,"revision":L.revision("chat-a",1,"Answer B")}
        self.assertIsNone(self.req("POST","/api/v3/feedback/resolve",new).json["feedback"])
        self.assertEqual(self.req("POST","/api/v3/feedback/resolve",old).json["feedback"]["reason"],"Good")
        self.assertEqual(self.req("PUT","/api/v3/feedback",{**old,"rating":-1,"reason":"Revised"}).status_code,200)
        self.assertEqual(self.req("GET","/api/v3/feedback",uid=2).json["feedback"],[])
        self.assertEqual(self.req("DELETE","/api/v3/feedback/run-a",uid=2).status_code,404)
        self.assertFalse(self.req("GET","/api/v3/feedback").json["training"])
        self.assertEqual(self.req("DELETE","/api/v3/feedback/run-a").status_code,200)
        self.assertEqual(self.req("GET","/api/v3/feedback").json["feedback"],[])
        self.assertTrue(self.attempt("duplicate-run",answer="Answer B",model="different/model:free"))
        self.assertEqual(self.req("POST","/api/v3/feedback/resolve",new).status_code,409)
        self.assertEqual(self.req("POST","/api/v3/feedback/resolve",{**new,"run_id":"run-b"}).json["model"],"other/model:free")
        self.assertEqual(self.req("PUT","/api/v3/feedback",{**new,"run_id":"run-b","rating":1}).status_code,200)
        L.delete_chat(self.A,1,"chat-a")
        self.assertEqual(self.req("GET","/api/v3/feedback").json["feedback"],[])
        self.assertEqual(self.req("GET","/api/v3/quality").json["metrics"]["attempts"],0)

    def test_quality_denominators_metrics_owner_filters_and_no_text(self):
        for i in range(20):
            self.assertTrue(self.attempt("run-"+str(i),completion="failed" if i<2 else "completed",
                        answer=None if i<2 else "private synthetic answer",mode="aira",language="Hindi",
                        ttft_ms=None if i<2 else i*100,duration_ms=2000+i*100,input_tokens=10,output_tokens=None,
                        cost_estimate=None))
        self.assertTrue(self.attempt("cancelled",completion="cancelled",answer=None,mode="aira",language="Hindi"))
        self.assertFalse(self.attempt("temporary",temporary=True))
        self.assertTrue(self.attempt("account-two",cid="unrelated",uid=2,completion="failed",answer=None))
        for i in range(10):
            self.assertTrue(L.record_benchmark(self.A,user_id=1,benchmark="fixture-v1",case_id="case-"+str(i),
                criteria="Exact checked answer",source="fixture",model="verified/model:free",mode="aira",
                language="Hindi",objective_correct=i<8))
        m=self.req("GET","/api/v3/quality?language=Hindi").json["metrics"]
        self.assertEqual(m["attempts"],21)
        self.assertEqual(m["failures"],{"percent":10.0,"numerator":2,"denominator":20})
        self.assertEqual(m["cancelled"],1)
        self.assertEqual(m["benchmarks"][0]["source"],"fixture")
        self.assertEqual(m["benchmarks"][0]["objective"],{"percent":80.0,"numerator":8,"denominator":10})
        self.assertEqual(m["ttft_ms"],{"samples":18,"median":1050.0,"p95":1900.0})
        self.assertIsNone(m["output_tokens"]["total"]);self.assertIsNone(m["estimated_cost_usd"]["total"])
        self.assertIsNone(m["feedback"]["percent"])
        self.assertEqual(self.req("GET","/api/v3/quality",uid=2).json["metrics"]["attempts"],1)
        self.assertEqual(self.req("GET","/api/v3/quality?model=nonexistent").json["metrics"]["attempts"],0)
        self.assertEqual(self.req("GET","/api/v3/quality?temporary=1").status_code,403)
        self.assertEqual(self.req("GET","/api/v3/quality",uid=None).status_code,401)
        with self.A.db() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM v3_chat_attempts").fetchone()[0],22)
            self.assertNotIn("private synthetic answer",str(conn.execute("SELECT * FROM v3_chat_attempts").fetchall()))
        self.assertEqual(self.req("PUT","/api/v3/quality/consent",{"enabled":False,"temporary":True}).status_code,403)
        self.assertEqual(self.req("PUT","/api/v3/quality/consent",{"enabled":False}).status_code,200)
        self.assertFalse(self.attempt("disabled"))
        self.assertEqual(self.req("GET","/api/v3/quality").json["metrics"]["attempts"],21)
        self.assertEqual(self.req("PUT","/api/v3/quality/consent",{"enabled":False,"clear":True}).status_code,200)
        self.assertEqual(self.req("GET","/api/v3/quality").json["metrics"]["attempts"],0)
        self.assertEqual(self.req("GET","/api/v3/quality",uid=2).json["metrics"]["attempts"],1)


if __name__=="__main__":unittest.main()
