"""Synthetic evidence and deterministic arithmetic; no live inference or web calls."""
import sqlite3
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from flask import Flask, jsonify, request
from aira_core import chat_v3_evidence as E


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        conn = sqlite3.connect(":memory:")
        conn.execute("CREATE TABLE docs(id TEXT PRIMARY KEY,user_id INT,name TEXT,text TEXT,pages INT,chars INT)")
        old = "Handbook 2024. Refunds are available within 30 days.\n"
        new = "Handbook 2025. Effective 2025-02-01: Refunds are available within 14 days. This supersedes the old handbook.\n"
        csv = "Product,Price,Units\nA,120,2\nB,80,0\nC,100,1\nD,unknown,3"
        huge = "Introduction\n" + ("Unrelated filler.\n" * 950) + "\nRETURN POLICY: 14 days.\n"
        for did, uid, name, text, pages in [
            ("old",1,"Handbook-2024.pdf",old,1), ("new",1,"Handbook-2025.pdf",new,2),
            ("table",1,"sales.csv",csv,1), ("private",2,"other-private.txt","Other account only.",1),
            ("large",1,"big.pdf",huge,20)]:
            conn.execute("INSERT INTO docs VALUES(?,?,?,?,?,?)", (did,uid,name,text,pages,len(text)))
        self.conn = conn

        @contextmanager
        def db():
            yield conn
        app=Flask(__name__)
        def login_needed():
            uid=request.headers.get("Fixture-Owner")
            return ((int(uid),),None) if uid else (None,(jsonify(error="Sign in."),401))
        self.A = SimpleNamespace(db=db, app=app, login_needed=login_needed)
        E.register(self.A)
        self.client=app.test_client()

    def tearDown(self):
        self.conn.close()

    def test_selected_handbook_versions_source_and_unknown_page(self):
        docs = E.selected_documents(self.A,(1,),{"document_ids":["old","new"]},"Which refund period changed? What is fee?")
        self.assertEqual([d["label"] for d in docs],["D1","D2"])
        self.assertIn("30 days",docs[0]["passages"][0]["text"])
        self.assertIn("14 days",docs[1]["passages"][0]["text"])
        self.assertIn("supersedes",docs[1]["passages"][0]["text"])
        self.assertNotIn("fee",docs[1]["passages"][0]["text"])
        self.assertIn("Do not invent page numbers or absent fees", E.DOCUMENT_GUIDANCE)
        self.assertTrue(all(d["passages"][0]["original_page"] is None for d in docs))
        self.assertNotEqual(docs[0]["content_fingerprint"],docs[1]["content_fingerprint"])

    def test_bounded_exact_offsets_and_partial_coverage(self):
        docs=E.selected_documents(self.A,(1,),{"document_ids":["large","new"]},"RETURN POLICY")
        doc=docs[0]
        raw=self.conn.execute("SELECT text FROM docs WHERE id='large'").fetchone()[0]
        self.assertLessEqual(doc["selected_chars"],6000)
        self.assertEqual(doc["coverage"],"partial saved extracted text")
        self.assertTrue(any("RETURN POLICY: 14 days" in p["text"] for p in doc["passages"]))
        for p in doc["passages"]:
            self.assertEqual(p["text"],raw[p["saved_text_start"]:p["saved_text_end_exclusive"]])

    def test_owner_and_temporary_guards(self):
        for ids in [["private"],["old","private"]]:
            with self.assertRaises(ValueError):
                E.selected_documents(self.A,(1,),{"document_ids":ids},"Anything")
        with self.assertRaises(ValueError):
            E.selected_documents(self.A,(1,),{"document_ids":["old"],"temporary":True},"Anything")
        with self.assertRaises(ValueError):
            E.selected_documents(self.A,None,{"document_ids":["old"]},"Anything")
        with self.assertRaises(ValueError):
            E.selected_documents(self.A,(1,),{"document_ids":["old"]*6},"Anything")

    def test_csv_calculation_and_skips(self):
        data={"document_ids":["table"],"table_calc":{"document_id":"table","column":"Price"}}
        result=E.table_calculate(self.A,(1,),data)
        self.assertEqual((result["sum"],result["mean"],result["count"]),("300","100",3))
        self.assertEqual(result["included_records"],[2,3,4])
        self.assertEqual(result["skipped"],[{"record":5,"reason":"non-numeric or missing value"}])
        ratio=E.calculate_csv("Revenue,Units\n120,2\n80,0\n100,1\nN/A,3","Revenue","ratio","Units")
        self.assertEqual(ratio["sum"],"160")
        self.assertEqual(ratio["mean"],"80")
        self.assertEqual(ratio["skipped"],[{"record":3,"reason":"zero denominator"},{"record":5,"reason":"non-numeric or missing value"}])
        empty=E.calculate_csv("A,B\n20,0","A","ratio","B")
        self.assertIsNone(empty["sum"])
        self.assertEqual(empty["count"],0)
        with self.assertRaises(ValueError):
            E.table_calculate(self.A,(1,),{"document_ids":["old"],"table_calc":{"document_id":"table","column":"Price"}})
        with self.assertRaises(ValueError):
            E.calculate_csv("Header\n"+("1\n"*1001),"Header")
        with self.assertRaises(ValueError):
            E.calculate_csv('Header\n"unclosed',"Header")

    def test_web_snippets_dates_and_failure(self):
        found=[{"title":"Old release","url":"https://example.invalid/old","body":"Fictional release 1 is current as of 2024.","date":"2024-01-01"},
               {"title":"New release","url":"https://example.invalid/new","body":"Release 2 supersedes release 1.","date":"2025-02-01"},
               {"title":"Undated","url":"https://example.invalid/nodate","body":"Date not supplied."},
               {"title":"Unsafe","url":"javascript:alert(1)","body":"No"},
               {"title":"No passage","url":"https://example.invalid/missing"}]
        ledger=E.web_entries(found)
        self.assertEqual([x["label"] for x in ledger],["1","2","3"])
        self.assertEqual(ledger[1]["reported_date"],"2025-02-01")
        self.assertIn("supersedes",ledger[1]["passage"])
        self.assertIsNone(ledger[2]["reported_date"])
        self.assertIn("full source not retrieved",ledger[0]["coverage"])
        self.assertEqual(E.web_entries([]),[])
        self.assertIn("retrieval failed",E.WEB_GUIDANCE)
        self.assertIn("Do not guess obscured",E.SCREENSHOT_GUIDANCE)

    def test_endpoint_auth_owner_and_no_external_fields(self):
        def post(data,headers=None):
            return self.client.post("/api/chat/evidence",json=data,headers=headers or {})
        self.assertEqual(post({"document_ids":["old"]}).status_code,401)
        self.assertEqual(post({"document_ids":["private"]},{"Fixture-Owner":"1"}).status_code,400)
        self.assertEqual(post({"document_ids":["old"]},{"Fixture-Owner":"1","X-Aira-Owner":"2"}).status_code,409)
        self.assertEqual(post({"document_ids":["old"],"url":"https://example.invalid"},{"Fixture-Owner":"1"}).status_code,400)
        good=post({"document_ids":["old"],"question":"refund"},{"Fixture-Owner":"1","X-Aira-Owner":"1"})
        self.assertEqual(good.status_code,200)
        self.assertEqual(good.json["documents"][0]["name"],"Handbook-2024.pdf")


if __name__ == "__main__":
    unittest.main()
