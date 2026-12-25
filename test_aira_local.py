"""Offline adapter tests. Run with python -m unittest test_aira_local."""
import json
import os
import unittest
from unittest.mock import patch

import aira_local


class AdapterTest(unittest.TestCase):
    @patch.dict(os.environ, {"OPENJARVIS_API_KEY": "example"})
    @patch.object(aira_local, "HTTPConnection")
    def test_models_and_completion(self, connect):
        client = connect.return_value
        reply = client.getresponse.return_value
        reply.status = 200
        reply.read.return_value = b'{"data":[{"id":"ollama/test"}]}'
        self.assertEqual(aira_local.exchange(), ["ollama/test"])
        connect.assert_called_with("127.0.0.1", 8000, timeout=4)
        self.assertEqual(client.request.call_args.args[:2], ("GET", "/v1/models"))
        reply.read.return_value = b'{"choices":[{"message":{"content":"Hello"}}]}'
        messages = [{"role": "user", "content": "Hi"}]
        self.assertEqual(aira_local.exchange("ollama/test", messages), "Hello")
        method, path, body, headers = client.request.call_args.args
        self.assertEqual((method, path), ("POST", "/v1/chat/completions"))
        self.assertEqual(json.loads(body)["messages"], messages)
        self.assertEqual(headers["Authorization"], "Bearer example")
        self.assertEqual(client.close.call_count, 2)

    @patch.object(aira_local, "HTTPConnection")
    def test_failed_requests_stop_without_retry(self, connect):
        client = connect.return_value
        reply = client.getresponse.return_value
        for status in (302, 401, 500):
            reply.status = status
            with self.assertRaises(ValueError):
                aira_local.exchange()
        self.assertEqual(client.request.call_count, 3)
        self.assertEqual(client.close.call_count, 3)
