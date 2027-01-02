"""Internal boundaries. No provider or wire contract is selected by default."""

from dataclasses import dataclass, field
from typing import Protocol, Iterator
import json
import os
import re
from urllib.parse import urlsplit


class AIError(Exception):
    """Only public, non-sensitive messages may cross the HTTP boundary."""


class CompletionLimited(AIError):
    """The configured provider reached a completion ceiling."""


class CompletionRefused(AIError):
    """The provider explicitly stopped for a content refusal."""


@dataclass(frozen=True)
class TurnRequest:
    system: str = field(repr=False)
    messages: list = field(repr=False)
    limit: int
    temperature: float
    effort: str | None = None
    retry_empty: bool = False
    supported_parameters: tuple | None = None
    reasoning_efforts: tuple = ()


@dataclass(frozen=True)
class Event:
    text: str = ""
    done: bool = False
    usage: dict | None = None


class Contract(Protocol):
    def encode(self, turn: TurnRequest, model: str) -> dict: ...
    def decode(self, response, checkpoint=None) -> Iterator[Event]: ...


MAX_BYTES = 2 * 1024 * 1024
MAX_FRAME_BYTES = 262144


def bounded_bytes(response, checkpoint=None):
    total = 0
    for chunk in response.iter_content(chunk_size=1024):
        # Heartbeats, incomplete frames and ordinary JSON may not produce an
        # Event for a long time. Enforce the caller's budget at the byte boundary.
        if checkpoint:
            checkpoint()
        total += len(chunk)
        if total > MAX_BYTES:
            raise AIError("API response exceeded the size limit.")
        yield chunk


class _VisibleTextGuard:
    """Only plain public text is supported by these HTTP codecs.

    Providers are expected to parse Harmony into messages. Reject raw control
    strings, including ones split over SSE frames, instead of guessing where a
    private channel ends. This is not a native Harmony tokenizer or tool runner.
    """

    markers = ("<|", "<think>", "</think>", "<thinking>", "</thinking>",
               "<analysis>", "</analysis>")

    def __init__(self):
        self.pending = ""

    def feed(self, text):
        candidate = self.pending + text
        folded = candidate.lower()
        if any(marker in folded for marker in self.markers):
            raise AIError("The provider returned an unsupported raw reasoning or control format. No private channel was displayed.")
        # Keep only a possible marker prefix. Never expose a partial delimiter.
        held = 0
        for marker in self.markers:
            for length in range(1, len(marker)):
                if folded.endswith(marker[:length]):
                    held = max(held, length)
        self.pending = candidate[-held:] if held else ""
        return candidate[:-held] if held else candidate

    def finish(self):
        text, self.pending = self.pending, ""
        if text and text not in ("<", "</"):
            raise AIError("The provider ended with an incomplete control format.")
        return text


def _public_part(part, channel, role="assistant", recipient=None):
    """Fail closed on explicit channel/recipient metadata; ignore private data."""
    return (channel in (None, "", "final") and role in (None, "", "assistant")
            and recipient in (None, "", "all", "user")
            and part.get("type") in (None, "text", "output_text"))


def _public_text(part, channel, role, recipient):
    if not _public_part(part, channel, role, recipient):
        return ""
    text = part.get("content")
    if text is None:
        return ""
    if isinstance(text, list):
        visible = []
        for item in text:
            if not isinstance(item, dict):
                raise AIError("Invalid API content.")
            # Typed reasoning / thinking blocks may have a text key as well.
            # Do not promote them merely because the field happens to be text.
            if not _public_part(item, item.get("channel", channel),
                                item.get("role", role), item.get("recipient", recipient)):
                continue
            if "text" not in item:
                continue
            if not isinstance(item["text"], str):
                raise AIError("Invalid API content.")
            visible.append(item["text"])
        return "".join(visible)
    if not isinstance(text, str):
        raise AIError("Invalid API content.")
    return text


class ExampleV1:
    """Opt-in development fixture format. Replace with the owner's codec when known."""

    def encode(self, turn, model):
        payload = dict(
            messages=[{"role": "system", "content": turn.system}, *turn.messages],
            stream=True,
            max_tokens=turn.limit,
            temperature=turn.temperature,
        )
        if model:
            payload["model"] = model
        return payload

    def _frames(self, response, checkpoint=None):
        kind = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
        if kind == "application/json":
            yield json.loads(b"".join(bounded_bytes(response, checkpoint))), True
            return
        if kind != "text/event-stream":
            raise AIError("Unsupported API response type.")
        pending = b""
        for block in bounded_bytes(response, checkpoint):
            lines = (pending + block).split(b"\n")
            pending = lines.pop()
            if len(pending) > MAX_FRAME_BYTES:
                raise AIError("Stream frame too large.")
            for line in lines:
                if len(line) > MAX_FRAME_BYTES:
                    raise AIError("Stream frame too large.")
                if line.startswith(b"data:"):
                    value = line[5:].strip()
                    if value == b"[DONE]":
                        yield None, True
                        return
                    if value:
                        yield json.loads(value), False
        if pending.strip():
            raise AIError("The stream ended in a partial frame.")

    def decode(self, response, checkpoint=None):
        yield from self._decode_frames(self._frames(response, checkpoint))

    def _decode_frames(self, frames):
        guard = _VisibleTextGuard()
        channel, role, recipient = None, "assistant", None
        for data, complete in frames:
            if data is None and complete:
                tail = guard.finish()
                if tail:
                    yield Event(tail)
                yield Event(done=True)
                return
            if not isinstance(data, dict) or data.get("error"):
                raise AIError("API returned an invalid or failed response.")
            usage = data.get("usage")
            if isinstance(usage, dict):
                counts = {key:usage[key] for key in ("prompt_tokens","completion_tokens","total_tokens")
                          if type(usage.get(key)) is int and 0 <= usage[key] <= 10_000_000}
                if counts:
                    yield Event(usage=counts)
            if complete and isinstance(data.get("reply"), str):
                if data.get("refusal"):
                    raise CompletionRefused("The model declined to complete this answer.")
                if _public_part(data, data.get("channel"), data.get("role"), data.get("recipient")):
                    text = guard.feed(data["reply"]) + guard.finish()
                    if text:
                        yield Event(text)
                yield Event(done=True)
                return
            choices = data.get("choices")
            if not choices and "usage" in data:
                continue
            if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
                raise AIError("API returned an invalid answer frame.")
            choice = choices[0]
            reason = choice.get("finish_reason")
            part = choice.get("message" if complete else "delta")
            if part is None:
                part = {}
            if not isinstance(part, dict):
                raise AIError("Invalid API content.")
            if reason in ("content_filter", "refusal") or part.get("refusal"):
                raise CompletionRefused("The model declined to complete this answer.")
            if reason not in (None, "stop", "length") or part.get("tool_calls") or part.get("function_call"):
                raise AIError("The API stopped before finishing its response.")
            # Some compatible providers send metadata once, then continue the
            # same channel over several deltas. An absent field does not reset
            # an explicit private channel to a public one.
            for envelope in (data, choice, part):
                if "channel" in envelope:
                    declared = envelope["channel"]
                    channel = declared if declared in ("analysis", "commentary", "final") else "unsupported"
                    # A newly declared public channel starts a new message;
                    # a tool recipient from an earlier channel cannot authorize it.
                    recipient = envelope.get("recipient")
                if "role" in envelope:
                    role = envelope["role"]
                if "recipient" in envelope:
                    recipient = envelope["recipient"]
            text = guard.feed(_public_text(part, channel, role, recipient))
            if text:
                yield Event(text)
            if reason == "length":
                raise CompletionLimited("The API reached its answer limit before completion.")
            if complete or reason == "stop":
                tail = guard.finish()
                if tail:
                    yield Event(tail)
                yield Event(done=True)
                return


GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions"
# Keep the first preview pilot limited to vetted plain-text model families; no
# hosted tools or arbitrary endpoints can be selected through this adapter.
GROQ_TEXT_MODELS = frozenset(("openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"))


class GroqV1(ExampleV1):
    """Groq Chat Completions API with explicitly hidden reasoning for GPT OSS."""

    def encode(self, turn, model):
        if model not in GROQ_TEXT_MODELS:
            raise AIError("The configured Groq model is not enabled for this pilot.")
        payload = super().encode(turn, model)
        payload["max_completion_tokens"] = min(8192, payload.pop("max_tokens"))
        if model.startswith("openai/gpt-oss-"):
            payload["include_reasoning"] = False
            payload["reasoning_effort"] = turn.effort if turn.effort in ("low", "medium", "high") else "medium"
        return payload


OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"


class OpenRouterFreeV1(ExampleV1):
    def encode(self, turn, model):
        if not model.endswith(":free") or model.startswith("openrouter/"):
            raise AIError("Only verified free models are allowed.")
        payload = super().encode(turn, model)
        payload["max_tokens"] = min(8192, turn.limit)
        if turn.supported_parameters is not None and "temperature" not in turn.supported_parameters:
            payload.pop("temperature", None)
        if (turn.supported_parameters and "reasoning" in turn.supported_parameters
                and turn.effort in turn.reasoning_efforts):
            payload["reasoning"] = {"effort": turn.effort, "exclude": True}
        # Price caps in USD per million tokens; no fallback model or plugins.
        payload["provider"] = {"allow_fallbacks": False, "data_collection": "deny",
                               "max_price": {"prompt": 0, "completion": 0, "request": 0}}
        return payload

    def decode_selected(self, response, model, checkpoint=None):
        expected = {model, model.removesuffix(":free")}
        def checked():
            confirmed = False
            for data, complete in self._frames(response, checkpoint):
                if isinstance(data, dict):
                    reported = data.get("model")
                    if reported is not None:
                        if not isinstance(reported, str) or reported not in expected:
                            raise AIError("The provider returned a different model. This answer was not accepted.")
                        confirmed = True
                    if data.get("choices") and not confirmed:
                        raise AIError("The provider did not identify the selected model.")
                yield data, complete
        yield from self._decode_frames(checked())


CONTRACTS: dict[str, Contract] = {"example-v1": ExampleV1(), "groq-v1": GroqV1(),
                                  "openrouter-free-v1": OpenRouterFreeV1()}


@dataclass(frozen=True)
class Settings:
    endpoint: str = field(default="", repr=False)
    key: str = field(default="", repr=False)
    model: str = field(default="", repr=False)
    contract: str = ""
    auth: str = ""
    development: bool = False
    allow_guest: bool = False
    retry_safe: bool = False

    @classmethod
    def load(cls, env=None):
        env = os.environ if env is None else env
        get = lambda name: env.get("AIRA_" + name, "").strip()
        dev = get("ENV") == "development" and not (
            env.get("VERCEL") or env.get("VERCEL_ENV")
        )
        return cls(
            get("API_URL"),
            get("API_KEY"),
            get("API_MODEL"),
            get("API_CONTRACT"),
            get("API_AUTH"),
            dev,
            get("ALLOW_GUEST_CHAT") == "1",
            get("API_RETRY_SAFE") == "1",
        )

    @classmethod
    def groq_preview(cls, env=None):
        """Owner-opted-in, protected preview only. Never read or migrate production data."""
        env = os.environ if env is None else env
        get = lambda key: env.get(key, "").strip().strip("\"'").strip()
        if (get("VERCEL_ENV") != "preview" or get("AIRA_PREVIEW_GROQ") != "1"
                or get("VERCEL_GIT_COMMIT_REF") != "dev/aira-workspace-20261229"):
            return cls()
        base = get("AI_BASE_URL").rstrip("/")
        if base not in ("https://api.groq.com/openai/v1", GROQ_ENDPOINT):
            return cls()
        candidate = cls(GROQ_ENDPOINT, get("AI_API_KEY"), get("AI_MODEL"), "groq-v1", "bearer")
        return candidate if candidate.ready() else cls()

    @property
    def provider_name(self):
        return {"groq-v1": "groq", "openrouter-free-v1": "openrouter"}.get(self.contract, "custom")

    def ready(self):
        if self.contract == "mock":
            return self.development and not (self.key or self.endpoint)
        if self.contract == "openrouter-free-v1":
            if (self.endpoint != OPENROUTER_ENDPOINT or self.auth != "bearer"
                    or not self.model.endswith(":free") or self.model.startswith("openrouter/")
                    or self.allow_guest or self.retry_safe):
                return False
        if self.contract == "groq-v1":
            if (self.endpoint != GROQ_ENDPOINT or self.auth != "bearer"
                    or self.model not in GROQ_TEXT_MODELS or self.allow_guest or self.retry_safe):
                return False
        if self.contract not in CONTRACTS or self.auth not in (
            "none",
            "bearer",
            "x-api-key",
        ):
            return False
        if (self.auth == "none") != (not self.key) or re.search(
            r"[\x00-\x1f\x7f]", self.key
        ):
            return False
        try:
            url = urlsplit(self.endpoint)
            local = url.hostname in ("localhost", "127.0.0.1", "::1")
            return bool(
                url.hostname
                and url.username is None
                and url.port != 0
                and not re.search(r"[\\\s?#\x00-\x1f]", self.endpoint)
                and (
                    url.scheme == "https"
                    or (self.development and local and url.scheme == "http")
                )
            )
        except ValueError:
            return False

    def headers(self):
        headers = {
            "Accept": "text/event-stream, application/json",
            "Content-Type": "application/json",
        }
        if self.auth == "bearer":
            headers["Authorization"] = "Bearer " + self.key
        elif self.auth == "x-api-key":
            headers["X-API-Key"] = self.key
        return headers
