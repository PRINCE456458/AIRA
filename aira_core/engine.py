"""One configured transport. No routing, client credentials, or second reviewer."""

import threading
import time
import uuid
import math
import requests
from dataclasses import replace
from brain import retry_delay
from .contracts import CONTRACTS, AIError, CompletionLimited, CompletionRefused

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
                trace["transport_status"] = "timeout"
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
            can_recover = cfg.contract == "groq-v1" and turn.retry_empty
            leading = ""
            def recovery():
                # Same model, no tools or provider switch; one bounded read-only retry.
                trace["empty_reply_retry"] = True
                if trace.get("outcome")=="length_limited":trace.pop("outcome",None)
                retry_turn=replace(turn, effort="low", limit=min(turn.limit,4096),
                                   system=turn.system+"\nStart with a direct visible answer; provide useful completed output before optional elaboration.")
                return codec.encode(retry_turn,cfg.model)
            for attempt in range(2):
                delay = self.cooldown()
                if delay:
                    trace.update(retry_after_seconds=delay,transport_status="rate_limited")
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
                    trace["provider_http_status"] = status
                    if status == 429:
                        trace["transport_status"] = "rate_limited"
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
                        trace["transport_status"] = "provider_auth" if status in (401,403) else "provider_unavailable" if status>=500 else "provider_error"
                        # Do not echo the provider error body: it can include private request data.
                        if status in (401, 403):
                            message = "Provider authentication or access was refused. The site owner must check this model's server-side credential and permissions."
                        elif status == 402:
                            message = "The selected provider requires credits or payment. Choose an available free model; no paid fallback was used."
                        elif status in (400, 413, 422):
                            message = "The selected model rejected the request format or size. Try a smaller project or a compatible model; your full draft is kept."
                        elif status == 404:
                            message = "The selected model or API endpoint is unavailable. Choose another verified model or ask the owner to check the endpoint."
                        elif status >= 500:
                            message = "The model provider is temporarily unavailable. Try again later."
                        else:
                            message = "The selected provider rejected the request. Ask the owner to check its server configuration."
                        raise AIError(message + f" (HTTP {status}).")
                    else:
                        retry_no_text=False
                        events = (codec.decode_selected(response,cfg.model,remaining)
                                  if cfg.contract == "openrouter-free-v1" else codec.decode(response,remaining))
                        for event in events:
                            remaining()
                            if event.usage:
                                trace["provider_usage"] = event.usage
                            if event.text:
                                if first is None and not event.text.strip():
                                    leading=(leading+event.text)[-8192:]
                                    continue
                                visible=leading+event.text if first is None else event.text
                                leading=""
                                if first is None:
                                    first = round((self.clock() - start) * 1000)
                                count += len(visible)
                                yield visible
                            if event.done:
                                if not count:
                                    if can_recover and not attempt and remaining()>5:
                                        payload=recovery();leading="";retry_no_text=True;break
                                    raise AIError("The API returned no visible answer. Choose Try again to resend your complete prompt.")
                                outcome = "complete"
                                return
                        if retry_no_text:
                            continue
                        raise AIError(
                            "The connection ended before confirming the answer was complete."
                        )
                except CompletionLimited:
                    trace.update(outcome="length_limited")
                    if can_recover and not count and not attempt and remaining()>5:
                        payload=recovery();leading="";continue
                    raise
                except CompletionRefused:
                    trace["outcome"] = "refused"
                    raise
                except requests.ConnectTimeout:
                    trace["transport_status"] = "timeout"
                    if count or attempt or not cfg.retry_safe:
                        raise AIError("The API connection timed out.") from None
                    wait = 1
                except requests.Timeout:
                    trace["transport_status"] = "timeout"
                    raise AIError("The API response timed out.") from None
                except requests.ConnectionError:
                    # requests wraps some streaming read errors in ConnectionError.
                    # Never replay a potentially billed generation after a disconnect.
                    trace["transport_status"] = "connection_lost"
                    raise AIError("The API connection was interrupted. Try again.") from None
                finally:
                    if response is not None:
                        try:
                            response.close()
                        except Exception:
                            # Cleanup must not convert an already completed response
                            # into an apparently failed one or mask the true error.
                            self.log("warning", "ai_provider_response_close_failed", provider=cfg.provider_name)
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
                output_chars=count, empty_reply_retry=bool(trace.get("empty_reply_retry")),
                provider_usage=trace.get("provider_usage"), transport_status=trace.get("transport_status"),
                provider_http_status=trace.get("provider_http_status"),retry_after_seconds=trace.get("retry_after_seconds"),
            )
