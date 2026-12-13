"""Persistent, account-owned static website workspaces for AIRA.

This first workspace runtime deliberately validates static web assets only. It does not
execute user-supplied shell commands or server-side code inside the Flask request process.
"""
import json
import re
import secrets
import time
from flask import jsonify, request

SCHEMA = [
    "CREATE TABLE IF NOT EXISTS site_workspaces (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL, files TEXT NOT NULL, created REAL NOT NULL, updated REAL NOT NULL)",
    "CREATE INDEX IF NOT EXISTS site_workspaces_user ON site_workspaces (user_id, updated)",
]
ALLOWED_EXT = {".html", ".htm", ".css", ".js", ".mjs", ".json", ".svg", ".txt", ".xml", ".webmanifest"}
MAX_FILES = 30
MAX_TOTAL = 650_000
MAX_FILE = 180_000
ID_RE = re.compile(r"^[a-f0-9]{20}$")

def _clean_files(value):
    if not isinstance(value, list) or not value or len(value) > MAX_FILES:
        return None, "A project must contain between 1 and 30 files."
    result, seen, total = [], set(), 0
    for item in value:
        if not isinstance(item, dict):
            return None, "One of the project files is invalid."
        path, content = item.get("path"), item.get("content")
        if not isinstance(path, str) or not isinstance(content, str):
            return None, "Each file needs a path and text content."
        path = path.replace("\\", "/").strip().lstrip("/")
        parts = path.split("/")
        if (not path or len(path) > 150 or any(p in ("", ".", "..") for p in parts)
                or not re.fullmatch(r"[A-Za-z0-9._/-]+", path)
                or path.rsplit(".", 1)[-1].lower() not in {x.lstrip(".") for x in ALLOWED_EXT}):
            return None, "Unsupported or unsafe file path: " + path[:80]
        key = path.lower()
        if key in seen:
            return None, "Duplicate file path: " + path
        seen.add(key)
        size = len(content.encode("utf-8"))
        if size > MAX_FILE:
            return None, path + " is too large (180 KB maximum)."
        total += size
        if total > MAX_TOTAL:
            return None, "The project exceeds the 650 KB total limit."
        result.append({"path": path, "content": content})
    if not any(x["path"].lower() == "index.html" for x in result):
        return None, "The project needs an index.html file."
    return result, None

def _checks(files):
    by_path = {x["path"].lower(): x for x in files}
    errors, warnings = [], []
    html = by_path["index.html"]["content"]
    if not re.search(r"<html[\s>]", html, re.I) or not re.search(r"</html\s*>", html, re.I):
        errors.append({"file":"index.html","message":"index.html needs a complete html document with opening and closing html tags."})
    if not re.search(r"<body[\s>]", html, re.I):
        warnings.append({"file":"index.html","message":"No body element was found."})
    if not re.search(r"<title[\s>]", html, re.I):
        warnings.append({"file":"index.html","message":"Add a page title for accessibility and browser tabs."})
    for file in files:
        path, content = file["path"], file["content"]
        if path.lower().endswith((".html", ".htm")):
            for attr in re.findall(r"(?:src|href)\s*=\s*['\"]([^'\"#?]+)", content, re.I):
                if attr.startswith(("http://","https://","mailto:","tel:","data:","javascript:","//")):
                    continue
                target = attr.split("?",1)[0].split("#",1)[0].lstrip("/")
                if target and target.lower() not in by_path and not target.startswith(("https:", "http:")):
                    warnings.append({"file":path,"message":"Referenced local file not found: " + target[:100]})
        if path.lower().endswith(".css"):
            if content.count("{") != content.count("}"):
                errors.append({"file":path,"message":"CSS braces are unbalanced."})
            if content.count("(") != content.count(")"):
                warnings.append({"file":path,"message":"CSS parentheses may be unbalanced."})
        if path.lower().endswith((".js",".mjs")) and re.search(r"\beval\s*\(|new\s+Function\s*\(", content):
            warnings.append({"file":path,"message":"Dynamic code execution was found. Review this code before publishing."})
    return {"ok": not errors, "errors": errors, "warnings": warnings,
            "summary": "Static checks passed." if not errors else "Fix the listed errors before publishing."}

def register(A):
    @A.app.post("/api/builder/workspaces")
    def create_workspace():
        user = A.current_user()
        if not user:
            return jsonify(error="Log in to save a website workspace."), 401
        data = request.get_json(silent=True) or {}
        files, error = _clean_files(data.get("files"))
        if error:
            return jsonify(error=error), 400
        title = " ".join(str(data.get("title") or "Untitled website").split())[:70] or "Untitled website"
        if A.too_many("site-workspace:" + str(user[0]), 20, 3600):
            return jsonify(error="Too many workspace changes. Try again later."), 429
        now, wid = time.time(), secrets.token_hex(10)
        with A.db() as conn:
            count = conn.execute("SELECT COUNT(*) FROM site_workspaces WHERE user_id = ?", (user[0],)).fetchone()[0]
            if count >= 20:
                return jsonify(error="You have reached the 20 saved website workspace limit. Delete an old project first."), 400
            conn.execute("INSERT INTO site_workspaces VALUES (?, ?, ?, ?, ?, ?)",
                         (wid, user[0], title, json.dumps(files, ensure_ascii=False), now, now))
        return jsonify(ok=True, id=wid, title=title, files=files, checks=_checks(files))

    @A.app.get("/api/builder/workspaces/<workspace_id>")
    def get_workspace(workspace_id):
        user = A.current_user()
        if not user:
            return jsonify(error="Log in to open saved website workspaces."), 401
        if not ID_RE.fullmatch(workspace_id or ""):
            return jsonify(error="Website workspace not found."), 404
        with A.db() as conn:
            row = conn.execute("SELECT id,title,files,updated FROM site_workspaces WHERE id=? AND user_id=?",
                               (workspace_id, user[0])).fetchone()
        if not row:
            return jsonify(error="Website workspace not found."), 404
        try:
            files = json.loads(row[2])
        except (ValueError, TypeError):
            return jsonify(error="This saved workspace could not be read."), 500
        return jsonify(ok=True, id=row[0], title=row[1], files=files, updated=row[3], checks=_checks(files))

    @A.app.put("/api/builder/workspaces/<workspace_id>")
    def update_workspace(workspace_id):
        user = A.current_user()
        if not user:
            return jsonify(error="Log in to save website changes."), 401
        if not ID_RE.fullmatch(workspace_id or ""):
            return jsonify(error="Website workspace not found."), 404
        data = request.get_json(silent=True) or {}
        files, error = _clean_files(data.get("files"))
        if error:
            return jsonify(error=error), 400
        title = " ".join(str(data.get("title") or "Untitled website").split())[:70] or "Untitled website"
        if A.too_many("site-workspace:" + str(user[0]), 40, 3600):
            return jsonify(error="Too many workspace changes. Try again later."), 429
        with A.db() as conn:
            cur = conn.execute("UPDATE site_workspaces SET title=?,files=?,updated=? WHERE id=? AND user_id=?",
                               (title, json.dumps(files, ensure_ascii=False), time.time(), workspace_id, user[0]))
            if not cur.rowcount:
                return jsonify(error="Website workspace not found."), 404
        return jsonify(ok=True, id=workspace_id, title=title, files=files, checks=_checks(files))

    @A.app.delete("/api/builder/workspaces/<workspace_id>")
    def delete_workspace(workspace_id):
        user = A.current_user()
        if not user:
            return jsonify(error="Log in to delete website workspaces."), 401
        if not ID_RE.fullmatch(workspace_id or ""):
            return jsonify(error="Website workspace not found."), 404
        if A.too_many("site-workspace-delete:" + str(user[0]), 30, 3600):
            return jsonify(error="Too many workspace deletions. Try again later."), 429
        with A.db() as conn:
            changed = conn.execute("DELETE FROM site_workspaces WHERE id = ? AND user_id = ?", (workspace_id, user[0])).rowcount
        if not changed:
            return jsonify(error="Website workspace not found."), 404
        return jsonify(ok=True, id=workspace_id)

    @A.app.post("/api/builder/check")
    def check_workspace():
        user = A.current_user()
        if not user:
            return jsonify(error="Log in to run project checks."), 401
        data = request.get_json(silent=True) or {}
        files, error = _clean_files(data.get("files"))
        if error:
            return jsonify(error=error), 400
        if A.too_many("site-check:" + str(user[0]), 30, 3600):
            return jsonify(error="Project check limit reached. Try again later."), 429
        return jsonify(ok=True, checks=_checks(files), files=len(files))
