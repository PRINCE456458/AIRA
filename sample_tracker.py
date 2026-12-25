"""Generate and measure an isolated demo. Refuses to open an existing database."""

import argparse
import os
import time
import secrets
from pathlib import Path
from datetime import date, timedelta

SAMPLES = [
    (
        "Mobile checkout",
        "Active",
        ["Map checkout states", "Design payment sheet", "Test declined payments"],
        "Please keep the cart intact when a payment is declined. I added the retry case to QA.",
    ),
    (
        "Help center refresh",
        "Completed",
        [
            "Review support questions",
            "Rewrite setup guide",
            "Verify screenshots",
            "Publish translations",
        ],
        "Support confirmed that password recovery was the top search last month.",
    ),
    (
        "Partner API",
        "On hold",
        [
            "Agree on payload",
            "Draft API contract",
            "Add test fixtures",
            "Set up sandbox",
            "Run integration tests",
        ],
        "Waiting on the partner to confirm timezone handling before we lock the payload.",
    ),
    (
        "Accessibility audit",
        "Active",
        [
            "Check keyboard order",
            "Measure contrast",
            "Test screen reader",
            "Label icons",
            "Review zoom",
            "Verify fixes",
        ],
        None,
    ),
    (
        "Spring launch",
        "Active",
        [
            "Confirm launch date",
            "Plan creative",
            "Write email",
            "Review landing copy",
            "Schedule demo",
            "Test signup",
            "Publish announcement",
        ],
        None,
    ),
]


def generate(path, load):
    path = Path(path).resolve()
    path.touch(exist_ok=False)
    os.environ.update(DB_PATH=str(path), TURSO_DATABASE_URL="", TURSO_AUTH_TOKEN="", RESEND_API_KEY="")
    import app as A

    if A.CFG.turso_url or Path(A.CFG.db_path).resolve() != path:
        raise RuntimeError("Only a fresh local SQLite file is allowed")
    A.init_db()
    count = 200 if load else 5
    users = 50 if load else 5
    names = ["Zoë O’Neil & 李", "Aarav Singh", "Maya Chen", "Imran Ali", "Eva Brooks"]
    token = secrets.token_urlsafe(32)
    now = time.time()
    with A.db() as c:
        for n in range(users):
            c.execute(
                "INSERT INTO users(name,email,role_id) VALUES(?,?,?)",
                (
                    names[n % 5] + (" " + str(n // 5 + 1) if n >= 5 else ""),
                    f"studio+{n}@example.invalid",
                    3 if not n else 2,
                ),
            )
        password = os.getenv("DEMO_PASSWORD")
        if password and 8 <= len(password) <= 100:
            c.execute("UPDATE users SET pw=? WHERE id=1", (A.hash_password(password),))
        c.execute("INSERT INTO sessions VALUES(?,1,?)", (A.token_hash(token), now + 300))
        for i in range(count):
            name, status, titles, note = SAMPLES[i % 5]
            pid = f"{i+1:016x}"
            member = 2 + i % (users - 1)
            created = now - i * 86400
            c.execute(
                """INSERT INTO projects(id,user_id,name,status,due_date,created,updated)
                VALUES(?,1,?,?,?,?,?)""",
                (
                    pid,
                    name + (f" / {i//5+1}" if load else ""),
                    status,
                    (date.today() + timedelta(days=10 - i)).isoformat(),
                    created,
                    created,
                ),
            )
            c.execute("INSERT INTO team_members VALUES(?,?,'editor',?)", (pid, member, created))
            for j, title in enumerate(titles):
                state = (
                    "Completed"
                    if status == "Completed" or j == 0
                    else "In progress" if j == 1 else "Backlog"
                )
                tid = c.execute(
                    """INSERT INTO team_tasks(project_id,created_by,assigned_to,title,priority,status,created,updated)
                    VALUES(?,1,?,?,?,?,?,?)""",
                    (
                        pid,
                        member if j % 2 == 0 else 1,
                        title,
                        ["High", "Medium", "Low"][j % 3],
                        state,
                        created,
                        created,
                    ),
                ).lastrowid
                if note and j == 0:
                    c.execute(
                        "INSERT INTO task_comments(task_id,author_id,text) VALUES(?,?,?)",
                        (tid, member, note),
                    )
        assert not c.execute("PRAGMA foreign_key_check").fetchall()
    client = A.app.test_client()
    client.set_cookie("aira_session", token)

    def read(q):
        r = client.get("/api/tracker?" + q)
        assert r.status_code == 200, r.data
        return r.json

    d = read("")
    assert (d["total"], d["tasks"], d["active"], d["done"]) == (
        count,
        count * 5,
        count * 3 // 5,
        count * 8 // 5,
    ), d
    times = []
    ids = set()
    for page in range(1, (count + 11) // 12 + 1):
        t = time.perf_counter()
        data = read("page=" + str(page))
        times.append(round((time.perf_counter() - t) * 1000, 2))
        ids.update(r["id"] for r in data["rows"])
    assert len(ids) == count
    for status, expected in [
        ("Active", count * 3 // 5),
        ("Completed", count // 5),
        ("On hold", count // 5),
    ]:
        rows = read("all=1&status=" + status)["rows"]
        assert len(rows) == expected and all(r["status"] == status for r in rows)
    first = read("all=1")["rows"][0]
    day = time.strftime("%Y-%m-%d", time.gmtime(first["created"]))
    assert read("start=" + day + "&end=" + day)["total"] == 1
    with A.db() as c:
        c.execute("UPDATE team_tasks SET status='Completed' WHERE id=2")
    assert read("")["done"] == d["done"] + 1
    with A.db() as c:
        c.execute("UPDATE team_tasks SET status='In progress' WHERE id=2")
        c.execute("DELETE FROM sessions")
    print(
        users,
        "users",
        count,
        "projects",
        d["tasks"],
        "tasks",
        d["done"],
        "done",
        len(times),
        "pages, median / max ms",
        sorted(times)[len(times) // 2],
        max(times),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("path")
    parser.add_argument("--load", action="store_true")
    args = parser.parse_args()
    generate(args.path, args.load)
