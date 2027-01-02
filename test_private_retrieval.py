"""Isolated Flask/SQLite regression for saved document retrieval."""
import hashlib
import time
import tempfile
import unittest
from unittest.mock import patch, MagicMock
import app as A
from aira_core import private_retrieval, model_hub
from test_model_hub import row, cat_response, inference, FREE

class RetrievalTest(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup)
        hub=model_hub.ModelHub("fixture-key",get=MagicMock(return_value=cat_response([row(FREE)])))
        p=patch.multiple(A.CFG,db_path=t.name+"/test.db",turso_url="",turso_token="",preview_db_error=None,model_hub=hub)
        p.start();self.addCleanup(p.stop);A.init_db()
        self.doc="😀\n"+("unrelated text\n"*175)+"Policy details: Straße; तैयारी परीक्षा; ગુજરાતી તૈયારી.\nExact reference 6789."
        self.client=A.app.test_client();self.one={"Authorization":"Bearer token1","X-Aira-Owner":"1"};self.two={"Authorization":"Bearer token2","X-Aira-Owner":"2"}
        with A.db() as db:
            for uid in (1,2):
                db.execute("INSERT INTO users(id,email) VALUES(?,?)",(uid,f"private{uid}@example.invalid"))
                db.execute("INSERT INTO sessions VALUES(?,?,?)",(A.token_hash(f"token{uid}"),uid,time.time()+600))
            for did,uid,name,text in [("aaaaaaaaaaaaaaaa",1,"<b>My document</b>",self.doc),("bbbbbbbbbbbbbbbb",2,"Private other","STRASSE SECRET_OTHER_ONLY"),("cccccccccccccccc",1,"Unrelated","Another document without query")]:
                db.execute("INSERT INTO docs VALUES(?,?,?,?,?,?,?)",(did,uid,name,text,1,len(text),time.time()))
    def post(self,body,headers=None):
        return self.client.post("/api/docs/retrieve",json=body,headers=self.one if headers is None else headers)
    def test_beyond_preview_unicode_and_exact_offsets(self):
        for query in ("STRASSE","तैयारी","ગુજરાતી","6789"):
            response=self.post({"query":query});self.assertEqual(response.status_code,200,response.json)
            self.assertEqual(response.headers["Cache-Control"],"no-store")
            self.assertFalse(response.json["provider_used"])
            self.assertEqual(response.json["documents_searched"],2)
            entry=response.json["results"][0];start=entry["saved_text_start"];end=entry["saved_text_end_exclusive"]
            self.assertEqual(entry["text"],self.doc[start:end]);self.assertGreater(end,1500)
            self.assertEqual(entry["saved_text_line_start"],self.doc.count("\n",0,start)+1)
            self.assertEqual(entry["content_fingerprint"],hashlib.sha256(self.doc.encode()).hexdigest())
            self.assertNotIn("SECRET_OTHER_ONLY",str(response.json))
    def test_sparse_hybrid_ranks_whole_phrase_above_substrings(self):
        docs=["accounting accountancy timelinez "*45, "timeline and account only "*8,
              "😀\nAccount timeline for परीक्षा. Exact relevant result."]
        for index, text in enumerate(docs):
            with A.db() as db:
                db.execute("INSERT INTO docs VALUES(?,?,?,?,?,?,?)",(f"rank{index}",1,f"Rank {index}",text,1,len(text),time.time()))
        response=self.post({"query":"account timeline","document_ids":["rank0","rank1","rank2"]})
        self.assertEqual(response.status_code,200,response.json)
        self.assertEqual(response.json["ranking"],"local_sparse_tfidf_hybrid")
        self.assertFalse(response.json["vector_database_connected"])
        self.assertFalse(response.json["provider_used"])
        self.assertEqual([x["document_id"] for x in response.json["results"][:3]],["rank2","rank1","rank0"])
        top=response.json["results"][0]
        self.assertEqual(top["text"],docs[2][top["saved_text_start"]:top["saved_text_end_exclusive"]])
        self.assertEqual(response.json,self.post({"query":"account timeline","document_ids":["rank0","rank1","rank2"]}).json)

    def test_sparse_ranking_ignores_keyword_flood_and_preserves_substring_fallback(self):
        texts=["deadline "*100, "study deadline", "deadlines concern", "totally unrelated"]
        ranked=private_retrieval.rank_corpus(texts,"study deadline")
        self.assertEqual([index for index,*_ in ranked],[1,0,2])
        self.assertEqual(private_retrieval.rank_corpus(texts,"unknownxyz"),[])
        self.assertEqual(private_retrieval.ranked_ranges("नमस्ते તૈયારી","તૈયારી")[0][:2],(0,len("नमस्ते તૈયારી")))
        # Query-only matches: avoid reporting a semantically related synonym as an embedding hit.
        self.assertEqual(private_retrieval.rank_corpus(["automobile"],"car"),[])

    def test_foreign_passages_do_not_change_sparse_statistics(self):
        before=self.post({"query":"Straße"}).json
        with A.db() as db:
            text="Straße "*1000
            db.execute("INSERT INTO docs VALUES(?,?,?,?,?,?,?)",("privateforeign",2,"Foreign ranking noise",text,1,len(text),time.time()))
        self.assertEqual(before,self.post({"query":"Straße"}).json)

    def test_selected_and_deleted_document_isolation(self):
        self.assertEqual(self.post({"query":"Straße","document_ids":["bbbbbbbbbbbbbbbb"]}).status_code,404)
        self.assertEqual(self.post({"query":"Straße","document_ids":["aaaaaaaaaaaaaaaa","bbbbbbbbbbbbbbbb"]}).status_code,404)
        self.assertEqual(self.post({"query":"Straße","document_ids":["aaaaaaaaaaaaaaaa"]},self.two).status_code,404)
        self.assertEqual(self.post({"query":"Straße"},self.two).json["documents_searched"],1)
        self.assertEqual(self.client.delete("/api/docs/aaaaaaaaaaaaaaaa",headers=self.one).status_code,200)
        self.assertEqual(self.post({"query":"Straße","document_ids":["aaaaaaaaaaaaaaaa"]}).status_code,404)
        self.assertFalse(self.post({"query":"Straße"}).json["results"])
    def test_no_results_and_invalid_auth_payload(self):
        self.assertFalse(self.post({"query":"unfindablexyz"}).json["results"])
        self.assertEqual(self.post({"query":"STRASSE"},{}).status_code,401)
        self.assertEqual(self.post({"query":"STRASSE"},{**self.one,"X-Aira-Owner":"2"}).status_code,409)
        for payload in ({"query":"x","temporary":True},{"query":"the"},{"query":"x","document_ids":[]},{"query":"x","document_ids":"aaaaaaaaaaaaaaaa"},{"query":"x","document_ids":[1]},{"query":"x","user_id":2}):
            self.assertEqual(self.post(payload).status_code,400,payload)
    def test_rate_limit_no_provider(self):
        with patch.object(A,"too_many",side_effect=lambda key,*args:str(key).startswith("private-retrieval")),patch.object(A,"web_search") as web,patch.object(A.requests,"post") as provider:
            self.assertEqual(self.post({"query":"Straße"}).status_code,429)
        web.assert_not_called();provider.assert_not_called()
    def test_real_search_never_calls_provider_or_web(self):
        with patch.object(A,"web_search") as web,patch.object(A.requests,"post") as provider:
            self.assertEqual(self.post({"query":"Straße"}).status_code,200)
        web.assert_not_called();provider.assert_not_called()
    def test_chat_selected_evidence_only_fixture(self):
        body={"retrieval_only":True,"hub_model":FREE,"messages":[{"role":"user","content":"HISTORY_NOT_FOR_PROVIDER"},{"role":"assistant","content":"OLD_ANSWER_NOT_FOR_PROVIDER"},{"role":"user","content":"Find Straße"}],"document_ids":["aaaaaaaaaaaaaaaa"],"search":True,"use_memory":True,"use_history":True,"numeric_tools":True,"v3_context":True,"context_summary":"PRIVATE_PRIOR_CONTEXT","readme":"PRIVATE_README"}
        with patch.object(A,"web_search") as web,patch.object(A.features,"memory_prompt") as memory,patch.object(A.requests,"post",return_value=inference()) as provider:
            response=self.client.post("/api/chat",headers={**self.one,"Accept":"text/event-stream"},json=body)
            self.assertEqual(response.status_code,200,response.get_data(as_text=True))
            # consume the streaming response before the fixture context ends
            response.get_data();wire=provider.call_args.kwargs["json"]["messages"]
            self.assertEqual(wire[-1]["content"],"Find Straße")
            serialized=str(wire)
            self.assertIn("Straße",serialized);self.assertIn("saved_text_start",serialized)
            for hidden in ("SECRET_OTHER_ONLY","HISTORY_NOT_FOR_PROVIDER","OLD_ANSWER_NOT_FOR_PROVIDER","PRIVATE_PRIOR_CONTEXT","PRIVATE_README"):
                self.assertNotIn(hidden,serialized)
        web.assert_not_called();memory.assert_not_called()
