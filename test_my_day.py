"""My day uses existing user-scoped organizer data, including after tab switches."""
import tempfile
import time
import unittest
from unittest.mock import patch

import app as A


class MyDay(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        cfg = patch.multiple(A.CFG, db_path=tmp.name + "/day.db", turso_url="", base_url="https://example.invalid")
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        self.client = A.app.test_client()
        with A.db() as db:
            for uid in (1, 2):
                db.execute("INSERT INTO users(id,email) VALUES(?,?)", (uid, f"test+{uid}@example.org"))
                db.execute("INSERT INTO sessions VALUES(?,?,?)", (A.token_hash(str(uid)), uid, time.time()+120))
        self.one = {"Authorization": "Bearer 1", "X-Aira-Owner": "1"}
        self.two = {"Authorization": "Bearer 2", "X-Aira-Owner": "2"}

    def test_stale_tab_cannot_read_or_write(self):
        stale = {**self.two, "X-Aira-Owner": "1"}
        for path in ("/api/tasks", "/api/expenses", "/api/calendar/events"):
            self.assertEqual(self.client.get(path, headers=stale).status_code, 409)
            self.assertEqual(self.client.post(path, headers=stale, json={"title": "wrong tab"}).status_code, 409)
            self.assertEqual(self.client.get(path, headers={"X-Aira-Owner": "1"}).status_code, 401)
        self.assertEqual(self.client.get("/api/tasks", headers={"Authorization": "Bearer 1"}).status_code, 200)

    def test_calendar_task_and_expense_isolation(self):
        def post(path, **data):
            r = self.client.post("/api/"+path, headers=self.one, json=data)
            self.assertEqual(r.status_code, 201)
            return r.get_json()

        task = post("tasks", title="Viva", kind="reminder", due="2028-02-29T12:30")["task"]
        self.assertTrue(post("calendar/events", title="Library", start_at="2028-02-29T22:00",
                             end_at="2028-03-01T01:00", category="personal", all_day=False)["event"]["id"])
        self.assertTrue(post("expenses", amount=120.50, category="Food", note="Lunch", day="2028-02-29")["id"])
        for path, key in (("tasks", "tasks"), ("expenses?month=2028-02", "expenses"),
                          ("calendar/events?from=2028-03-01&to=2028-03-01", "events")):
            for headers, count in ((self.one, 1), (self.two, 0)):
                result = self.client.get("/api/"+path, headers=headers)
                self.assertEqual(result.status_code, 200)
                self.assertEqual(len(result.get_json()[key]), count)
        url = "/api/tasks/"+task["id"]
        self.assertEqual(self.client.patch(url, headers=self.two, json={"done": True}).status_code, 404)
        self.assertEqual(self.client.patch(url, headers=self.one, json={"done": True}).status_code, 200)
        self.assertTrue(self.client.get("/api/tasks", headers=self.one).get_json()["tasks"][0]["done"])
