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
TASK_SCHEMA = [
    "CREATE TABLE IF NOT EXISTS code_agent_tasks (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, installation_id TEXT NOT NULL, repo_full_name TEXT NOT NULL, base_branch TEXT NOT NULL, task_branch TEXT NOT NULL, task_text TEXT NOT NULL, status TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', plan_json TEXT NOT NULL DEFAULT '[]', patches_json TEXT NOT NULL DEFAULT '[]', created REAL NOT NULL, updated REAL NOT NULL)",
    "CREATE INDEX IF NOT EXISTS code_agent_tasks_user_updated ON code_agent_tasks (user_id, updated)",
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


def _task_row(user_id, task_id):
    with _A.db() as conn:
        return conn.execute(
            "SELECT id, installation_id, repo_full_name, base_branch, task_branch, task_text, status, summary, plan_json, patches_json, created, updated FROM code_agent_tasks WHERE id = ? AND user_id = ?",
            (task_id, user_id),
        ).fetchone()


def _task_json(row):
    if not row:
        return None
    return {
        "id": row[0], "repository": row[2], "baseBranch": row[3],
        "branch": row[4], "task": row[5], "status": row[6],
        "summary": row[7], "plan": json.loads(row[8] or "[]"),
        "files": [{"path": item.get("path", ""), "reason": item.get("reason", ""), "content": item.get("content", "")}
                  for item in json.loads(row[9] or "[]")],
        "created": row[10], "updated": row[11],
    }


def _model_json(system, user_content, max_tokens=5000):
    if not _A.CFG.base_url or not _A.CFG.model:
        raise GitHubError("AIRA's AI provider is not configured.", 503)
    headers = {"Content-Type": "application/json"}
    if _A.CFG.api_key:
        headers["Authorization"] = "Bearer " + _A.CFG.api_key
    payload = {
        "model": _A.CFG.model, "stream": False, "temperature": 0.15,
        "max_tokens": max_tokens, "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user_content},
        ],
    }
    try:
        reply = requests.post(_A.CFG.base_url + "/chat/completions", headers=headers,
                              json=payload, timeout=(10, 100))
    except requests.exceptions.RequestException as error:
        raise GitHubError("AIRA's AI provider could not be reached.", 503) from error
    if not reply.ok:
        raise GitHubError("The AI provider could not generate a coding proposal (HTTP %s)." % reply.status_code, 502)
    try:
        content = reply.json()["choices"][0]["message"]["content"]
        if isinstance(content, list):
            content = "".join(part.get("text", "") for part in content if isinstance(part, dict))
        data = json.loads(content)
        if not isinstance(data, dict):
            raise ValueError("Expected an object")
        return data
    except (ValueError, KeyError, TypeError, IndexError) as error:
        raise GitHubError("The AI provider returned an invalid coding proposal. Please retry.", 502) from error


def _repo_for_installation(installation_id, full_name):
    for repo in _list_repositories(installation_id):
        if repo["full_name"].lower() == full_name.lower():
            return repo
    raise GitHubError("That repository is not available to the connected GitHub installation.", 403)


def _repo_tree(installation_id, full_name, branch):
    token = _installation_token(installation_id)
    encoded = requests.utils.quote(branch, safe="")
    branch_data = _github("GET", "https://api.github.com/repos/%s/branches/%s" % (full_name, encoded), token)
    commit = branch_data.get("commit", {}) if isinstance(branch_data, dict) else {}
    tree_sha = (commit.get("commit", {}).get("tree", {}) or {}).get("sha")
    if not tree_sha:
        raise GitHubError("GitHub could not identify the repository tree.", 502)
    tree = _github("GET", "https://api.github.com/repos/%s/git/trees/%s?recursive=1" % (full_name, tree_sha), token)
    if tree.get("truncated"):
        raise GitHubError("This repository is too large for the current coding-agent preview. Narrow the task or use a smaller repository.", 413)
    items = []
    for item in tree.get("tree", []):
        if not isinstance(item, dict) or item.get("type") != "blob":
            continue
        path = item.get("path", "")
        size = item.get("size", 0)
        if not isinstance(path, str) or len(path) > 300 or not isinstance(size, int):
            continue
        if size > 180000 or path.startswith((".git/", "node_modules/", "venv/", ".venv/", "dist/", "build/")):
            continue
        if path.lower().endswith((".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".css", ".json", ".md", ".txt", ".yml", ".yaml", ".toml")):
            items.append({"path": path, "size": size})
    return token, items


def _read_repo_file(token, full_name, branch, path):
    if path.startswith("/") or ".." in path.split("/") or "\\" in path:
        raise GitHubError("The AI selected an unsafe repository path.", 400)
    data = _github("GET", "https://api.github.com/repos/%s/contents/%s?ref=%s" % (
        full_name, requests.utils.quote(path, safe="/"), requests.utils.quote(branch, safe="")
    ), token)
    if data.get("type") != "file" or data.get("encoding") != "base64":
        raise GitHubError("A selected repository file could not be read.", 502)
    try:
        raw = base64.b64decode(data.get("content", "")).decode("utf-8")
    except (ValueError, UnicodeDecodeError) as error:
        raise GitHubError("A selected repository file is not UTF-8 text.", 415) from error
    if len(raw) > 180000:
        raise GitHubError("A selected repository file is too large to include.", 413)
    return raw


def _valid_patch_path(path):
    if not isinstance(path, str) or not path or len(path) > 240:
        return False
    parts = path.split("/")
    if path.startswith("/") or any(part in ("", ".", "..") for part in parts):
        return False
    lower = path.lower()
    blocked = (".env", "secrets", "credentials", "private_key", "id_rsa", ".pem")
    if any(part.lower().startswith(".env") or any(word in part.lower() for word in blocked) for part in parts):
        return False
    if lower.startswith(".github/workflows/") or lower.startswith(".git/"):
        return False
    return True


def _save_task(row, status, summary=None, plan=None, patches=None):
    with _A.db() as conn:
        conn.execute(
            "UPDATE code_agent_tasks SET status = ?, summary = ?, plan_json = ?, patches_json = ?, updated = ? WHERE id = ? AND user_id = ?",
            (status, summary if summary is not None else row[7],
             json.dumps(plan if plan is not None else json.loads(row[8] or "[]")),
             json.dumps(patches if patches is not None else json.loads(row[9] or "[]")),
             time.time(), row[0], row[1]),
        )


def _create_task(user, data):
    full_name = data.get("repository")
    task_text = data.get("task")
    if not isinstance(full_name, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}", full_name):
        raise GitHubError("Choose a valid connected repository.", 400)
    if not isinstance(task_text, str) or not 15 <= len(task_text.strip()) <= 4000:
        raise GitHubError("Describe the coding task in 15–4,000 characters.", 400)
    if A_TOO_MANY(user[0]):
        raise GitHubError("You have created too many coding tasks. Please wait before trying again.", 429)
    row = _connection(user[0])
    if not row:
        raise GitHubError("Connect GitHub before creating a coding task.", 409)
    repo = _repo_for_installation(row[0], full_name)
    base_branch = data.get("baseBranch") or repo["default_branch"]
    if not isinstance(base_branch, str) or not re.fullmatch(r"[A-Za-z0-9._/-]{1,120}", base_branch) or ".." in base_branch:
        raise GitHubError("Invalid base branch.", 400)
    token, tree = _repo_tree(row[0], full_name, base_branch)
    if not tree:
        raise GitHubError("No supported text files were found in this repository.", 422)
    task_id = uuid.uuid4().hex
    task_branch = "aira/agent-" + task_id[:12]
    now = time.time()
    with _A.db() as conn:
        conn.execute(
            "INSERT INTO code_agent_tasks (id,user_id,installation_id,repo_full_name,base_branch,task_branch,task_text,status,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (task_id, user[0], row[0], full_name, base_branch, task_branch, task_text.strip(), "planning", now, now),
        )
    try:
        selection = _model_json(
            'You are a senior software engineer. Select only the smallest set of source files needed for the task. Never select secrets, environment files, credentials, lockfiles, generated bundles, or GitHub workflow files. Return a JSON object with a files array (each item has path and reason) and a plan array of short strings. Choose at most 8 files and only paths present in the supplied tree. If no safe change is appropriate, return an empty files array and explain in plan.',
            json.dumps({"task": task_text.strip(), "repository": full_name, "branch": base_branch, "tree": tree[:1800]}, ensure_ascii=False),
            1800,
        )
        selected = selection.get("files", [])
        if not isinstance(selected, list) or len(selected) > 8:
            raise GitHubError("The AI returned an invalid file selection.", 502)
        tree_paths = {item["path"] for item in tree}
        files = []
        for item in selected:
            if not isinstance(item, dict) or item.get("path") not in tree_paths or not _valid_patch_path(item.get("path")):
                continue
            files.append({"path": item["path"], "reason": str(item.get("reason") or "")[:300],
                          "content": _read_repo_file(token, full_name, base_branch, item["path"])})
        if not files:
            raise GitHubError("The AI could not identify safe source files for this task. Try a more specific request.", 422)
        proposal = _model_json(
            "You are a careful coding agent. Return strict JSON with keys summary (string), plan (array of short strings), patches (array of objects with path, reason, content). Each patch content MUST be the complete replacement UTF-8 text of one supplied file, not a diff. Only edit supplied files. Preserve unrelated behavior, public APIs, routes and existing features. Do not add secrets, credentials, telemetry, external downloads, workflow files, deployment changes, or destructive operations. Do not claim tests were run. Make the smallest safe change. Return no markdown fences.",
            json.dumps({"task": task_text.strip(), "repository": full_name, "branch": base_branch, "files": files}, ensure_ascii=False),
            6500,
        )
        patches = proposal.get("patches", [])
        if not isinstance(patches, list) or not patches or len(patches) > 8:
            raise GitHubError("The AI did not produce a valid file patch proposal.", 502)
        allowed = {item["path"]: item["content"] for item in files}
        clean = []
        for patch in patches:
            if not isinstance(patch, dict) or patch.get("path") not in allowed or not _valid_patch_path(patch.get("path")):
                raise GitHubError("The AI proposed a file outside the reviewed source selection.", 502)
            content = patch.get("content")
            if not isinstance(content, str) or len(content) > 220000:
                raise GitHubError("The AI generated an invalid or oversized file.", 502)
            clean.append({"path": patch["path"], "reason": str(patch.get("reason") or "")[:300], "content": content})
        plan = proposal.get("plan", [])
        if not isinstance(plan, list):
            plan = []
        _save_task(_task_row(user[0], task_id), "awaiting_approval",
                   str(proposal.get("summary") or "AI generated a proposed code change.")[:1200],
                   [str(step)[:300] for step in plan[:12]], clean)
    except Exception:
        current = _task_row(user[0], task_id)
        if current:
            _save_task(current, "failed", "The coding proposal could not be generated. No repository files were changed.")
        raise
    return _task_json(_task_row(user[0], task_id))


def A_TOO_MANY(user_id):
    return _A.too_many("codeagent-task:" + str(user_id), 3, 3600)


def _apply_task(user, task_id):
    row = _task_row(user[0], task_id)
    if not row:
        raise GitHubError("Coding task not found.", 404)
    if row[6] != "awaiting_approval":
        raise GitHubError("This task is not awaiting approval.", 409)
    patches = json.loads(row[9] or "[]")
    if not patches or len(patches) > 8:
        raise GitHubError("This task has no valid patches to apply.", 409)
    repo = _repo_for_installation(row[1], row[2])
    token = _installation_token(row[1])
    # Create a new isolated branch from the selected base branch.
    base = _github("GET", "https://api.github.com/repos/%s/branches/%s" % (
        row[2], requests.utils.quote(row[3], safe="")
    ), token)
    base_sha = base.get("commit", {}).get("sha")
    if not base_sha:
        raise GitHubError("Could not resolve the base branch commit.", 502)
    ref = _github("POST", "https://api.github.com/repos/%s/git/refs" % row[2], token,
                  {"ref": "refs/heads/" + row[4], "sha": base_sha})
    if not ref.get("ref"):
        raise GitHubError("GitHub could not create the task branch.", 502)
    for patch in patches:
        if not _valid_patch_path(patch.get("path")):
            raise GitHubError("A proposed path is not allowed.", 400)
        existing = _github("GET", "https://api.github.com/repos/%s/contents/%s?ref=%s" % (
            row[2], requests.utils.quote(patch["path"], safe="/"), requests.utils.quote(row[4], safe="")
        ), token)
        if existing.get("type") != "file" or not existing.get("sha"):
            raise GitHubError("A proposed file changed or is no longer available. Regenerate the proposal.", 409)
        payload = {
            "message": "AIRA Code Agent: update " + patch["path"],
            "content": base64.b64encode(patch["content"].encode("utf-8")).decode("ascii"),
            "sha": existing["sha"], "branch": row[4],
        }
        _github("PUT", "https://api.github.com/repos/%s/contents/%s" % (
            row[2], requests.utils.quote(patch["path"], safe="/")
        ), token, payload)
    pr = _github("POST", "https://api.github.com/repos/%s/pulls" % row[2], token, {
        "title": "AIRA Code Agent: " + row[5][:150],
        "head": row[4], "base": row[3], "draft": True,
        "body": "## AIRA Code Agent proposal\n\n" + row[7] +
                "\n\nGenerated from task: " + row[5] +
                "\n\nThis is a draft pull request. Review the complete diff and run tests before merging.",
    })
    if not pr.get("html_url"):
        raise GitHubError("Changes were committed to the task branch, but GitHub did not create the draft pull request.", 502)
    _save_task(row, "pull_request_created", row[7], patches=json.loads(row[9] or "[]"))
    return {"task": _task_json(_task_row(user[0], task_id)), "pullRequest": pr["html_url"], "branch": row[4]}


def register_phase2(A):
    global _A
    _A = A
    app = A.app

    @app.post("/api/code-agent/tasks")
    def code_agent_create_task():
        user, bad = A.login_needed()
        if bad:
            return bad
        data = request.get_json(silent=True) or {}
        try:
            task = _create_task(user, data)
            response = jsonify(task=task)
            response.headers["Cache-Control"] = "no-store"
            return response, 201
        except GitHubError as error:
            return _api_error(error)

    @app.get("/api/code-agent/tasks")
    def code_agent_list_tasks():
        user, bad = A.login_needed()
        if bad:
            return bad
        with A.db() as conn:
            rows = conn.execute(
                "SELECT id, installation_id, repo_full_name, base_branch, task_branch, task_text, status, summary, plan_json, patches_json, created, updated FROM code_agent_tasks WHERE user_id = ? ORDER BY updated DESC LIMIT 30",
                (user[0],),
            ).fetchall()
        response = jsonify(tasks=[_task_json(row) for row in rows])
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/code-agent/tasks/<task_id>")
    def code_agent_get_task(task_id):
        user, bad = A.login_needed()
        if bad:
            return bad
        row = _task_row(user[0], task_id)
        if not row:
            return jsonify(error="Coding task not found."), 404
        response = jsonify(task=_task_json(row))
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.post("/api/code-agent/tasks/<task_id>/approve")
    def code_agent_approve_task(task_id):
        user, bad = A.login_needed()
        if bad:
            return bad
        if A.too_many("codeagent-approve:" + str(user[0]), 5, 3600):
            return jsonify(error="Too many approval attempts. Please wait."), 429
        try:
            result = _apply_task(user, task_id)
            response = jsonify(result)
            response.headers["Cache-Control"] = "no-store"
            return response
        except GitHubError as error:
            return _api_error(error)
