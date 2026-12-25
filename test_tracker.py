"""Tracker tests using SQLite and the team blueprint's registered handlers."""
import importlib.util
import re
import sqlite3
import sys
import unittest
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import tracker


def add_columns(conn, table, columns):
    existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
    for name, definition in columns.items():
        if name not in existing:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")


def batch(conn, statements):
    for sql, params in statements:
        conn.execute(sql, params)


class TrackerTests(unittest.TestCase):
    def setUp(self):
        c = self.conn = sqlite3.connect(":memory:")
        self.addCleanup(c.close)
        c.execute("PRAGMA foreign_keys=ON")
        c.execute("CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT)")
        c.execute("INSERT INTO users VALUES(1,'Owner'),(2,'Member'),(3,'Outside')")
        c.execute("CREATE TABLE team_members(project_id TEXT,user_id INTEGER,role TEXT)")
        c.execute(tracker.PROJECTS_SQL)
        c.execute(tracker.TEAM_TASKS_SQL)
        tracker.migrate(c, add_columns, batch)
        self.pid = "a" * 16
        c.execute("INSERT INTO projects(id,user_id,name) VALUES(?,1,'Design')", (self.pid,))
        c.execute("INSERT INTO team_members VALUES(?,2,'editor')", (self.pid,))
        self.actor = 1
        self.handlers = {}

        def bind(*args, **kwargs):
            def register(fn):
                self.handlers[fn.__name__] = fn
                return fn
            return register

        bp = SimpleNamespace(get=bind, post=bind, patch=bind, delete=bind, route=bind)
        self.request = SimpleNamespace(get_json=lambda silent: self.data)
        flask = SimpleNamespace(Blueprint=lambda *args: bp, request=self.request, jsonify=lambda **kw: kw)
        spec = importlib.util.spec_from_file_location("team_test", Path(__file__).with_name("team_workspace.py"))
        team = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"flask": flask}):
            spec.loader.exec_module(team)
        team.register(SimpleNamespace(register_blueprint=lambda bp: None), lambda: nullcontext(c),
                      lambda: ((self.actor,), None), lambda *a: False, re.compile("^[a-f0-9]{16}$"))

    def call(self, name, method, data=None, **params):
        self.request.method = method
        self.data = data
        result = self.handlers[name](**params)
        return result if isinstance(result, tuple) else (result, 200)

    def task(self):
        result, code = self.call("create_team_task", "POST", {"title":"Build", "assigned_to":2,
                                  "description":"Draft", "priority":"High"}, project_id=self.pid)
        self.assertEqual(code, 201)
        return result["task_id"]

    def test_project_tasks_and_comments(self):
        task = self.task()
        self.task()
        self.call("update_team_task", "PATCH", {"description":"Ready","status":"Completed"}, task_id=task)
        board, _ = self.call("get_team_project", "GET", project_id=self.pid)
        self.assertEqual(board["project"]["status"], "Active")
        self.assertEqual(len(board["tasks"]), 2)
        self.assertEqual(next(t for t in board["tasks"] if t["id"]==task)["description"], "Ready")
        for text in ("First", "Second"):
            self.assertEqual(self.call("task_comments","POST",{"text":text,"author_id":3},task_id=task)[1],201)
        result, _ = self.call("task_comments","GET",task_id=task)
        self.assertEqual([r["author_id"] for r in result["comments"]],[1,1])
        self.assertEqual(self.call("task_comments","PATCH",{"text":"Changed"},task_id=task,comment_id=1)[1],200)
        self.conn.execute("DELETE FROM projects WHERE id=?", (self.pid,))
        for table in ("team_tasks","task_comments"):
            self.assertEqual(self.conn.execute("SELECT count(*) FROM "+table).fetchone()[0],0)

    def test_access(self):
        task = self.task()
        self.call("task_comments","POST",{"text":"Original"},task_id=task)
        self.actor = 2
        self.assertEqual(self.call("task_comments","PATCH",{"text":"Changed"},task_id=task,comment_id=1)[1],404)
        self.actor = 3
        for method in ("GET","POST"):
            self.assertEqual(self.call("task_comments",method,{"text":"No"},task_id=task)[1],404)

    def test_invalid_refs_and_dates(self):
        self.assertFalse(tracker.valid_date("2026-02-29"))
        self.assertTrue(tracker.valid_date("2028-02-29"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.conn.execute("INSERT INTO task_comments(task_id,text) VALUES(100,'bad')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.conn.execute("INSERT INTO team_tasks(project_id,created_by,title) VALUES('missing',1,'bad')")

    def test_removed_user_and_timestamps(self):
        task = self.task()
        self.actor = 2
        self.call("task_comments","POST",{"text":"Note"},task_id=task)
        self.conn.execute("UPDATE task_comments SET created=1,updated=1")
        self.conn.execute("DELETE FROM users WHERE id=2")
        self.assertIsNone(self.conn.execute("SELECT assigned_to FROM team_tasks").fetchone()[0])
        author,created,updated = self.conn.execute("SELECT author_id,created,updated FROM task_comments").fetchone()
        self.assertIsNone(author)
        self.assertGreater(updated,created)

    def test_legacy_upgrade(self):
        c=self.conn
        c.execute("DROP TABLE task_comments")
        c.execute("DROP TABLE team_tasks")
        c.execute("DROP TABLE projects")
        c.execute("CREATE TABLE projects(id TEXT PRIMARY KEY,user_id INTEGER,name TEXT,instructions TEXT,created REAL,updated REAL)")
        c.execute("CREATE TABLE team_tasks(id INTEGER PRIMARY KEY,project_id TEXT,created_by INTEGER,assigned_to INTEGER,title TEXT,priority TEXT,status TEXT,due_date TEXT,created REAL,updated REAL)")
        c.execute("INSERT INTO projects VALUES('old',1,'Original','',1,2)")
        c.execute("INSERT INTO team_tasks VALUES(9,'old',1,2,'Keep','Medium','Backlog',NULL,1,2)")
        for _ in range(2):
            tracker.migrate(c,add_columns,batch)
        self.assertEqual(c.execute("SELECT title,description,created,updated FROM team_tasks").fetchone(),("Keep","",1,2))
        c.execute("INSERT INTO task_comments(task_id,text) VALUES(9,'note')")
        c.execute("DELETE FROM projects WHERE id='old'")
        self.assertIsNone(c.execute("SELECT id FROM task_comments").fetchone())


if __name__ == "__main__":
    unittest.main()
