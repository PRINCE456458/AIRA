"""Bounded, same-process chat recovery. No database or automatic new inference.

The registry retains *emitted* SSE frames for non-temporary signed-in runs only.
A single producer may outlive a disconnected response on a surviving worker.
Serverless freezes/restarts/worker routing can make a cursor unavailable; callers
must keep their visible partial reply and offer an explicit Retry/Continue.
"""
from collections import deque
import json
import re
import threading
import time

from flask import Response, jsonify, request
from .contracts import AIError


RUN_ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z")
TERMINAL = frozenset({"completed", "length_limited", "partial", "failed", "incomplete", "cancelled", "refused"})
KINDS = frozenset({"delta", "done", "meta", "context", "status"})
HEADERS = {"Cache-Control": "no-store, private", "X-Accel-Buffering": "no", "X-AIRA-Recovery": "same-worker-only"}


class RunError(Exception):
    """Static, public error messages only."""

    def __init__(self, status, message, code):
        super().__init__(message)
        self.status, self.code = status, code


class RunCancelled(AIError):
    """The request should stop before starting another operation."""


def _frame(raw):
    if not isinstance(raw, str) or not raw.endswith("\n\n"):
        raise ValueError("Invalid stream frame")
    # The producer emits exactly one typed JSON frame per yielded string.
    lines = raw.rstrip("\n").split("\n")
    kinds = [line[7:] for line in lines if line.startswith("event: ")]
    data = [line[6:] for line in lines if line.startswith("data: ")]
    if len(kinds) != 1 or len(data) != 1 or kinds[0] not in KINDS:
        raise ValueError("Invalid stream frame")
    payload = json.loads(data[0])
    if not isinstance(payload, dict):
        raise ValueError("Invalid stream payload")
    if kinds[0] == "delta" and not isinstance(payload.get("text"), str):
        raise ValueError("Invalid response delta")
    if kinds[0] == "done" and payload.get("status") not in TERMINAL:
        raise ValueError("Invalid response outcome")
    return kinds[0], payload


class Run:
    def __init__(self, owner, request_id, temporary, clock, duration, retention, max_bytes, max_frames,
                 on_finish=None):
        self.owner, self.request_id, self.temporary = owner, request_id, temporary
        self.clock, self.retention = clock, retention
        self.created = clock()
        self.deadline = self.created + duration
        self.max_bytes, self.max_frames = max_bytes, max_frames
        self.cancel = threading.Event()
        self.cv = threading.Condition(threading.RLock())
        self.frames = deque()
        self.bytes = self.seq = 0
        self.started = self.finished = False
        self.finished_at = None
        self.finish_status = None
        self.on_finish = on_finish

    def checkpoint(self):
        """Call before and after each tool and before additional model calls."""
        with self.cv:
            self._deadline_locked()
            if self.cancel.is_set():
                raise RunCancelled("Generation stopped or reached its time limit.")

    def _encode_locked(self, kind, payload):
        self.seq += 1
        value = dict(payload, run_id=self.request_id, seq=self.seq)
        return "id: %d\nevent: %s\ndata: %s\n\n" % (
            self.seq, kind, json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        )

    def _record_locked(self, kind, payload):
        frame = self._encode_locked(kind, payload)
        if not self.temporary:
            size = len(frame.encode("utf-8"))
            # A single oversized frame is rejected by the caller before here.
            self.frames.append((self.seq, frame, size))
            self.bytes += size
            while self.bytes > self.max_bytes or len(self.frames) > self.max_frames:
                self.bytes -= self.frames.popleft()[2]
        if kind == "done":
            self.finished, self.finished_at = True, self.clock()
            self.finish_status = payload["status"]
            if self.on_finish:
                self.on_finish(self)
        self.cv.notify_all()
        return frame

    def _terminate_locked(self, status, message, *, cancel=True):
        if self.finished:
            return None
        if cancel:
            self.cancel.set()
        return self._record_locked("done", {"status": status, "message": message})

    def _deadline_locked(self):
        if not self.finished and self.clock() >= self.deadline:
            return self._terminate_locked("partial" if self.seq else "failed",
                                          "Generation time limit reached. Keep the partial text and choose Retry or Continue.")
        return None

    def _ingest(self, raw):
        kind, payload = _frame(raw)
        if len(raw.encode("utf-8")) > self.max_bytes // 2:
            raise ValueError("Stream frame exceeds recovery capacity")
        with self.cv:
            self._deadline_locked()
            if self.finished or self.cancel.is_set():
                return None
            return self._record_locked(kind, payload)

    def stop(self):
        with self.cv:
            self._terminate_locked("cancelled", "Generation stopped. Partial text is preserved.")
            return self.finish_status

    def discard(self):
        with self.cv:
            self._terminate_locked("cancelled", "Generation was not started.")
            self.frames.clear()
            self.bytes = 0

    def is_active(self):
        with self.cv:
            self._deadline_locked()
            return not self.finished

    def expired(self, now):
        with self.cv:
            self._deadline_locked()
            return self.finished_at is not None and now - self.finished_at >= self.retention

    def _begin_producer(self):
        with self.cv:
            if self.started:
                raise RunError(409, "This request has already started. Do not send it again.", "duplicate_run")
            self.started = True

    def _produce(self, source):
        try:
            # No request-local state should be consulted inside this captured
            # generator. The app may explicitly supply a suitable app context.
            iterator = iter(source)
            while True:
                self.checkpoint()
                try:
                    raw = next(iterator)
                except StopIteration:
                    return
                self.checkpoint()
                if self._ingest(raw) is None:
                    return
                with self.cv:
                    terminal = self.finished
                if terminal:
                    # Finish the application's terminal yield so its finally
                    # block records completion instead of GeneratorExit.
                    next(iterator, None)
                    return
        except Exception:
            with self.cv:
                self._terminate_locked("partial" if self.seq else "failed",
                                       "The response ended unexpectedly. Choose Retry or Continue explicitly.")
        finally:
            try:
                if hasattr(source, "close"):
                    source.close()
            except Exception:
                pass
            with self.cv:
                self._terminate_locked("partial" if self.seq else "failed",
                                       "The response ended without a completion event. Choose Retry or Continue explicitly.")

    def start(self, source):
        """Exactly one normal-chat producer. It may survive a socket disconnect."""
        if self.temporary:
            return self._temporary(source)
        self._begin_producer()
        thread = threading.Thread(target=self._produce, args=(source,), daemon=True, name="aira-chat-stream")
        try:
            thread.start()
        except Exception:
            with self.cv:
                self._terminate_locked("failed", "Generation could not start. Try again explicitly.")
        return self.reader(0)

    def _temporary(self, source):
        # Temporary runs never buffer frames, even when complete. They still get
        # request IDs and cooperative stop/dedup while this process survives.
        self._begin_producer()
        try:
            iterator = iter(source)
            while True:
                self.checkpoint()
                try:
                    raw = next(iterator)
                except StopIteration:
                    break
                self.checkpoint()
                emitted = self._ingest(raw)
                if emitted is None:
                    return
                yield emitted
                with self.cv:
                    terminal = self.finished
                if terminal:
                    next(iterator, None)
                    return
            with self.cv:
                terminal = self._terminate_locked("partial" if self.seq else "failed",
                                                  "The response ended without a completion event.")
            if terminal:
                yield terminal
        except GeneratorExit:
            raise
        except Exception:
            with self.cv:
                terminal = self._terminate_locked("partial" if self.seq else "failed",
                                                  "The response ended unexpectedly.")
            if terminal:
                yield terminal
        finally:
            self.stop()
            try:
                if hasattr(source, "close"):
                    source.close()
            except Exception:
                pass

    def reader(self, after):
        if type(after) is not int or after < 0:
            raise RunError(400, "Invalid recovery cursor.", "invalid_cursor")
        with self.cv:
            self._deadline_locked()
            if self.temporary:
                raise RunError(410, "Temporary chat responses cannot be recovered.", "temporary_unsupported")
            if after > self.seq:
                raise RunError(409, "Recovery cursor is ahead of this worker. Keep the partial answer.", "invalid_cursor")
            if self.frames and after < self.frames[0][0] - 1:
                raise RunError(410, "Older response events expired. Keep the partial text and Retry or Continue explicitly.", "recovery_gap")

        def events():
            cursor = after
            heartbeat = self.clock()
            while True:
                with self.cv:
                    self._deadline_locked()
                    # Reader fell behind while producer filled the ring. Close
                    # without a fake terminal frame; upgraded clients require
                    # an actual contiguous sequence and explicit outcome.
                    if self.frames and cursor < self.frames[0][0] - 1:
                        return
                    pending = [(seq, frame) for seq, frame, _ in self.frames if seq > cursor]
                    if not pending:
                        if self.finished:
                            return
                        self.cv.wait(.4)
                        if self.clock() - heartbeat < 5:
                            continue
                        pending = []
                if pending:
                    for seq, frame in pending:
                        yield frame
                        cursor = seq
                    heartbeat = self.clock()
                else:
                    # SSE comment, no seq/delta; keeps intermediaries informed
                    # without synthetic progress or changing response content.
                    yield ": waiting\n\n"
                    heartbeat = self.clock()
        return events()


class Registry:
    def __init__(self, *, clock=time.monotonic, duration=48, retention=90,
                 max_runs=32, max_active_per_owner=2, max_bytes=2 * 1024 * 1024,
                 max_frames=9000, auto_expire=False):
        self.clock, self.duration, self.retention = clock, duration, retention
        self.max_runs, self.max_active_per_owner = max_runs, max_active_per_owner
        self.max_bytes, self.max_frames = max_bytes, max_frames
        self.lock = threading.RLock()
        self.runs = {}
        self.auto_expire = auto_expire

    @staticmethod
    def _timer(delay, callback, run):
        # Daemon timers do not keep a serverless worker alive. On a live idle
        # worker they clear retained output without relying on another request.
        worker = threading.Timer(delay, callback, args=(run,))
        worker.daemon = True
        worker.start()

    @staticmethod
    def _deadline(run):
        with run.cv:
            run._deadline_locked()

    def _arm_expiry(self, run):
        # Called while the per-run lock is held; only schedule, do not lock the
        # registry here (the registry has its own ordered lock).
        self._timer(self.retention + .05, self._erase_if_expired, run)

    def _erase_if_expired(self, run):
        with self.lock:
            if self.runs.get(run.request_id) is not run:
                return
            self._prune()

    def _prune(self):
        now = self.clock()
        for rid, run in list(self.runs.items()):
            if run.expired(now):
                # Clear emitted text when evicted even if some caller retains a
                # reference to this object.
                with run.cv:
                    run.frames.clear()
                    run.bytes = 0
                del self.runs[rid]

    def begin(self, owner, request_id, temporary=False):
        if owner is None or type(temporary) is not bool:
            raise RunError(401, "Sign in for a sequenced chat run.", "sign_in_required")
        if not isinstance(request_id, str) or not RUN_ID.fullmatch(request_id):
            raise RunError(400, "Invalid chat request ID.", "invalid_request_id")
        with self.lock:
            self._prune()
            previous = self.runs.get(request_id)
            if previous:
                # A foreign guessed ID receives no owner, state or content.
                if previous.owner != owner:
                    raise RunError(404, "Chat run unavailable.", "unavailable")
                raise RunError(409, "This request already exists. Recover it or Retry explicitly with a new request.", "duplicate_run")
            if len(self.runs) >= self.max_runs or sum(
                run.owner == owner and run.is_active() for run in self.runs.values()
            ) >= self.max_active_per_owner:
                raise RunError(429, "Too many active or retained chat runs. Wait briefly.", "run_capacity")
            run = Run(owner, request_id, temporary, self.clock, self.duration,
                      self.retention, self.max_bytes, self.max_frames,
                      on_finish=self._arm_expiry if self.auto_expire else None)
            self.runs[request_id] = run
            if self.auto_expire:
                self._timer(self.duration + .05, self._deadline, run)
            return run

    def abandon(self, run):
        """Release pre-inference reservation after a rejected request."""
        with self.lock:
            if self.runs.get(run.request_id) is run and not run.started:
                run.discard()
                del self.runs[run.request_id]

    def find(self, owner, request_id):
        with self.lock:
            self._prune()
            run = self.runs.get(request_id)
            if not run or run.owner != owner:
                raise RunError(410, "Chat run is unavailable on this worker or has expired. Keep the partial text; Retry or Continue explicitly.", "recovery_unavailable")
            return run

    def stream(self, run, source):
        return run.start(source)


REGISTRY = Registry(auto_expire=True)


def register(A, registry=REGISTRY):
    def identity():
        user, bad = A.login_needed()
        if bad:
            return None, bad
        expected = request.headers.get("X-Aira-Owner")
        if expected is not None and expected != str(user[0]):
            return None, (jsonify(error="Account changed. Refresh before recovering this run."), 409)
        return user[0], None

    def issue(err):
        response = jsonify(error=str(err), code=err.code)
        response.headers["Cache-Control"] = "no-store, private"
        return response, err.status

    @A.app.get("/api/chat-v3/runs/<request_id>/events")
    def chat_v3_run_events(request_id):
        owner, bad = identity()
        if bad:
            return bad
        raw = request.args.get("after", "0")
        if not isinstance(raw, str) or not raw.isascii() or not raw.isdecimal() or len(raw) > 10:
            return issue(RunError(400, "Invalid recovery cursor.", "invalid_cursor"))
        try:
            run = registry.find(owner, request_id)
            events = run.reader(int(raw))
            return Response(events, mimetype="text/event-stream", headers=HEADERS)
        except RunError as err:
            return issue(err)

    @A.app.post("/api/chat-v3/runs/<request_id>/stop")
    def chat_v3_run_stop(request_id):
        owner, bad = identity()
        if bad:
            return bad
        try:
            run = registry.find(owner, request_id)
            response = jsonify(ok=True, status=run.stop())
            response.headers["Cache-Control"] = "no-store, private"
            return response
        except RunError as err:
            return issue(err)
