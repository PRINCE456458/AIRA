"""GitHub App connection and repository browser for AIRA's cloud coding agent.

This phase only connects repositories and lists the permissions GitHub granted.
Code execution is intentionally not exposed by these routes; it belongs in a
separate, isolated runner added in the next phase.
"""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from urllib.parse import urlencode

import requests
from flask import jsonify, redirect, request

try:
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
except ImportError:  # The feature remains safely disabled if the dependency is absent.
    hashes = serialization = padding = None

_A = None
STATE_COOKIE = "aira_code_agent_state"
STATE_SECONDS = 600
INSTALL_ID_RE = re.compile(r"^[0-9]{1,20}$")
APP_SLUG_RE = re.compile(r"^[a-zA-Z0-9-]{1,100}$")

SCHEMA = [
    "CREATE TABLE IF NOT EXISTS code_agent_installations (user_id INTEGER PRIMARY KEY, installation_id TEXT NOT NULL, account_login TEXT NOT NULL, account_type TEXT NOT NULL, updated REAL NOT NULL)",
    "CREATE INDEX IF NOT EXISTS code_agent_installation_updated ON code_agent_installations (updated)",
]


class GitHubError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def _env(name):
    return os.environ.get(name, "").strip().strip("\\\"'").strip()


def _private_key_text():
    return _env("GITHUB_APP_PRIVATE_KEY").replace("\\n", "\n")


def configured():
    app_id = _env("GITHUB_APP_ID")
    slug = _env("GITHUB_APP_SLUG")
    secret = _env("SESSION_SECRET")
    key_text = _private_key_text()
    return bool(
        hashes and serialization and padding
        and app_id.isdigit() and 1 <= len(app_id) <= 20
        and APP_SLUG_RE.fullmatch(slug)
        and "BEGIN" in key_text and "PRIVATE KEY" in key_text
        and len(secret) >= 16
    )


def _b64(value):
    if isinstance(value, dict):
        value = json.dumps(value, separators=(",", ":")).encode("utf-8")
    elif isinstance(value, str):
        value = value.encode("utf-8")
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _state_signature(payload):
    key = hashlib.sha256(("aira-code-agent-state|" + _env("SESSION_SECRET")).encode()).digest()
    return _b64(hmac.new(key, payload.encode("ascii"), hashlib.sha256).digest())


def _make_state(value, user_id):
    payload = _b64({"s": value, "u": int(user_id), "t": int(time.time())})
    return payload + "." + _state_signature(payload)


def _read_state(value, user_id):
    try:
        payload, signature = value.split(".", 1)
        if not hmac.compare_digest(signature, _state_signature(payload)):
            return None
        raw = payload + "=" * (-len(payload) % 4)
        data = json.loads(base64.urlsafe_b64decode(raw.encode("ascii")))
        stamp = int(data["t"])
        if int(data["u"]) != int(user_id) or time.time() - stamp > STATE_SECONDS or stamp > time.time() + 30:
            return None
        return data if isinstance(data.get("s"), str) else None
    except (ValueError, TypeError, KeyError, json.JSONDecodeError):
        return None


def _app_jwt():
    if not configured():
        raise GitHubError("GitHub App integration is not configured yet.", 503)
    try:
        private_key = serialization.load_pem_private_key(_private_key_text().encode("utf-8"), password=None)
        now = int(time.time())
        head = _b64({"alg": "RS256", "typ": "JWT"})
        body = _b64({"iat": now - 60, "exp": now + 540, "iss": _env("GITHUB_APP_ID")})
        message = (head + "." + body).encode("ascii")
        signature = private_key.sign(message, padding.PKCS1v15(), hashes.SHA256())
        return head + "." + body + "." + _b64(signature)
    except Exception as error:
        # Do not return or log private-key parsing details to the browser.
        raise GitHubError("The GitHub App private key could not be loaded. Check its Vercel environment variable.", 503) from error


def _github(method, url, token, payload=None):
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "AIRA-Code-Agent",
    }
    try:
        reply = requests.request(method, url, headers=headers, json=payload, timeout=(6, 18))
    except requests.exceptions.RequestException as error:
        raise GitHubError("GitHub could not be reached. Please try again.", 503) from error
    try:
        data = reply.json() if reply.content else {}
    except ValueError:
        data = {}
    if not reply.ok:
        status = reply.status_code
        if status in (401, 404):
            message = "GitHub did not accept this installation. Reconnect the GitHub App and try again."
        elif status == 403:
            message = "GitHub denied this action. Check the GitHub App permissions and installation access."
        elif status == 429:
            message = "GitHub rate limit reached. Please try again later."
        else:
            message = "GitHub could not complete the request. Please try again."
        raise GitHubError(message, 503 if status >= 500 or status == 429 else status)
    return data


def _installation_token(installation_id):
    if not INSTALL_ID_RE.fullmatch(str(installation_id or "")):
        raise GitHubError("Invalid GitHub installation.", 400)
    data = _github(
        "POST",
        "https://api.github.com/app/installations/%s/access_tokens" % installation_id,
        _app_jwt(),
        {},
    )
    token = data.get("token") if isinstance(data, dict) else None
    if not isinstance(token, str) or not token:
        raise GitHubError("GitHub did not issue an installation token.", 502)
    return token


def _installation_details(installation_id):
    data = _github(
        "GET",
        "https://api.github.com/app/installations/%s" % installation_id,
        _app_jwt(),
    )
    account = data.get("account") if isinstance(data, dict) else None
    if not isinstance(account, dict) or not isinstance(account.get("login"), str):
        raise GitHubError("GitHub returned an incomplete installation record.", 502)
    # Creating an installation token verifies the installation is still active for this App.
    _installation_token(installation_id)
    return account


def _list_repositories(installation_id):
    installation = _github("GET", "https://api.github.com/app/installations/%s" % installation_id, _app_jwt())
    app_permissions = installation.get("permissions") if isinstance(installation, dict) and isinstance(installation.get("permissions"), dict) else {}
    token = _installation_token(installation_id)
    repos = []
    for page in range(1, 4):  # Cap the response at 300 repositories per request.
        data = _github(
            "GET",
            "https://api.github.com/installation/repositories?per_page=100&page=%s" % page,
            token,
        )
        items = data.get("repositories", []) if isinstance(data, dict) else []
        if not isinstance(items, list):
            break
        for repo in items:
            if not isinstance(repo, dict) or not isinstance(repo.get("full_name"), str):
                continue
            permissions = app_permissions
            repos.append({
                "full_name": repo["full_name"],
                "name": str(repo.get("name") or repo["full_name"].split("/")[-1])[:100],
                "private": bool(repo.get("private")),
                "description": str(repo.get("description") or "")[:240],
                "default_branch": str(repo.get("default_branch") or "main")[:100],
                "html_url": repo.get("html_url") if isinstance(repo.get("html_url"), str) else "",
                "permissions": {
                    "contents": permissions.get("contents", "none"),
                    "pull_requests": permissions.get("pull_requests", "none"),
                    "actions": permissions.get("actions", "none"),
                },
            })
        if len(items) < 100:
            break
    repos.sort(key=lambda item: item["full_name"].lower())
    return repos


def _connection(user_id):
    with _A.db() as conn:
        return conn.execute(
            "SELECT installation_id, account_login, account_type FROM code_agent_installations WHERE user_id = ?",
            (user_id,),
        ).fetchone()


def _api_error(error):
    return jsonify(error=str(error)), getattr(error, "status", 502)


def _back(result):
    response = redirect("/#/codeagent?github=" + result)
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(STATE_COOKIE, path="/api/code-agent/github")
    return response


def register(A):
    global _A
    _A = A
    app = A.app

    @app.get("/api/code-agent/status")
    def code_agent_status():
        user, bad = A.login_needed()
        if bad:
            return bad
        row = _connection(user[0])
        response = jsonify(
            configured=configured(),
            connected=bool(row),
            account=(row[1] if row else ""),
            accountType=(row[2] if row else ""),
            callbackUrl=request.url_root.rstrip("/") + "/api/code-agent/github/callback",
            setupUrl="https://github.com/apps/%s" % _env("GITHUB_APP_SLUG") if configured() else "",
            runnerReady=False,
        )
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/code-agent/github/connect")
    def code_agent_connect():
        user, bad = A.login_needed()
        if bad:
            return bad
        if not configured():
            return jsonify(error="GitHub App is not configured on AIRA yet."), 503
        if A.too_many("codeagent-connect:" + str(user[0]), 8, 600):
            return jsonify(error="Too many connection attempts. Please try again later."), 429
        state = secrets.token_urlsafe(32)
        url = "https://github.com/apps/%s/installations/new?%s" % (
            _env("GITHUB_APP_SLUG"), urlencode({"state": state})
        )
        response = redirect(url)
        response.set_cookie(
            STATE_COOKIE, _make_state(state, user[0]), max_age=STATE_SECONDS,
            httponly=True, secure=request.is_secure, samesite="Lax",
            path="/api/code-agent/github",
        )
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/code-agent/github/callback")
    def code_agent_callback():
        user, bad = A.login_needed()
        if bad:
            return _back("login-required")
        saved = _read_state(request.cookies.get(STATE_COOKIE, ""), user[0])
        given_state = request.args.get("state", "")
        installation_id = request.args.get("installation_id", "")
        action = request.args.get("setup_action", "")
        if not saved or not given_state or not hmac.compare_digest(saved["s"], given_state):
            return _back("state-error")
        if action not in ("install", "update") or not INSTALL_ID_RE.fullmatch(installation_id):
            return _back("cancelled")
        try:
            account = _installation_details(installation_id)
            with A.db() as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO code_agent_installations (user_id, installation_id, account_login, account_type, updated) VALUES (?, ?, ?, ?, ?)",
                    (user[0], installation_id, str(account.get("login") or "")[:100], str(account.get("type") or "User")[:30], time.time()),
                )
        except GitHubError as error:
            print("[code-agent] GitHub installation refused: %s" % error.status, flush=True)
            return _back("connect-error")
        return _back("connected")

    @app.get("/api/code-agent/repositories")
    def code_agent_repositories():
        user, bad = A.login_needed()
        if bad:
            return bad
        if A.too_many("codeagent-repositories:" + str(user[0]), 20, 60):
            return jsonify(error="Too many repository refreshes. Please wait a moment."), 429
        row = _connection(user[0])
        if not row:
            return jsonify(error="Connect a GitHub App installation first."), 409
        try:
            repositories = _list_repositories(row[0])
        except GitHubError as error:
            return _api_error(error)
        response = jsonify(account=row[1], repositories=repositories)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.post("/api/code-agent/github/disconnect")
    def code_agent_disconnect():
        user, bad = A.login_needed()
        if bad:
            return bad
        with A.db() as conn:
            conn.execute("DELETE FROM code_agent_installations WHERE user_id = ?", (user[0],))
        return jsonify(ok=True)
