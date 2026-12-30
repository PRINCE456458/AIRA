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


@dataclass(frozen=True)
class TurnRequest:
    system: str = field(repr=False)
    messages: list = field(repr=False)
    limit: int
    temperature: float
    effort: str | None = None
    retry_empty: bool = False


@dataclass(frozen=True)
class Event:
    text: str = ""
    done: bool = False


class Contract(Protocol):
    def encode(self, turn: TurnRequest, model: str) -> dict: ...
    def decode(self, response) -> Iterator[Event]: ...


MAX_BYTES = 2 * 1024 * 1024


def bounded_bytes(response):
    total = 0
    for chunk in response.iter_content(chunk_size=1024):
        total += len(chunk)
        if total > MAX_BYTES:
            raise AIError("API response exceeded the size limit.")
        yield chunk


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

    def _frames(self, response):
        kind = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
        if kind == "application/json":
            yield json.loads(b"".join(bounded_bytes(response))), True
            return
        if kind != "text/event-stream":
            raise AIError("Unsupported API response type.")
        pending = b""
        for block in bounded_bytes(response):
            lines = (pending + block).split(b"\n")
            pending = lines.pop()
            if len(pending) > 262144:
                raise AIError("Stream frame too large.")
            for line in lines:
                if line.startswith(b"data:"):
                    value = line[5:].strip()
                    if value == b"[DONE]":
                        yield None, True
                        return
                    if value:
                        yield json.loads(value), False
        if pending.strip():
            raise AIError("The stream ended in a partial frame.")

    def decode(self, response):
        for data, complete in self._frames(response):
            if data is None and complete:
                yield Event(done=True)
                return
            if not isinstance(data, dict) or data.get("error"):
                raise AIError("API returned an invalid or failed response.")
            if complete and isinstance(data.get("reply"), str):
                yield Event(data["reply"], True)
                return
            choices = data.get("choices")
            if not choices and "usage" in data:
                continue
            choice = choices[0]
            reason = choice.get("finish_reason")
            part = choice.get("message" if complete else "delta") or {}
            text = part.get("content") or ""
            if isinstance(text, list):
                text = "".join(
                    p["text"] for p in text if isinstance(p, dict) and "text" in p
                )
            if not isinstance(text, str):
                raise AIError("Invalid API content.")
            if text:
                yield Event(text)
            if reason == "length":
                raise CompletionLimited("The API reached its answer limit before completion.")
            if reason not in (None, "stop"):
                raise AIError("The API stopped before finishing its response.")
            if complete or reason == "stop":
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


CONTRACTS: dict[str, Contract] = {"example-v1": ExampleV1(), "groq-v1": GroqV1()}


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
        return "groq" if self.contract == "groq-v1" else "custom"

    def ready(self):
        if self.contract == "mock":
            return self.development and not (self.key or self.endpoint)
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
