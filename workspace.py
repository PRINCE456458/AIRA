"""Workspace dashboard, reports, onboarding and email designs."""

import time
import json
from datetime import datetime, timezone, timedelta
from functools import wraps
from flask import request, jsonify, send_from_directory
import page_access

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS onboarding (
       user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
       company TEXT, team_size INTEGER, template TEXT, use_case TEXT, completed REAL)""",
    """CREATE TABLE IF NOT EXISTS email_templates (
       id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       name TEXT NOT NULL, html TEXT NOT NULL, blocks TEXT, updated REAL NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS templates_by_user ON email_templates(user_id,updated)",
    """CREATE TABLE IF NOT EXISTS alert_windows (
       user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, event_type TEXT NOT NULL,
       sent REAL NOT NULL, PRIMARY KEY(user_id,event_type))""",
    "CREATE INDEX IF NOT EXISTS tracker_created ON projects(user_id,created,id)",
]


def claim(conn, uid, event, now):
    return bool(
        conn.execute(
            """INSERT INTO alert_windows VALUES(?,?,?)
           ON CONFLICT(user_id,event_type) DO UPDATE SET sent=excluded.sent
           WHERE excluded.sent >= alert_windows.sent+60 RETURNING sent""",
            (uid, event, now),
        ).fetchone()
    )


def register(A):
    def guard(write=False):
        def decorate(fn):
            @wraps(fn)
            def run(*args, **kwargs):
                user, error = A.login_needed()
                if error:
                    return error
                with A.db() as c:
                    role = page_access.role_for(c, user[0], A.auth_google.admin_email())
                    if not role or (write and "edit" not in page_access.permissions(role)):
                        return jsonify(error="Permission denied."), 403
                    return fn(c, user[0], *args, **kwargs)

            return run

        return decorate

    @A.app.get("/tracker")
    def workspace_screen():
        return send_from_directory(A.PAGES_DIR, "tracker.html")

    @A.app.route("/api/onboarding", methods=["GET", "PUT"])
    @guard()
    def onboarding(c, uid):
        if request.method == "PUT":
            d = request.get_json(silent=True)
            if not isinstance(d, dict):
                return jsonify(error="Expected JSON."), 400
            name, size, template, use = (
                d.get(k) for k in ("company", "team_size", "template", "use_case")
            )
            if (
                not isinstance(name, str)
                or not 1 <= len(name.strip()) <= 120
                or type(size) != int
                or not 1 <= size <= 1000000
                or template not in ("Project manager", "Designer", "Developer", "Writer", "Other")
                or not isinstance(use, str)
                or not 1 <= len(use.strip()) <= 300
            ):
                return jsonify(error="Check company, size, template and use case."), 400
            c.execute(
                "INSERT OR REPLACE INTO onboarding VALUES(?,?,?,?,?,?)",
                (uid, name.strip(), size, template, use.strip(), time.time()),
            )
        row = c.execute(
            "SELECT company,team_size,template,use_case FROM onboarding WHERE user_id=?", (uid,)
        ).fetchone()
        return jsonify(
            profile=dict(zip(("company", "team_size", "template", "use_case"), row)) if row else None
        )

    @A.app.post("/api/alerts/claim")
    @guard()
    def claim_alert(c, uid):
        body = request.get_json(silent=True)
        event = body.get("event") if isinstance(body, dict) else None
        if event != "reminder":
            return jsonify(error="Unknown event."), 400
        return jsonify(show=claim(c, uid, event, time.time()), uid=uid)

    @A.app.get("/api/tracker")
    @guard()
    def dashboard_data(c, uid):
        from tracker import PROJECT_STATUSES

        q = request.args
        where = [
            "(p.user_id=? OR EXISTS(SELECT 1 FROM team_members m WHERE m.project_id=p.id AND m.user_id=?))"
        ]
        args = [uid, uid]
        if q.get("status"):
            if q["status"] not in PROJECT_STATUSES:
                return jsonify(error="Invalid status."), 400
            where.append("p.status=?")
            args.append(q["status"])
        try:
            page = max(1, min(100000, int(q.get("page", 1))))
            if q.get("start") and q.get("end") and q["start"] > q["end"]:
                raise ValueError
            for key, op in (("start", ">="), ("end", "<")):
                if q.get(key):
                    day = datetime.strptime(q[key], "%Y-%m-%d").replace(tzinfo=timezone.utc)
                    where.append("p.created" + op + "?")
                    args.append((day + timedelta(days=int(key == "end"))).timestamp())
        except (ValueError, OverflowError):
            return jsonify(error="Check date range and page."), 400
        clause = " WHERE " + " AND ".join(where)
        scope = """ FROM projects p LEFT JOIN users u ON p.user_id=u.id
            LEFT JOIN team_tasks t ON t.project_id=p.id """ + clause
        totals = c.execute(
            """SELECT count(distinct p.id),count(distinct CASE WHEN p.status='Active' THEN p.id END),
                          count(t.id),count(CASE WHEN t.status='Completed' THEN 1 END)""" + scope,
            args,
        ).fetchone()
        query = (
            """SELECT p.id,p.name,p.status,COALESCE(NULLIF(u.name,''),'Project owner'),p.due_date,
                 count(t.id),count(CASE WHEN t.status='Completed' THEN 1 END),p.created,p.user_id"""
            + scope
            + """
                 GROUP BY p.id ORDER BY p.created DESC,p.id"""
        )
        if q.get("all") != "1":
            query += " LIMIT 12 OFFSET ?"
            args.append((page - 1) * 12)
        names = ("id", "name", "status", "owner", "due_date", "tasks", "done", "created", "owner_id")
        return jsonify(
            rows=[dict(zip(names, r)) for r in c.execute(query, args).fetchall()],
            total=totals[0],
            active=totals[1],
            tasks=totals[2],
            done=totals[3],
            page=page,
        )

    @A.app.route("/api/templates", methods=["GET", "POST"])
    @guard(write=True)
    def templates(c, uid):
        if request.method == "POST":
            d = request.get_json(silent=True)
            if not isinstance(d, dict):
                return jsonify(error="Invalid template."), 400
            name, html, blocks = d.get("name"), d.get("html"), d.get("blocks")
            if (
                not isinstance(name, str)
                or not 1 <= len(name.strip()) <= 100
                or not isinstance(html, str)
                or not 1 <= len(html) <= 150000
                or (blocks is not None and (not isinstance(blocks, str) or len(blocks) > 150000))
            ):
                return jsonify(error="Provide a name and a template under 150,000 characters."), 400
            if blocks is not None:
                try:
                    parts = json.loads(blocks)
                    if (
                        not isinstance(parts, list)
                        or len(parts) > 500
                        or any(
                            not isinstance(part, dict)
                            or part.get("type")
                            not in ("Header", "Text block", "Image", "Button", "Footer")
                            or not isinstance(part.get("text"), str)
                            or not isinstance(part.get("url", ""), str)
                            for part in parts
                        )
                    ):
                        raise ValueError
                except (ValueError, RecursionError):
                    return jsonify(error="Invalid email sections."), 400
            if "id" in d and type(d["id"]) is not int:
                return jsonify(error="Invalid template ID."), 400
            if d.get("id"):
                row = c.execute(
                    "UPDATE email_templates SET name=?,html=?,blocks=?,updated=? WHERE user_id=? AND id=? RETURNING id",
                    (name, html, blocks, time.time(), uid, d["id"]),
                ).fetchone()
                if not row:
                    return jsonify(error="Template not found."), 404
            else:
                row = c.execute(
                    "INSERT INTO email_templates(user_id,name,html,blocks,updated) VALUES(?,?,?,?,?) RETURNING id",
                    (uid, name, html, blocks, time.time()),
                ).fetchone()
            return jsonify(id=row[0])
        rows = c.execute(
            "SELECT id,name,html,blocks FROM email_templates WHERE user_id=? ORDER BY updated DESC",
            (uid,),
        ).fetchall()
        return jsonify(templates=[dict(zip(("id", "name", "html", "blocks"), r)) for r in rows])
