import tempfile
from pathlib import Path
import unittest
from aira_core.sql_scratch import run

class SQLScratch(unittest.TestCase):
    def test_real_create_insert_query_and_isolation(self):
        r=run("CREATE TABLE tasks (id INTEGER PRIMARY KEY,name TEXT); INSERT INTO tasks VALUES(1,'a; b'),(2,'c'); SELECT count(*) AS n FROM tasks; SELECT name FROM tasks ORDER BY id;")
        self.assertTrue(r['ok'],r);self.assertFalse(r['persistent']);self.assertEqual(r['results'][2]['rows'],[[2]]);self.assertEqual(r['results'][3]['rows'],[['a; b'],['c']]);self.assertFalse(run('SELECT * FROM tasks')['ok'])
    def test_io_and_extension_denied(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'not-created.db'
            self.assertFalse(run(f"ATTACH DATABASE '{p}' AS x;")['ok']);self.assertFalse(p.exists())
        for sql in ("PRAGMA writable_schema=ON;", "SELECT load_extension('x');", "CREATE VIRTUAL TABLE v USING fts5(a);", "SELECT randomblob(1000000);", "WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM c) SELECT * FROM c;"):
            with self.subTest(sql=sql):self.assertFalse(run(sql)['ok'])
    def test_limits_and_failure(self):
        self.assertFalse(run('SELECT missing FROM nothing;')['ok']);self.assertFalse(run('SELECT 1; nonsense;')['ok']);self.assertRaises(ValueError,run,'x'*12001);self.assertRaises(ValueError,run,'SELECT 1;'*25)
        self.assertEqual(run('SELECT 17*6 AS answer')['results'][0]['rows'],[[102]])
