"""Exercise the registered handlers against SQLite without starting a web server."""
import sqlite3
import unittest
from contextlib import nullcontext
from types import SimpleNamespace

import page_access as access


class PageAccessTests(unittest.TestCase):
    def migrate(self):
        for sql in access.SCHEMA:
            self.conn.execute(sql)
        cols = self.conn.execute("PRAGMA table_info(users)").fetchall()
        if "role_id" not in [col[1] for col in cols]:
            self.conn.execute("ALTER TABLE users ADD COLUMN role_id " + access.ROLE_COLUMN)
        for col, spec in access.CONTENT_COLUMNS.items():
            if col not in {r[1] for r in self.conn.execute("PRAGMA table_info(content_pages)")}:
                self.conn.execute(f"ALTER TABLE content_pages ADD COLUMN {col} {spec}")
        for sql in access.AFTER_COLUMNS + access.WORKFLOW:
            self.conn.execute(sql)

    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.addCleanup(self.conn.close)
        self.conn.execute("PRAGMA foreign_keys=ON")
        self.conn.execute("CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT, google_sub TEXT, email_verified INTEGER)")
        self.conn.execute("INSERT INTO users VALUES(1,'owner@example.org','google',1)")
        self.conn.execute("INSERT INTO users VALUES(2,'old@example.org',NULL,0)")
        self.migrate()
        self.conn.execute("INSERT INTO users(id,email) VALUES(3,'new@example.org')")
        self.actor = 1
        self.routes = {}
        def register(method):
            def bind(path):
                def wrap(fn):
                    self.routes[method, path] = fn
                    return fn
                return wrap
            return bind
        self.owner = "owner@example.org"
        api = SimpleNamespace(
            app=SimpleNamespace(**{verb:register(verb) for verb in ("get","post","put","patch","delete")}),
            db=lambda: nullcontext(self.conn),
            request=SimpleNamespace(get_json=lambda silent: self.payload),
            jsonify=lambda **kwargs: kwargs,
            login_needed=lambda: ((self.actor,), None) if self.actor else (None, ({},401)),
            auth_google=SimpleNamespace(admin_email=lambda:self.owner, is_admin=lambda uid:uid==1))
        access.register(api)

    def call(self, actor, verb, payload=None, **kwargs):
        self.actor, self.payload = actor, payload
        path = "/api/users/<int:user_id>/role" if verb=="put" else "/api/pages"
        if "page_id" in kwargs:
            path += "/<int:page_id>"
        result = self.routes[verb,path](**kwargs)
        return result if isinstance(result,tuple) else (result,200)

    def test_schema_and_backfill(self):
        self.assertEqual(self.conn.execute("SELECT role_id FROM users").fetchall(),[(1,)]*3)
        self.assertEqual(dict(self.conn.execute("SELECT name,id FROM roles")),access.ROLE_IDS)
        self.assertEqual(self.conn.execute("PRAGMA foreign_key_list(users)").fetchone()[2:5],("roles","role_id","id"))
        for bad in (None,4):
            with self.assertRaises(sqlite3.IntegrityError):
                self.conn.execute("UPDATE users SET role_id=? WHERE id=2",(bad,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.conn.execute("DELETE FROM roles WHERE id=1")

    def test_editor_and_migration_repeat(self):
        self.assertEqual(self.call(1,"put",{"role":"editor"},user_id=2)[1],200)
        self.migrate()
        obj, status = self.call(2,"post",{"title":"New","body":"Text"})
        self.assertEqual(status,201)
        pid=obj["page"]["id"]
        updated,status=self.call(2,"patch",{"title":"Edited"},page_id=pid)
        self.assertEqual((status,updated["page"]["body"]),(200,"Text"))
        self.assertEqual(self.call(2,"delete",page_id=pid)[1],403)
        self.assertEqual(self.call(2,"put",{"role":"admin"},user_id=2)[1],403)
        self.assertEqual(self.call(3,"get",page_id=pid)[1],404)
        self.assertEqual(self.call(2,"get",page_id=pid)[0]["page"]["title"],"Edited")

    def test_viewer_and_guest(self):
        self.assertEqual(self.call(3,"get")[1],200)
        for verb,params in [("post",{}),("patch",{"page_id":1}),("delete",{"page_id":1}),("put",{"user_id":3})]:
            self.assertEqual(self.call(3,verb,{"role":"admin"},**params)[1],403)
        self.assertEqual(self.call(None,"get")[1],401)
        self.assertEqual(self.call(99,"get")[1],403)

    def test_admin_and_revocation(self):
        self.call(1,"put",{"role":"admin"},user_id=2)
        self.assertEqual(self.call(2,"put",{"role":"editor"},user_id=3)[1],200)
        self.assertEqual(self.call(2,"post",{"title":"Demo"})[1],201)
        self.assertEqual(self.call(2,"patch",{"body":"Revised"},page_id=1)[1],200)
        self.assertEqual(self.call(2,"delete",page_id=1)[1],200)
        self.assertEqual(self.call(2,"put",{"role":"viewer"},user_id=1)[1],403)
        self.call(1,"put",{"role":"viewer"},user_id=2)
        self.assertEqual(self.call(2,"post",{"title":"Demo"})[1],403)

    def test_invalid_requests(self):
        self.assertEqual(self.call(1,"put",{"role":"superuser"},user_id=2)[1],400)
        self.assertEqual(self.call(1,"post",{"title":"New","role":"admin"})[1],400)
        self.assertEqual(self.call(1,"patch",{},page_id=1)[1],400)
        self.assertEqual(self.call(1,"get",page_id=10)[1],404)
        self.conn.execute("UPDATE users SET email_verified=0 WHERE id=1")
        self.assertEqual(self.call(1,"post",{"title":"Page"})[1],403)


if __name__ == "__main__":
    unittest.main()
