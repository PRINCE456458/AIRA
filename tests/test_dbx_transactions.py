"""Offline tests for atomic Turso batch transactions."""
import unittest
from unittest.mock import Mock

import sqlite3
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dbx import Turso, TursoError


class FakeResponse:
    status_code = 200
    text = ""

    def __init__(self, payload):
        self.payload = payload

    def json(self):
        return self.payload


def stmt_result(rows=None, affected=0, last=None):
    return {
        "rows": rows or [],
        "affected_row_count": affected,
        "last_insert_rowid": last,
    }


class TursoBatchTests(unittest.TestCase):
    def setUp(self):
        self.client = Turso("https://db.example.test", "offline-token")

    def test_batch_sends_one_transactional_request_and_returns_cursors(self):
        payload = {
            "results": [
                {"type": "ok", "response": {"type": "batch", "result": {
                    "step_results": [
                        stmt_result(),
                        stmt_result([[{"type": "integer", "value": "7"}]], 1, "7"),
                        stmt_result(),
                        stmt_result(),
                    ],
                    "step_errors": [None, None, None, None],
                }}},
                {"type": "ok", "response": {"type": "close"}},
            ]
        }
        response = FakeResponse(payload)
        self.client.http.post = Mock(return_value=response)

        cursors = self.client.batch([("INSERT INTO sample (id) VALUES (?) RETURNING id", (7,))])

        self.assertEqual(len(cursors), 1)
        self.assertEqual(cursors[0].fetchone(), (7,))
        self.assertEqual(cursors[0].rowcount, 1)
        sent = self.client.http.post.call_args.kwargs["json"]["requests"]
        self.assertEqual(len(sent), 2)
        self.assertEqual(sent[0]["type"], "batch")
        steps = sent[0]["batch"]["steps"]
        self.assertEqual(steps[0]["stmt"]["sql"], "BEGIN IMMEDIATE")
        self.assertIn("INSERT INTO sample", steps[1]["stmt"]["sql"])
        self.assertEqual(steps[2]["stmt"]["sql"], "COMMIT")
        self.assertEqual(steps[3]["stmt"]["sql"], "ROLLBACK")
        self.assertEqual(steps[3]["condition"]["type"], "not")

    def test_batch_raises_integrity_error_when_a_step_fails(self):
        payload = {
            "results": [
                {"type": "ok", "response": {"type": "batch", "result": {
                    "step_results": [stmt_result(), None, None, stmt_result()],
                    "step_errors": [None, {"message": "UNIQUE constraint failed: sample.id"}, None, None],
                }}},
                {"type": "ok", "response": {"type": "close"}},
            ]
        }
        self.client.http.post = Mock(return_value=FakeResponse(payload))
        with self.assertRaises(sqlite3.IntegrityError):
            self.client.batch([("INSERT INTO sample (id) VALUES (?)", (7,))])

    def test_empty_batch_does_not_make_a_network_request(self):
        self.client.http.post = Mock()
        self.assertEqual(self.client.batch([]), [])
        self.client.http.post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
