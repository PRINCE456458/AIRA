"""One configured transport. No routing, client credentials, or second reviewer."""

import threading
import time
import uuid
import math
import requests
from brain import retry_delay
from .contracts import CONTRACTS, AIError

OFFLINE = "AIRA's custom API is not connected yet. Chat will be available after setup."
MOCK = "[DEVELOPMENT MOCK — no AI called] "


class Engine:
    def __init__(self, settings, *, log, post=None, clock=time.monotonic, budget=48):
        self.settings = settings
        self.log = log
        self.post = post
        self.clock = clock
        self.budget = budget
        self.lock = threading.Lock()
        self.until = 0

    def cooldown(self):
        with self.lock:
            return max(0, math.ceil(self.until - self.clock()))

    def stream(self, turn, trace=None, cancel=None):
        cfg = self.settings
        if not cfg.ready():
            raise AIError(OFFLINE)
        cancel = cancel or threading.Event()
        trace = trace if trace is not None else {}
        start = self.clock()

        def remaining():
            if cancel.is_set():
                raise AIError("Generation cancelled.")
            left = start + self.budget - self.clock()
            if left <= 0:
                raise AIError("The response timed out. Try again.")
            return left

        remaining()
        trace.update(provider=cfg.provider_name, fallback_used=False)
        if cfg.contract == "mock":
            trace.update(provider="development-mock", attempts=0)
            yield MOCK
            remaining()
            yield "Chat transport test complete."
            return

        codec = CONTRACTS[cfg.contract]
        headers = cfg.headers()
        if cfg.retry_safe:
            headers["Idempotency-Key"] = uuid.uuid4().hex
        first, count, outcome = None, 0, "failed"
        try:
            payload = codec.encode(turn, cfg.model)
            for attempt in range(2):
                delay = self.cooldown()
                if delay:
                    trace.update(retry_after_seconds=delay)
                    raise AIError(f"API is busy. Retry in {delay} seconds.")
                trace.update(attempts=attempt + 1)
                response = None
                wait = 0
                try:
                    left = remaining()
                    response = (self.post or requests.post)(
                        cfg.endpoint,
                        headers=headers,
                        json=payload,
                        allow_redirects=False,
                        stream=True,
                        timeout=(min(5, left), min(20, left)),
                    )
                    remaining()
                    status = response.status_code
                    if status == 429:
                        wait = retry_delay(response.headers.get("Retry-After", "3"))
                        with self.lock:
                            self.until = max(self.until, self.clock() + wait)
                        trace.update(retry_after_seconds=self.cooldown())
                        if (
                            not cfg.retry_safe
                            or attempt
                            or wait > 5
                            or wait >= remaining()
                        ):
                            raise AIError(
                                f"API is busy. Retry in {self.cooldown()} seconds."
                            )
                    elif status in (502, 503, 504) and cfg.retry_safe and not attempt:
                        wait = retry_delay(response.headers.get("Retry-After", "1"))
                    elif status != 200:
                        raise AIError(
                            "API rejected the request. Check server configuration or try later."
                        )
                    else:
                        for event in codec.decode(response):
                            remaining()
                            if event.text:
                                if first is None:
                                    first = round((self.clock() - start) * 1000)
                                count += len(event.text)
                                yield event.text
                            if event.done:
                                if not count:
                                    raise AIError("The API returned an empty answer.")
                                outcome = "complete"
                                return
                        raise AIError(
                            "The connection ended before confirming the answer was complete."
                        )
                except requests.ConnectTimeout:
                    if count or attempt or not cfg.retry_safe:
                        raise AIError("The API connection timed out.") from None
                    wait = 1
                except requests.Timeout:
                    raise AIError("The API response timed out.") from None
                finally:
                    if response is not None:
                        response.close()
                if wait > 5 or wait >= remaining():
                    raise AIError("API is temporarily unavailable. Try again later.")
                cancel.wait(wait)
                remaining()
        except GeneratorExit:
            outcome = "cancelled"
            raise
        except AIError:
            if cancel.is_set():
                outcome = "cancelled"
            elif count:
                outcome = "incomplete"
            raise
        except Exception:
            outcome = "incomplete" if count else "failed"
            raise AIError(
                "The API connection or response could not be processed."
            ) from None
        finally:
            elapsed = round((self.clock() - start) * 1000)
            trace.update(
                first_token_ms=first,
                provider_output_chars=count,
                provider_elapsed_ms=elapsed,
            )
            self.log(
                "info",
                "ai_provider_stream_complete",
                provider=cfg.provider_name,
                outcome=outcome,
                elapsed_ms=elapsed,
                first_token_ms=first,
                output_chars=count,
            )
