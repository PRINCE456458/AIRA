"""Opt-in, server-only OpenRouter catalog for zero-price text chat.

No arbitrary URLs, user-supplied credentials, auto routing, paid fallbacks,
provider plugins or hidden requests. Catalog failure closes model selection.
"""
from decimal import Decimal, InvalidOperation
import json
import os
import re
import threading
import time

import requests

from .chat_context import positive_int
from .contracts import Settings, OPENROUTER_ENDPOINT, AIError
from .engine import Engine

CATALOG_URL = "https://openrouter.ai/api/v1/models"
ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,90}/[A-Za-z0-9][A-Za-z0-9._:-]{0,110}$")
# Requested historical model labels; IDs are candidates, not claims of availability.
REQUESTED = (
    ("GPT-4o mini", "openai/gpt-4o-mini"),
    ("GPT-4o", "openai/gpt-4o"),
    ("Gemini 1.5 Flash", "google/gemini-flash-1.5"),
    ("Gemini 1.5 Pro", "google/gemini-pro-1.5"),
    ("Gemini 2.0 Flash", "google/gemini-2.0-flash-001"),
    ("Gemini 3.8 Flash", "google/gemini-3.8-flash"),
    ("Claude 3 Haiku", "anthropic/claude-3-haiku"),
    ("Claude 3.5 Sonnet", "anthropic/claude-3.5-sonnet"),
    ("DeepSeek Chat", "deepseek/deepseek-chat"),
    ("DeepSeek R1 Distill Qwen 32B", "deepseek/deepseek-r1-distill-qwen-32b"),
    ("Perplexity Sonar", "perplexity/sonar"),
    ("Perplexity Sonar Pro", "perplexity/sonar-pro"),
    ("Perplexity Sonar Reasoning", "perplexity/sonar-reasoning"),
    ("Perplexity Sonar Reasoning Pro", "perplexity/sonar-reasoning-pro"),
    ("Grok 3 Beta", "x-ai/grok-3-beta"),
    ("Grok 3 Mini Beta", "x-ai/grok-3-mini-beta"),
    ("Llama 3.1 70B", "meta-llama/llama-3.1-70b-instruct"),
    ("Llama 3.1 405B", "meta-llama/llama-3.1-405b-instruct"),
    ("Llama 3.3 70B Instruct", "meta-llama/llama-3.3-70b-instruct"),
    ("QwQ 32B", "qwen/qwq-32b"),
    ("Qwen 2.5 Coder 32B Instruct", "qwen/qwen-2.5-coder-32b-instruct"),
    ("Qwen3 32B", "qwen/qwen3-32b"),
    ("Sao Llama 3.1 Medium (provider ID unconfirmed)", ""),
    ("Sao LLM (provider ID unconfirmed)", ""),
    ("Llama 3.1 Planner (provider ID unconfirmed)", ""),
)


def _free(pricing):
    # Require explicit zero prompt/completion prices and zero for every other
    # supplied billing dimension. Unknown or malformed prices fail closed.
    if not isinstance(pricing, dict) or not {"prompt", "completion"} <= pricing.keys():
        return False
    try:
        return all(not isinstance(v, bool) and Decimal(str(v)).is_finite() and Decimal(str(v)) == 0
                   for v in pricing.values())
    except (InvalidOperation, ValueError, TypeError):
        return False


def parse_catalog(raw):
    if not isinstance(raw, dict) or not isinstance(raw.get("data"), list):
        raise AIError("Model catalog unavailable.")
    rows = {}
    for data in raw["data"][:3000]:
        if not isinstance(data, dict):
            continue
        mid = data.get("id")
        if not isinstance(mid, str) or not ID.fullmatch(mid):
            continue
        architecture = data.get("architecture")
        if not isinstance(architecture, dict) or "text" not in (architecture.get("output_modalities") or []) or "text" not in (architecture.get("input_modalities") or []):
            continue
        params = data.get("supported_parameters")
        if not isinstance(params, list) or "max_tokens" not in params:
            continue
        name = data.get("name") if isinstance(data.get("name"), str) else mid
        # Explicit :free variant plus zero pricing plus bounded generation
        # (max_tokens). Do not allow hidden model fallback or dynamic routers.
        free = mid.endswith(":free") and not mid.startswith("openrouter/") and _free(data.get("pricing"))
        top = data.get("top_provider") if isinstance(data.get("top_provider"), dict) else {}
        contexts = [n for n in (positive_int(data.get("context_length")), positive_int(top.get("context_length"))) if n]
        reasoning = data.get("reasoning") if isinstance(data.get("reasoning"), dict) else {}
        efforts = reasoning.get("supported_efforts")
        efforts = [x for x in ("low","medium","high") if isinstance(efforts,list) and x in efforts]
        tokenizer = architecture.get("tokenizer")
        rows[mid] = {"id": mid, "label": name[:150], "free": free,
                     "enabled": free, "status": "Free" if free else "Paid or not free-verified",
                     "context_length": min(contexts) if contexts else None,
                     "max_completion_tokens": positive_int(top.get("max_completion_tokens")),
                     "supported_parameters": [x for x in ("max_tokens","temperature","reasoning","reasoning_effort") if x in params],
                     "reasoning_efforts": efforts,
                     "tokenizer": tokenizer[:60] if isinstance(tokenizer,str) else None}
    return rows


class ModelHub:
    def __init__(self, key="", *, get=None, clock=time.monotonic, ttl=60):
        self.key = key
        self.get = get
        self.clock = clock
        self.ttl = ttl
        self.lock = threading.Lock()
        self.expires = 0
        self.rows = {}
        self.engines = {}

    @classmethod
    def load(cls, env=None):
        env = os.environ if env is None else env
        enabled = env.get("AIRA_MODEL_HUB_ENABLED", "").strip() == "1"
        key = env.get("AIRA_OPENROUTER_API_KEY", "").strip()
        # Preserve the owner's existing sensitive Preview setting without ever
        # using its production-scoped counterpart without a separate explicit
        # production opt-in. The canonical key wins; paid restrictions remain.
        target = env.get("VERCEL_ENV", "").strip()
        production_alias_opt_in = env.get("AIRA_MODEL_HUB_PRODUCTION_ALIAS_ENABLED", "").strip() == "1"
        if not key and (target == "preview" or (target == "production" and production_alias_opt_in)):
            key = env.get("AIRA_API_OPENROUTER", "").strip()
        return cls(key if enabled else "")

    def configured(self):
        return bool(self.key and len(self.key) <= 512 and not re.search(r"[\s\x00-\x1f\x7f]", self.key))

    def catalog(self):
        if not self.configured():
            return {}
        with self.lock:
            if self.expires > self.clock():
                return self.rows
            try:
                with (self.get or requests.get)(CATALOG_URL,
                        headers={"Authorization": "Bearer "+self.key, "Accept": "application/json"},
                        stream=True, timeout=(3, 8), allow_redirects=False) as response:
                    if response.status_code != 200:
                        raise AIError("Model catalog unavailable.")
                    chunks, size = [], 0
                    for chunk in response.iter_content(chunk_size=16384):
                        size += len(chunk)
                        if size > 4 * 1024 * 1024:
                            raise AIError("Model catalog too large.")
                        chunks.append(chunk)
                    self.rows = parse_catalog(json.loads(b"".join(chunks)))
                self.expires = self.clock() + self.ttl
                return self.rows
            except Exception:
                self.rows = {}
                self.expires = self.clock() + 10
                raise AIError("Could not verify the live model catalog. Try again shortly.") from None

    def options(self):
        rows = self.catalog()
        out = []
        listed = set()
        for name, mid in REQUESTED:
            free = rows.get(mid + ":free") if mid else None
            if free and free["enabled"]:
                out.append(dict(free, label=name))
                listed.add(free["id"])
            else:
                paid = rows.get(mid)
                out.append({"id": mid or name, "label": name, "enabled": False, "free": False,
                            "status": ("Not free-verified" if paid or free else "Not in verified catalog")})
        out.extend(row for mid, row in sorted(rows.items()) if row["enabled"] and mid not in listed)
        return out

    def engine(self, model, *, log):
        if not isinstance(model, str) or not ID.fullmatch(model):
            raise AIError("Select a model from the AIRA model catalog.")
        selected = self.catalog().get(model)
        if not selected or not selected["enabled"]:
            raise AIError("This model is not currently verified as free. Select an available free model.")
        cfg = Settings(OPENROUTER_ENDPOINT, self.key, model, "openrouter-free-v1", "bearer")
        if not cfg.ready():
            raise AIError("Model Hub is not configured.")
        # Reuse the transport for an explicitly selected model within this
        # worker. Otherwise each request discards the free provider's cooldown.
        # Catalog verification above still gates every request. Bounded cache;
        # no hidden routing or provider fallback.
        with self.lock:
            engine=self.engines.get(model)
            if engine is not None:
                return engine
            if len(self.engines)>=32:
                self.engines.pop(next(iter(self.engines)))
            engine=Engine(cfg, log=log)
            self.engines[model]=engine
            return engine
