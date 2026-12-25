"""Project tracker schema shared by the personal and team project APIs."""
from datetime import date


PROJECT_STATUSES = ("Active", "On hold", "Completed", "Archived")
TASK_STATUSES = ("Backlog", "In progress", "Completed")
PRIORITIES = ("Low", "Medium", "High")
PROJECT_COLUMNS = {
    "status": "TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','On hold','Completed','Archived'))",
    "due_date": "TEXT",
}
TASK_COLUMNS = {"description": "TEXT NOT NULL DEFAULT ''"}

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS task_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL REFERENCES team_tasks(id) ON DELETE CASCADE,
        author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        text TEXT NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 5000),
        created REAL NOT NULL DEFAULT (strftime('%s','now')),
        updated REAL NOT NULL DEFAULT (strftime('%s','now'))
    )""",
    "CREATE INDEX IF NOT EXISTS comments_by_task ON task_comments(task_id,created,id)",
    "CREATE INDEX IF NOT EXISTS comments_by_author ON task_comments(author_id)",
    "CREATE INDEX IF NOT EXISTS tasks_by_assignee ON team_tasks(assigned_to)",
    "CREATE INDEX IF NOT EXISTS projects_by_deadline ON projects(user_id,status,due_date)",
    # Pre-tracker databases have no foreign keys on projects/team_tasks.
    # Keep the same cleanup behavior there without rebuilding populated tables.
    """CREATE TRIGGER IF NOT EXISTS tracker_project_deleted AFTER DELETE ON projects
       BEGIN DELETE FROM team_tasks WHERE project_id=OLD.id; END""",
    """CREATE TRIGGER IF NOT EXISTS tracker_task_deleted AFTER DELETE ON team_tasks
       BEGIN DELETE FROM task_comments WHERE task_id=OLD.id; END""",
    """CREATE TRIGGER IF NOT EXISTS tracker_user_deleted BEFORE DELETE ON users
       BEGIN
         DELETE FROM projects WHERE user_id=OLD.id;
         UPDATE team_tasks SET assigned_to=NULL WHERE assigned_to=OLD.id;
         UPDATE task_comments SET author_id=NULL WHERE author_id=OLD.id;
       END""",
]

for table, columns, condition in (
    ("projects", "user_id", "NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id)"),
    ("team_tasks", "project_id,assigned_to", """NOT EXISTS(SELECT 1 FROM projects WHERE id=NEW.project_id)
        OR (NEW.assigned_to IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.assigned_to))"""),
    ("task_comments", "task_id,author_id", """NOT EXISTS(SELECT 1 FROM team_tasks WHERE id=NEW.task_id)
        OR (NEW.author_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.author_id))"""),
):
    for event, operation in (("insert", "INSERT"), ("update", "UPDATE OF " + columns)):
        SCHEMA.append(f"""CREATE TRIGGER IF NOT EXISTS tracker_{table}_{event}
            BEFORE {operation} ON {table} WHEN {condition}
            BEGIN SELECT RAISE(ABORT,'Missing tracker reference'); END""")

for table, columns in (
    ("projects", "name,user_id,instructions,status,due_date"),
    ("team_tasks", "title,description,priority,status,assigned_to,due_date,project_id,created_by"),
    ("task_comments", "text,author_id,task_id"),
):
    SCHEMA.append(f"""CREATE TRIGGER IF NOT EXISTS tracker_{table}_updated
        AFTER UPDATE OF {columns} ON {table} WHEN NEW.updated IS OLD.updated
        BEGIN UPDATE {table} SET updated=(julianday('now')-2440587.5)*86400.0 WHERE id=NEW.id; END""")


def valid_date(value):
    if value in (None, ""):
        return True
    try:
        return isinstance(value, str) and date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


PROJECTS_SQL = """CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    instructions TEXT,
    created REAL NOT NULL DEFAULT (strftime('%s','now')),
    updated REAL NOT NULL DEFAULT (strftime('%s','now')))"""

TEAM_TASKS_SQL = """CREATE TABLE IF NOT EXISTS team_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    created_by INTEGER NOT NULL,
    assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'Medium',
    status TEXT NOT NULL DEFAULT 'Backlog',
    due_date TEXT,
    created REAL NOT NULL DEFAULT (strftime('%s','now')),
    updated REAL NOT NULL DEFAULT (strftime('%s','now')))"""


def migrate(conn, add_columns, batch):
    add_columns(conn, "projects", PROJECT_COLUMNS)
    add_columns(conn, "team_tasks", TASK_COLUMNS)
    batch(conn, [(sql, ()) for sql in SCHEMA])
