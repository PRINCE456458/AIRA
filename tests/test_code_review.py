import unittest
from aira_core.code_review import review_project

class CodingReview(unittest.TestCase):
    def test_checked_distinct_from_runtime(self):
        report=review_project([{"path":"main.py","content":"raise RuntimeError('must not execute')"},{"path":"db.sql","content":"DROP TABLE study;"},{"path":"main.cpp","content":"this is not valid C++"},{"path":"settings.json","content":"{invalid}"},{"path":"pyproject.toml","content":"[project]\nname='example'"}])
        self.assertEqual(report["counts"],{"passed":2,"failed":1,"not_run":2})
        self.assertFalse(report["execution_verified"])
        self.assertEqual(report["files"][1]["status"],"not_run")
        self.assertEqual(report["files"][2]["status"],"not_run")
        self.assertNotIn("must not execute",str(report))
    def test_python_scope_and_json_finiteness(self):
        report=review_project([{"path":"broken.py","content":"return 3"},{"path":"x.json","content":"NaN"}]);self.assertEqual(report["counts"]["failed"],2)
    def test_limits_and_paths(self):
        for path in ("../file.py","/etc/passwd","x/.env","a/secrets.json","C:\\test.py"):
            with self.subTest(path=path),self.assertRaises(ValueError):review_project([{"path":path,"content":"secret"}])
        with self.assertRaises(ValueError):review_project([{"path":"a.py","content":"a"*100001}])
        with self.assertRaises(ValueError):review_project([{"path":"a.py","content":"a"},{"path":"A.py","content":"b"}])
