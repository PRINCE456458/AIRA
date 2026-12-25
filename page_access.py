"""Shared content pages. Personal workspaces and platform operations stay separate."""

ROLE_IDS = {"viewer": 1, "editor": 2, "admin": 3}
PERMISSIONS = {
    "viewer": frozenset({"read"}),
    "editor": frozenset({"read", "create", "edit"}),
    "admin": frozenset({"read", "create", "edit", "delete", "manage_roles"}),
}

# SQLite cannot add a REFERENCES column with a non-null default to a populated
# table. Backfill old accounts and use the same default for every sign-up path.
ROLE_COLUMN = "INTEGER REFERENCES roles(id) ON DELETE RESTRICT CHECK(role_id IN (1,2,3))"
SCHEMA = [
    """CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
        CHECK ((id=1 AND name='viewer') OR (id=2 AND name='editor') OR (id=3 AND name='admin'))
    )""",
    "INSERT OR IGNORE INTO roles(id,name) VALUES (1,'viewer'),(2,'editor'),(3,'admin')",
    """CREATE TABLE IF NOT EXISTS content_pages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL, body TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )""",
]
AFTER_COLUMNS = [
    "CREATE INDEX IF NOT EXISTS users_role ON users(role_id)",
    """CREATE TRIGGER IF NOT EXISTS users_default_role AFTER INSERT ON users
       WHEN NEW.role_id IS NULL BEGIN
         UPDATE users SET role_id=1 WHERE id=NEW.id;
       END""",
    "UPDATE users SET role_id=1 WHERE role_id IS NULL",
    """CREATE TRIGGER IF NOT EXISTS users_require_role BEFORE UPDATE OF role_id ON users
       WHEN NEW.role_id IS NULL BEGIN
         SELECT RAISE(ABORT,'A user must have a role');
       END""",
]


CONTENT_COLUMNS = {
    "status":"TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending review','published','rejected'))",
    "actor_id":"INTEGER", "review_comment":"TEXT NOT NULL DEFAULT ''", "revision":"INTEGER NOT NULL DEFAULT 1",
}
WORKFLOW = [
    """CREATE TABLE IF NOT EXISTS page_events (
       id INTEGER PRIMARY KEY, page_id INTEGER NOT NULL, action TEXT NOT NULL,
       actor_id INTEGER, comment TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP)""",
    "CREATE INDEX IF NOT EXISTS history_by_page ON page_events(page_id,id)",
    """CREATE TRIGGER IF NOT EXISTS page_created AFTER INSERT ON content_pages BEGIN
       INSERT INTO page_events(page_id,action,actor_id) VALUES(NEW.id,'created',NEW.actor_id); END""",
    """CREATE TRIGGER IF NOT EXISTS page_changed AFTER UPDATE OF revision ON content_pages BEGIN
       INSERT INTO page_events(page_id,action,actor_id,comment) VALUES(NEW.id,
       CASE NEW.status WHEN 'draft' THEN 'edited' WHEN 'pending review' THEN 'submitted'
       WHEN 'published' THEN 'approved' ELSE 'rejected' END,NEW.actor_id,NEW.review_comment); END""",
]


def role_for(conn, user_id, owner_email):
    row = conn.execute(
        """SELECT r.name, u.email, u.google_sub, u.email_verified
           FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=?""",
        (user_id,)).fetchone()
    if not row:
        return None
    # Bootstrap through AIRA's existing verified Google owner, never first signup.
    if owner_email and row[2] and row[3] == 1 and (row[1] or "").lower() == owner_email:
        return "admin"
    return row[0]


def permissions(role):
    return PERMISSIONS.get(role, frozenset())


def page_json(row):
    return dict(zip(("id", "title", "body", "updated_at","status","comment","revision"), row))


def register(A):
    from functools import wraps

    def require(action):
        def decorate(handler):
            @wraps(handler)
            def checked(*args, **kwargs):
                user, error = A.login_needed()
                if error is not None:
                    return error
                with A.db() as conn:
                    role = role_for(conn, user[0], A.auth_google.admin_email())
                    if action not in permissions(role):
                        return A.jsonify(error="Permission denied."), 403
                    return handler(conn, user[0], *args, **kwargs)
            return checked
        return decorate

    def data():
        obj = A.request.get_json(silent=True)
        return obj if isinstance(obj, dict) else {}

    def valid(fields):
        return (bool(fields) and set(fields) <= {"title", "body"}
                and all(isinstance(v, str) for v in fields.values())
                and ("title" not in fields or 0 < len(fields["title"].strip()) <= 180)
                and len(fields.get("body", "")) <= 100000)

    @A.app.get("/api/pages")
    @require("read")
    def list_content_pages(conn, actor):
        rows = conn.execute("SELECT id,title,updated_at,status,revision FROM content_pages WHERE status='published' OR ? ORDER BY id DESC", (int("edit" in permissions(role_for(conn,actor,A.auth_google.admin_email()))),)).fetchall()
        return A.jsonify(pages=[dict(id=r[0], title=r[1], updated_at=r[2],status=r[3],revision=r[4]) for r in rows])

    @A.app.get("/api/pages/<int:page_id>")
    @require("read")
    def read_content_page(conn, actor, page_id):
        row = conn.execute("SELECT id,title,body,updated_at,status,review_comment,revision FROM content_pages WHERE id=?", (page_id,)).fetchone()
        if not row or (row[4]!="published" and "edit" not in permissions(role_for(conn,actor,A.auth_google.admin_email()))):
            return A.jsonify(error="Page not found."), 404
        return A.jsonify(page=page_json(row))

    @A.app.post("/api/pages")
    @require("create")
    def create_content_page(conn, actor):
        obj = data()
        if not valid(obj) or "title" not in obj:
            return A.jsonify(error="Provide a title and optional text body."), 400
        row = conn.execute(
            "INSERT INTO content_pages(title,body,actor_id) VALUES (?,?,?) RETURNING id,title,body,updated_at,status,review_comment,revision",
            (obj["title"].strip(), obj.get("body", ""),actor)).fetchone()
        return A.jsonify(page=page_json(row)), 201

    @A.app.patch("/api/pages/<int:page_id>")
    @require("edit")
    def edit_content_page(conn, actor, page_id):
        obj = data()
        if not valid(obj):
            return A.jsonify(error="Send title or body as text."), 400
        row = conn.execute(
            """UPDATE content_pages SET title=COALESCE(?,title),body=COALESCE(?,body),
               updated_at=CURRENT_TIMESTAMP,actor_id=?,status='draft',review_comment='',revision=revision+1
               WHERE id=? AND status!='pending review' RETURNING id,title,body,updated_at,status,review_comment,revision""",
            (obj["title"].strip() if "title" in obj else None, obj.get("body"), actor, page_id)).fetchone()
        if not row:
            return A.jsonify(error="Page not found."), 404
        return A.jsonify(page=page_json(row))

    @A.app.delete("/api/pages/<int:page_id>")
    @require("delete")
    def delete_content_page(conn, actor, page_id):
        if not conn.execute("DELETE FROM content_pages WHERE id=? RETURNING id", (page_id,)).fetchone():
            return A.jsonify(error="Page not found."), 404
        conn.execute("INSERT INTO page_events(page_id,action,actor_id) VALUES(?,'deleted',?)",(page_id,actor))
        return A.jsonify(ok=True)

    @A.app.put("/api/users/<int:user_id>/role")
    @require("manage_roles")
    def change_page_role(conn, actor, user_id):
        obj = data()
        role = obj.get("role")
        if set(obj) != {"role"} or not isinstance(role,str) or role not in ROLE_IDS:
            return A.jsonify(error="Choose admin, editor or viewer."), 400
        if actor == user_id or A.auth_google.is_admin(user_id):
            return A.jsonify(error="Cannot change your own or the site owner's role."), 403
        row = conn.execute("UPDATE users SET role_id=? WHERE id=? RETURNING id",
                           (ROLE_IDS[role], user_id)).fetchone()
        if not row:
            return A.jsonify(error="User not found."), 404
        return A.jsonify(id=user_id, role=role)

    @A.app.post("/api/pages/<int:page_id>/submit")
    @require("edit")
    def submit_content_page(conn, actor, page_id):
        row=conn.execute("""UPDATE content_pages SET status='pending review',actor_id=?,review_comment='',
            updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE id=? AND status IN ('draft','rejected')
            RETURNING revision""",(actor,page_id)).fetchone()
        if not row:
            return A.jsonify(error="Only a draft or rejected page can be submitted."),409
        return A.jsonify(status="pending review",revision=row[0])

    @A.app.post("/api/pages/<int:page_id>/review")
    @require("manage_roles")
    def review_content_page(conn, actor, page_id):
        d=data()
        action,note=d.get("action"),d.get("comment","")
        if (action not in ("approve","reject") or not isinstance(note,str) or len(note)>2000
            or type(d.get("revision")) is not int or (action=="reject" and not note.strip())):
            return A.jsonify(error="Supply the reviewed revision, decision and a reason for rejection."),400
        status="published" if action=="approve" else "rejected"
        row=conn.execute("""UPDATE content_pages SET status=?,actor_id=?,review_comment=?,
            updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE id=? AND status='pending review'
            AND revision=? RETURNING id""",(status,actor,note.strip(),page_id,d["revision"])).fetchone()
        if not row:
            return A.jsonify(error="Review is no longer current. Refresh the post."),409
        return A.jsonify(status=status)

    @A.app.get("/api/pages/<int:page_id>/history")
    @require("edit")
    def page_history(conn, actor, page_id):
        rows=conn.execute("SELECT action,actor_id,comment,created FROM page_events WHERE page_id=? ORDER BY id",(page_id,)).fetchall()
        return A.jsonify(events=[dict(zip(("action","actor","comment","created"),r)) for r in rows])

    @A.app.get("/posts")
    def public_posts():
        from html import escape
        with A.db() as conn:
            rows=conn.execute("SELECT title,body FROM content_pages WHERE status='published' ORDER BY updated_at DESC,id DESC").fetchall()
        posts="".join("<article><h2>"+escape(r[0])+"</h2><p>"+escape(r[1]).replace("\n","<br>")+"</p></article>" for r in rows)
        return A.Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AIRA | Posts</title><link rel="stylesheet" href="/static/tracker.css"><main><a href="/">AIRA</a><h1>Published posts</h1>'+(posts or '<p>No published posts yet.</p>')+'</main></html>',mimetype="text/html",headers={"Cache-Control":"no-store"})
