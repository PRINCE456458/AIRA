"""Error logging and diagnosis for Aira. One JSON line per event on stderr (Vercel > Logs shows it).

Secrets are removed from everything that is logged or shown: the Turso token, API keys, session secrets,
"Bearer ..." headers and JWT-looking strings.
"""
import json
import math
import os
import re
import sqlite3
import sys
import time

from aira_core.server_secrets import NAMES as MOUNTED_SECRET_ENV

SECRET_ENV = (
    "AIRA_API_KEY", "AIRA_API_URL", "AIRA_API_MODEL",
    "TURSO_AUTH_TOKEN", "AIRA_PREVIEW_TURSO_TOKEN", "AIRA_PREVIEW_TURSO_URL", "AI_API_KEY", "AI_GEMINI_API_KEY",
    "AI_OPENROUTER_API_KEY", "AIRA_OPENROUTER_API_KEY", "AI_CEREBRAS_API_KEY",
    "GOOGLE_CLIENT_SECRET", "SESSION_SECRET", "IMAGE_API_KEY",
    "ADMIN_PASSWORD", "VERCEL_TOKEN", "AIRA_API_OPENROUTER", "SPACE_EMBEDDINGS_KEY",
    "RESEND_WEBHOOK_SECRET", "GOOGLE_REDIRECT_URI", "DEMO_PASSWORD",
) + MOUNTED_SECRET_ENV
# Credentials evolve independently of the logger. Match credential-like env names,
# not arbitrary public settings (for example TOKEN_LIMIT or PRICE_MONTHLY).
_SENSITIVE_ENV_NAME = re.compile(
    r"(?:^|_)(?:API_KEY|AUTH_TOKEN|ACCESS_TOKEN|REFRESH_TOKEN|TOKEN|SECRET|SECRET_KEY|"
    r"WEBHOOK_SECRET|CLIENT_SECRET|PASSWORD|PRIVATE_KEY|ENCRYPTION_KEY|SIGNING_KEY|"
    r"CREDENTIALS|EMBEDDINGS_KEY|MANAGED_KEY|NAMESPACE_KEY|CATALOG_KEY|TOKEN_KEY)$", re.I
)

_JWT = re.compile(r"eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}")
_BEARER = re.compile(r"""(?i)(bearer\s+|(?:auth[_-]?token|access[_-]?token|refresh[_-]?token|api[_-]?key|token|key|password|client[_-]?secret)\s*[=:]\s*)["']?[\w\-\.~+/=]{8,}""")
_PROVIDER = re.compile(r"(?<![\w-])(?:sk-(?:proj-|or-v1-|live-|test-)?[A-Za-z0-9_-]{24,}|AIza[0-9A-Za-z_-]{35}|(?:ghp_|gho_|ghu_|ghs_|github_pat_)[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{20,})")

last_problem = {}      # the most recent database problem seen by this running instance (shown on /status)


def redact(text):
    text = str(text)
    # Longest values first avoids leaving a suffix from overlapping keys.
    names = set(SECRET_ENV)
    names.update(name for name in os.environ if _SENSITIVE_ENV_NAME.search(name))
    values = {
        os.environ.get(name, "").strip().strip("\"'")
        for name in names
    }
    for value in sorted(values, key=len, reverse=True):
        if len(value) >= 6:
            text = text.replace(value, "***")
    text = _JWT.sub("***", text)
    text = _PROVIDER.sub("***", text)
    return _BEARER.sub(lambda m: m.group(1) + "***", text)


def log(level, event, **fields):
    """Print one JSON line. Never raises."""
    try:
        record = {"t": round(time.time(), 3), "level": redact(level), "event": redact(event)}
        for key, value in fields.items():
            if key in {"message","stack","trace","url","path","payload","detail","body","query","model"}:continue
            if key == "account":
                # Audit a signed-in action without storing the raw account ID.
                record["authenticated"] = value is not None
            elif key in {"status","elapsed_ms","first_token_ms","output_chars","empty_reply_retry","provider_http_status","retry_after_seconds"} and (type(value) in (int,bool) or (type(value) is float and math.isfinite(value)) or value is None):
                record[key]=value
            elif isinstance(value,str) and key in {"route","ref","exc","category","method","outcome","provider","kind","old","new","reason","transport_status"}:
                clean = redact(value)
                if clean != value:
                    record[key] = "redacted"
                elif re.fullmatch(r"[\w.-]{1,80}", clean):
                    record[key] = clean
        print(json.dumps(record, ensure_ascii=False), file=sys.stderr, flush=True)
    except Exception:
        pass


# category -> (HTTP status, what a visitor is told, advice for the owner)
CATEGORIES = {
    "network": (503, "Aira could not reach its database for a moment. Please try again.",
                "The server could not reach Turso (network problem, timeout or a connection that went stale). Check the Turso dashboard for an outage and that TURSO_DATABASE_URL is correct."),
    "busy": (503, "Aira's database is busy for a moment. Please try again.",
             "Turso answered 429/5xx (busy, rate-limited or restarting). Check the Turso dashboard for limits or an outage."),
    "auth": (503, "Aira's database connection needs attention from the site owner.",
             "Turso refused the login (401/403). TURSO_AUTH_TOKEN is wrong, expired or belongs to another database. Create a new token for THIS database and update it in Vercel, then redeploy."),
    "url": (503, "Aira's database connection needs attention from the site owner.",
            "Turso said the address is wrong (404/400). Check TURSO_DATABASE_URL: it looks like libsql://your-db-name-your-user.turso.io"),
    "sql": (503, "Aira had a problem saving or loading data. Please try again in a moment.",
            "The database answered but refused a command (see the 'message' field in the Vercel log line: for example a missing table or column)."),
    "code": (500, "Aira ran into an unexpected problem. Please try again in a moment.",
             "This is a bug in Aira's code, not the database. The Vercel log line with this ref has the traceback."),
}


def classify(error):
    """-> category name for an exception."""
    kind = getattr(error, "kind", None)
    if kind in CATEGORIES:
        return kind
    if isinstance(error, sqlite3.Error):
        return "sql"
    return "code"


def public_message(category, ref):
    return f"{CATEGORIES[category][1]} (ref {ref})"


def remember(category, error):
    last_problem.update(category=category, when=time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime()),
                        what=type(error).__name__)
