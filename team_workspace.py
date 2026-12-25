"""Shared project task spaces for AIRA.

Team members can collaborate on a project's task board. Saved chats remain private
to their original owner; this module never exposes chat message contents.
"""
import hashlib
import tracker
import secrets
import time

from flask import Blueprint, jsonify, request


def register(app, db, login_needed, too_many, project_id_re):
    bp = Blueprint("aira_team_workspace", __name__)

    def access(conn, user_id, project_id):
        if not isinstance(project_id, str) or not project_id_re.match(project_id):
            return None, None
        project = conn.execute(
            "SELECT id, user_id, name, instructions, created, updated, status, due_date FROM projects WHERE id = ?",
            (project_id,),
        ).fetchone()
        if not project:
            return None, None
        if project[1] == user_id:
            return project, "owner"
        member = conn.execute(
            "SELECT role FROM team_members WHERE project_id = ? AND user_id = ?",
            (project_id, user_id),
        ).fetchone()
        return project, member[0] if member else None

    @bp.get("/api/team/projects")
    def list_team_projects():
        user, bad = login_needed()
        if bad:
            return bad
        with db() as conn:
            rows = conn.execute(
                "SELECT DISTINCT p.id, p.name, p.instructions, p.updated, "
                "CASE WHEN p.user_id = ? THEN 'owner' ELSE tm.role END, p.status, p.due_date, p.user_id, p.created "
                "FROM projects p LEFT JOIN team_members tm ON tm.project_id = p.id "
                "WHERE p.user_id = ? OR tm.user_id = ? ORDER BY p.updated DESC",
                (user[0], user[0], user[0]),
            ).fetchall()
        return jsonify(projects=[
            {"id": r[0], "name": r[1], "instructions": r[2] or "", "updated": r[3], "role": r[4],
             "status": r[5], "due_date": r[6], "owner_id": r[7], "created": r[8]}
            for r in rows
        ])

    @bp.get("/api/team/projects/<project_id>")
    def get_team_project(project_id):
        user, bad = login_needed()
        if bad:
            return bad
        with db() as conn:
            project, role = access(conn, user[0], project_id)
            if not project or not role:
                return jsonify(error="Team project not found or you do not have access."), 404
            tasks = conn.execute(
                "SELECT t.id, t.title, t.priority, t.status, t.due_date, t.assigned_to, "
                "COALESCE(NULLIF(assignee.name, ''), 'Team member'), t.description, t.created, t.updated "
                "FROM team_tasks t LEFT JOIN users assignee ON assignee.id = t.assigned_to "
                "WHERE t.project_id = ? ORDER BY CASE t.status WHEN 'In progress' THEN 0 "
                "WHEN 'Backlog' THEN 1 ELSE 2 END, t.updated DESC",
                (project_id,),
            ).fetchall()
            members = conn.execute(
                "SELECT u.id, COALESCE(NULLIF(u.name, ''), 'Team member'), "
                "CASE WHEN p.user_id = u.id THEN 'owner' ELSE tm.role END "
                "FROM projects p JOIN users u ON (u.id = p.user_id OR u.id IN "
                "(SELECT user_id FROM team_members WHERE project_id = p.id)) "
                "LEFT JOIN team_members tm ON tm.project_id = p.id AND tm.user_id = u.id "
                "WHERE p.id = ? ORDER BY CASE WHEN u.id = p.user_id THEN 0 ELSE 1 END, u.id",
                (project_id,),
            ).fetchall()
        return jsonify(
            project={"id": project[0], "name": project[2], "instructions": project[3] or "", "role": role,
                     "owner_id": project[1], "created": project[4], "updated": project[5],
                     "status": project[6], "due_date": project[7]},
            tasks=[
                {"id": t[0], "title": t[1], "priority": t[2], "status": t[3], "due_date": t[4],
                 "assigned_to": t[5], "assignee": t[6], "description": t[7],
                 "created": t[8], "updated": t[9], "project_id": project_id}
                for t in tasks
            ],
            members=[{"id": m[0], "name": m[1], "role": m[2]} for m in members],
        )

    @bp.post("/api/team/projects/<project_id>/invite")
    def create_team_invite(project_id):
        user, bad = login_needed()
        if bad:
            return bad
        if too_many("team-invite:" + str(user[0]), 10, 3600):
            return jsonify(error="Too many invite links created. Please try again later."), 429
        with db() as conn:
            project, role = access(conn, user[0], project_id)
            if not project or role != "owner":
                return jsonify(error="Only the project owner can invite team members."), 403
            count = conn.execute(
                "SELECT COUNT(*) FROM team_members WHERE project_id = ?", (project_id,)
            ).fetchone()[0]
            if count >= 5:
                return jsonify(error="This workspace has reached its five-member limit."), 400
            token = secrets.token_urlsafe(24)
            now = time.time()
            conn.execute(
                "INSERT INTO team_invites (token_hash, project_id, created_by, created, expires) "
                "VALUES (?, ?, ?, ?, ?)",
                (hashlib.sha256(token.encode()).hexdigest(), project_id, user[0], now, now + 7 * 86400),
            )
        return jsonify(invite_token=token, expires_in_days=7), 201

    @bp.post("/api/team/invites/accept")
    def accept_team_invite():
        user, bad = login_needed()
        if bad:
            return bad
        data = request.get_json(silent=True)
        token = data.get("token", "") if isinstance(data, dict) else ""
        if not isinstance(token, str) or len(token) < 20 or len(token) > 200:
            return jsonify(error="This invite link is not valid."), 400
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        now = time.time()
        with db() as conn:
            invite = conn.execute(
                "SELECT project_id, created_by, expires, used_by FROM team_invites WHERE token_hash = ?",
                (token_hash,),
            ).fetchone()
            if not invite or invite[2] < now or invite[3] is not None:
                return jsonify(error="This invite link has expired or has already been used."), 410
            if invite[1] == user[0]:
                return jsonify(error="You already own this workspace."), 400
            if not conn.execute("SELECT 1 FROM projects WHERE id = ?", (invite[0],)).fetchone():
                return jsonify(error="This project no longer exists."), 404
            existing = conn.execute(
                "SELECT 1 FROM team_members WHERE project_id = ? AND user_id = ?",
                (invite[0], user[0]),
            ).fetchone()
            if not existing:
                count = conn.execute(
                    "SELECT COUNT(*) FROM team_members WHERE project_id = ?", (invite[0],)
                ).fetchone()[0]
                if count >= 5:
                    return jsonify(error="This workspace has reached its five-member limit."), 400

            # Claim the invite before adding the member. Both writes share one atomic
            # database batch, and the membership insert is guarded by this request's claim.
            statements = [
                (
                    "UPDATE team_invites SET used_by = ?, used = ? "
                    "WHERE token_hash = ? AND used_by IS NULL AND expires >= ? "
                    "AND EXISTS (SELECT 1 FROM projects WHERE id = team_invites.project_id) "
                    "AND (EXISTS (SELECT 1 FROM team_members WHERE project_id = team_invites.project_id AND user_id = ?) "
                    "OR (SELECT COUNT(*) FROM team_members WHERE project_id = team_invites.project_id) < 5) "
                    "RETURNING project_id",
                    (user[0], now, token_hash, now, user[0]),
                ),
                (
                    "INSERT OR IGNORE INTO team_members (project_id, user_id, role, added) "
                    "SELECT project_id, ?, 'editor', ? FROM team_invites "
                    "WHERE token_hash = ? AND used_by = ? AND used = ? "
                    "AND NOT EXISTS (SELECT 1 FROM team_members WHERE project_id = team_invites.project_id AND user_id = ?)",
                    (user[0], now, token_hash, user[0], now, user[0]),
                ),
            ]
            if hasattr(conn, "batch"):
                results = conn.batch(statements)
            else:
                results = [conn.execute(sql, params) for sql, params in statements]
            claimed = results[0].fetchone() if results else None
            if not claimed:
                count = conn.execute(
                    "SELECT COUNT(*) FROM team_members WHERE project_id = ?", (invite[0],)
                ).fetchone()[0]
                if count >= 5 and not existing:
                    return jsonify(error="This workspace has reached its five-member limit."), 400
                return jsonify(error="This invite link has expired or has already been used."), 410
        return jsonify(ok=True, project_id=invite[0])

    def task_fields(data, creating=False):
        fields = {}
        if creating or "title" in data:
            title = data.get("title")
            if not isinstance(title, str) or not 1 <= len(title.strip()) <= 120:
                return None, "Use a task title of 1 to 120 characters."
            fields["title"] = " ".join(title.split())
        if creating or "description" in data:
            description = data.get("description", "")
            if not isinstance(description, str) or len(description) > 10000:
                return None, "Use a description of up to 10000 characters."
            fields["description"] = description
        if creating or "due_date" in data:
            if not tracker.valid_date(data.get("due_date")):
                return None, "Use a valid YYYY-MM-DD due date."
            fields["due_date"] = data.get("due_date") or None
        for key, options, default in (("status", tracker.TASK_STATUSES, "Backlog"),
                                      ("priority", tracker.PRIORITIES, "Medium")):
            if creating or key in data:
                if data.get(key, default) not in options:
                    return None, "Choose a valid task " + key + "."
                fields[key] = data.get(key, default)
        return fields, None

    @bp.post("/api/team/projects/<project_id>/tasks")
    def create_team_task(project_id):
        user, bad = login_needed()
        if bad:
            return bad
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify(error="Please provide task details."), 400
        fields, problem = task_fields(data, creating=True)
        if problem:
            return jsonify(error=problem), 400
        assigned_to = data.get("assigned_to")
        with db() as conn:
            project, role = access(conn, user[0], project_id)
            if not project or not role:
                return jsonify(error="Team project not found or you do not have access."), 404
            if role not in ("owner", "editor"):
                return jsonify(error="Read-only project."), 403
            if assigned_to not in (None, ""):
                try:
                    assigned_to = int(assigned_to)
                except (TypeError, ValueError):
                    return jsonify(error="Choose a valid team member."), 400
                valid_member = assigned_to == project[1] or conn.execute(
                    "SELECT 1 FROM team_members WHERE project_id = ? AND user_id = ?",
                    (project_id, assigned_to),
                ).fetchone()
                if not valid_member:
                    return jsonify(error="Assignee must belong to this workspace."), 400
            else:
                assigned_to = None
            now = time.time()
            cur = conn.execute(
                "INSERT INTO team_tasks (project_id, created_by, assigned_to, title, description, priority, status, due_date, created, updated) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (project_id, user[0], assigned_to, fields["title"], fields["description"],
                 fields["priority"], fields["status"], fields["due_date"], now, now),
            )
        return jsonify(ok=True, task_id=cur.lastrowid), 201

    @bp.patch("/api/team/tasks/<int:task_id>")
    def update_team_task(task_id):
        user, bad = login_needed()
        if bad:
            return bad
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify(error="Please provide task changes."), 400
        with db() as conn:
            task = conn.execute("SELECT project_id FROM team_tasks WHERE id = ?", (task_id,)).fetchone()
            if not task:
                return jsonify(error="Task not found."), 404
            project, role = access(conn, user[0], task[0])
            if not project or not role:
                return jsonify(error="Task not found or you do not have access."), 404
            if role not in ("owner", "editor"):
                return jsonify(error="Read-only project."), 403
            fields, problem = task_fields(data)
            if problem:
                return jsonify(error=problem), 400
            if "assigned_to" in data:
                value = data["assigned_to"]
                if value in (None, ""):
                    fields["assigned_to"] = None
                else:
                    try:
                        value = int(value)
                    except (TypeError, ValueError):
                        return jsonify(error="Choose a valid team member."), 400
                    valid_member = value == project[1] or conn.execute(
                        "SELECT 1 FROM team_members WHERE project_id = ? AND user_id = ?",
                        (task[0], value),
                    ).fetchone()
                    if not valid_member:
                        return jsonify(error="Assignee must belong to this workspace."), 400
                    fields["assigned_to"] = value
            if not fields:
                return jsonify(error="Nothing to update."), 400
            assignments = ", ".join(key + " = ?" for key in fields)
            conn.execute(
                "UPDATE team_tasks SET " + assignments + ", updated = ? WHERE id = ?",
                (*fields.values(), time.time(), task_id),
            )
        return jsonify(ok=True)

    @bp.delete("/api/team/tasks/<int:task_id>")
    def delete_team_task(task_id):
        user, bad = login_needed()
        if bad:
            return bad
        with db() as conn:
            task = conn.execute("SELECT project_id FROM team_tasks WHERE id = ?", (task_id,)).fetchone()
            if not task:
                return jsonify(error="Task not found."), 404
            project, role = access(conn, user[0], task[0])
            if not project or not role:
                return jsonify(error="Task not found or you do not have access."), 404
            if role not in ("owner", "editor"):
                return jsonify(error="Read-only project."), 403
            conn.execute("DELETE FROM team_tasks WHERE id = ?", (task_id,))
        return jsonify(ok=True)

    @bp.delete("/api/team/projects/<project_id>/members/<int:member_id>")
    def remove_team_member(project_id, member_id):
        user, bad = login_needed()
        if bad:
            return bad
        with db() as conn:
            project, role = access(conn, user[0], project_id)
            if not project or role != "owner":
                return jsonify(error="Only the project owner can remove team members."), 403
            if member_id == project[1]:
                return jsonify(error="The owner cannot remove themselves."), 400
            conn.execute(
                "DELETE FROM team_members WHERE project_id = ? AND user_id = ?",
                (project_id, member_id),
            )
            conn.execute(
                "UPDATE team_tasks SET assigned_to = NULL WHERE project_id = ? AND assigned_to = ?",
                (project_id, member_id),
            )
        return jsonify(ok=True)

    @bp.route("/api/team/tasks/<int:task_id>/comments", methods=["GET", "POST"])
    @bp.route("/api/team/tasks/<int:task_id>/comments/<int:comment_id>", methods=["PATCH", "DELETE"])
    def task_comments(task_id, comment_id=None):
        user, bad = login_needed()
        if bad:
            return bad
        with db() as conn:
            task = conn.execute("SELECT project_id FROM team_tasks WHERE id=?", (task_id,)).fetchone()
            project, role = access(conn, user[0], task[0]) if task else (None, None)
            if not project or not role:
                return jsonify(error="Task not found."), 404
            if request.method in ("GET", "HEAD"):
                rows = conn.execute(
                    "SELECT c.id,c.text,c.author_id,u.name,c.created,c.updated "
                    "FROM task_comments c LEFT JOIN users u ON u.id=c.author_id "
                    "WHERE c.task_id=? ORDER BY c.created,c.id", (task_id,)).fetchall()
                return jsonify(comments=[
                    {"id": r[0], "task_id": task_id, "text": r[1], "author_id": r[2],
                     "author": (r[3] or "Team member") if r[2] else "Deleted user",
                     "created": r[4], "updated": r[5]} for r in rows])
            if role not in ("editor", "owner"):
                return jsonify(error="Read-only project."), 403
            if request.method == "DELETE":
                removed = conn.execute(
                    "DELETE FROM task_comments WHERE id=? AND task_id=? AND (author_id=? OR ?='owner') RETURNING id",
                    (comment_id, task_id, user[0], role)).fetchone()
                if not removed:
                    return jsonify(error="Comment not found or not yours."), 404
                return jsonify(ok=True)
            data = request.get_json(silent=True)
            text = data.get("text") if isinstance(data, dict) else None
            if not isinstance(text, str) or not 1 <= len(text.strip()) <= 5000:
                return jsonify(error="Write a comment of 1 to 5000 characters."), 400
            now = time.time()
            if request.method == "POST":
                row = conn.execute(
                    "INSERT INTO task_comments(task_id,author_id,text,created,updated) VALUES (?,?,?,?,?) RETURNING id",
                    (task_id, user[0], text.strip(), now, now)).fetchone()
                return jsonify(comment_id=row[0]), 201
            changed = conn.execute(
                "UPDATE task_comments SET text=?,updated=? WHERE id=? AND task_id=? AND author_id=? RETURNING id",
                (text.strip(), now, comment_id, task_id, user[0])).fetchone()
            if not changed:
                return jsonify(error="Comment not found or not yours."), 404
            return jsonify(ok=True)

    app.register_blueprint(bp)

