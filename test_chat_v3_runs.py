"""V3 process-local stream recovery; fixtures, no provider or live DB."""
import json
import threading
import time
import unittest
import uuid
from types import SimpleNamespace

from flask import Flask, jsonify, request
from aira_core.chat_v3_runs import Registry, RunError, RunCancelled, register


def rid():
    return str(uuid.uuid4())


def delta(text):
    return "event: delta\ndata: " + json.dumps({"text": text}, ensure_ascii=False) + "\n\n"


def done():
    return 'event: done\ndata: {"status":"completed"}\n\n'


def read_frame(frame):
    return json.loads(next(line[6:] for line in frame.splitlines() if line.startswith("data: ")))


class ChatRunsTests(unittest.TestCase):
    def test_disconnect_replay_after_17_does_not_make_another_call(self):
        registry = Registry()
        run = registry.begin(1, rid())
        release = threading.Event()
        calls = []
        def source():
            calls.append("one provider request")
            for i in range(1, 18):
                yield delta(str(i))
            self.assertTrue(release.wait(3))
            yield delta("18")
            yield done()
        reader = registry.stream(run, source())
        first = [read_frame(next(reader)) for _ in range(17)]
        reader.close()  # interrupted socket; producer stays in one worker
        release.set()
        replay = [read_frame(frame) for frame in run.reader(17) if frame.startswith("id: ")]
        self.assertEqual([e["seq"] for e in first], list(range(1, 18)))
        self.assertEqual([e["seq"] for e in replay], [18, 19])
        self.assertEqual(replay[0]["text"], "18")
        self.assertEqual(replay[1]["status"], "completed")
        self.assertEqual(calls, ["one provider request"])
        self.assertEqual(list(run.reader(19)), [])

    def test_duplicate_and_owner_denial(self):
        registry = Registry()
        key = rid()
        registry.begin(1, key)
        with self.assertRaises(RunError) as duplicate:
            registry.begin(1, key)
        self.assertEqual(duplicate.exception.code, "duplicate_run")
        self.assertEqual(duplicate.exception.status, 409)
        with self.assertRaises(RunError) as foreign:
            registry.begin(2, key)
        self.assertEqual(foreign.exception.status, 404)
        with self.assertRaises(RunError) as missing:
            registry.find(2, key)
        self.assertEqual(missing.exception.code, "recovery_unavailable")
        self.assertEqual(missing.exception.status, 410)

    def test_stop_preserves_partial_and_starts_no_additional_tool(self):
        registry = Registry()
        run = registry.begin(1, rid())
        release = threading.Event()
        closed = threading.Event()
        tools = []
        def source():
            try:
                yield delta("partial")
                self.assertTrue(release.wait(3))
                run.checkpoint()  # app checks before every external action
                tools.append("should never happen")
                yield delta("late")
            finally:
                closed.set()
        reader = registry.stream(run, source())
        self.assertEqual(read_frame(next(reader))["text"], "partial")
        self.assertEqual(run.stop(), "cancelled")
        release.set()
        self.assertTrue(closed.wait(3))
        replay = [read_frame(frame) for frame in reader if frame.startswith("id: ")]
        self.assertEqual(len(replay), 1)
        self.assertEqual(replay[0]["status"], "cancelled")
        self.assertEqual(tools, [])
        self.assertEqual(run.stop(), "cancelled")
        with self.assertRaises(RunCancelled):
            run.checkpoint()

    def test_temporary_never_retains_response(self):
        registry = Registry()
        run = registry.begin(1, rid(), temporary=True)
        frames = list(registry.stream(run, iter([delta("sensitive transient fixture"), done()])))
        self.assertEqual(read_frame(frames[0])["text"], "sensitive transient fixture")
        self.assertEqual(run.bytes, 0)
        self.assertEqual(list(run.frames), [])
        with self.assertRaises(RunError) as unavailable:
            run.reader(0)
        self.assertEqual(unavailable.exception.code, "temporary_unsupported")

    def test_expiry_and_gap_are_not_silent_restarts(self):
        now = [0.]
        registry = Registry(clock=lambda: now[0], retention=5, max_frames=2)
        run = registry.begin(1, rid())
        # Synchronous private API ingestion for deterministic ring test.
        run._ingest(delta("1")); run._ingest(delta("2")); run._ingest(delta("3")); run._ingest(done())
        self.assertEqual(len(run.frames), 2)
        with self.assertRaises(RunError) as gap:
            run.reader(1)
        self.assertEqual(gap.exception.code, "recovery_gap")
        self.assertEqual([read_frame(f)["seq"] for f in run.reader(2)], [3,4])
        now[0] = 6.
        with self.assertRaises(RunError) as expired:
            registry.find(1, run.request_id)
        self.assertEqual(expired.exception.code, "recovery_unavailable")
        self.assertEqual(run.bytes, 0)
        self.assertEqual(list(run.frames), [])

    def test_idle_live_worker_erases_expired_frames(self):
        registry = Registry(retention=.05, auto_expire=True)
        run = registry.begin(1, rid())
        run._ingest(delta("private fixture")); run._ingest(done())
        end = time.monotonic() + 2
        # No registry reads during this wait: expiry timer does the cleanup.
        while run.bytes and time.monotonic() < end:
            time.sleep(.02)
        self.assertEqual(run.bytes, 0)
        self.assertEqual(list(run.frames), [])
        self.assertNotIn(run.request_id, registry.runs)

    def test_http_auth_and_explicit_cursor(self):
        app = Flask(__name__)
        registry = Registry()
        def login_needed():
            uid = request.headers.get("fixture-user")
            return ((int(uid), "fixture"), None) if uid else (None, (jsonify(error="Please log in first."),401))
        register(SimpleNamespace(app=app, login_needed=login_needed), registry)
        run = registry.begin(1, rid())
        run._ingest(delta("private fixture")); run._ingest(done())
        client=app.test_client()
        path="/api/chat-v3/runs/"+run.request_id
        self.assertEqual(client.get(path+"/events").status_code,401)
        foreign=client.get(path+"/events",headers={"fixture-user":"2"})
        self.assertEqual(foreign.status_code,410)
        self.assertNotIn("private fixture",foreign.get_data(as_text=True))
        self.assertEqual(client.post(path+"/stop",headers={"fixture-user":"2"}).status_code,410)
        self.assertEqual(client.get(path+"/events?after=NaN",headers={"fixture-user":"1"}).status_code,400)
        self.assertEqual(client.get(path+"/events?after=3",headers={"fixture-user":"1"}).status_code,409)
        resp=client.get(path+"/events?after=1",headers={"fixture-user":"1","X-Aira-Owner":"1"})
        self.assertEqual(resp.status_code,200)
        self.assertNotIn("private fixture",resp.get_data(as_text=True))
        self.assertEqual(read_frame(resp.get_data(as_text=True))["seq"],2)
        self.assertEqual(client.post(path+"/stop",headers={"fixture-user":"1","X-Aira-Owner":"2"}).status_code,409)
        self.assertEqual(client.post(path+"/stop",headers={"fixture-user":"1"}).json["status"],"completed")

    def test_unstarted_reject_and_timeout(self):
        now=[0.]
        registry=Registry(clock=lambda:now[0], duration=5)
        run=registry.begin(1,rid())
        registry.abandon(run)
        self.assertFalse(registry.runs)
        run=registry.begin(1,rid())
        now[0]=5.
        with self.assertRaises(RunCancelled):
            run.checkpoint()
        self.assertEqual(read_frame(next(run.reader(0)))["status"],"failed")


if __name__ == "__main__":
    unittest.main()
