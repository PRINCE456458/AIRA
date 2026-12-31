"""Entitlements, content-free metering and local-only subscription simulation."""

import calendar
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import time
from flask import request, jsonify, has_request_context
from .contracts import AIError

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS feature_meter(
 user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,day TEXT,feature TEXT,kind TEXT,
 calls INTEGER DEFAULT 0, finished INTEGER DEFAULT 0, attempts INTEGER DEFAULT 0,
 input_est INTEGER DEFAULT 0,output_est INTEGER DEFAULT 0,elapsed_ms INTEGER DEFAULT 0,
 errors INTEGER DEFAULT 0,cancelled INTEGER DEFAULT 0,cost_nano INTEGER DEFAULT 0,unpriced INTEGER DEFAULT 0,
 PRIMARY KEY(user_id,day,feature,kind))""",
    """CREATE TABLE IF NOT EXISTS product_optin(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, since TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS product_activity(user_id INTEGER REFERENCES product_optin(user_id) ON DELETE CASCADE,
 day TEXT, feature TEXT, count INTEGER NOT NULL, PRIMARY KEY(user_id,day,feature))""",
]
EXPORT = {
    "usage_estimates": (
        "SELECT day,feature,kind,calls,finished,attempts,input_est,output_est,elapsed_ms,errors,cancelled,cost_nano,unpriced FROM feature_meter WHERE user_id=?",
        "day feature kind calls finished attempts input_est output_est elapsed_ms errors cancelled cost_nano unpriced".split(),
    ),
    "activity": (
        "SELECT day,feature,count FROM product_activity WHERE user_id=?",
        ["day", "feature", "count"],
    ),
    "product_consent": ("SELECT since FROM product_optin WHERE user_id=?", ["since"]),
    "receipts": (
        "SELECT i.id,i.amount,i.currency,i.status,i.created FROM invoices i JOIN subscriptions s ON s.id=i.subscription_id WHERE s.user_id=?",
        ["id", "paise", "currency", "status", "created"],
    ),
}


def catalogue():
    plans = json.loads(Path(__file__).with_name("plans.json").read_text())
    for slug, config in plans.items():
        for key, default in config.items():
            val = os.getenv("AIRA_PLAN_" + slug.upper() + "_" + key.upper())
            if val is None:
                continue
            if type(default) is bool and val in ("0", "1"):
                config[key] = val == "1"
            elif (
                type(default) is not bool
                and val.isascii()
                and val.isdecimal()
                and 0 < int(val) <= 100_000_000
            ):
                config[key] = int(val)
            else:
                raise ValueError("Invalid plan setting")
    plans["free"]["monthly_paise"] = 0
    return plans


PLANS = catalogue()


def testing(A):
    return (
        os.getenv("AIRA_ENV") == "development"
        and os.getenv("AIRA_TEST_BILLING") == "1"
        and not (os.getenv("VERCEL") or os.getenv("VERCEL_ENV") or A.CFG.turso_url)
        and A.CFG.api.contract in ("", "mock")
    )


def subscription(A, c, uid):
    if not testing(A):
        return "free", None
    row = c.execute(
        "SELECT plan_name,status,start_date,renewal_date FROM subscriptions WHERE id=? AND user_id=? AND payment_status='test'",
        ("sandbox-" + str(uid), uid),
    ).fetchone()
    if not row:
        return "free", None
    plan, status, started, end = row
    live = end > time.time() and status in ("test_active", "test_cancelled")
    return (plan if live and plan in PLANS else "free"), dict(
        plan=plan, status=status if live else "expired", started=started, end=end
    )


def limits(A, c, uid):
    return PLANS[subscription(A, c, uid)[0]]


def feature():
    if not has_request_context():
        return "agents"
    path = request.path
    for prefix, label in [
        ("/api/study", "study"),
        ("/api/agents", "agents"),
        ("/api/dot", "agents"),
        ("/api/research", "research"),
        ("/api/docs", "documents"),
        ("/api/write", "writing"),
        ("/api/spaces", "spaces"),
    ]:
        if path.startswith(prefix):
            return label
    return "work"


def rough(n):
    return (n + 3) // 4


def metered(A, uid, name, turn, trace, cancel, engine=None):
    """One reservation per logical call. Distinguish retries, cancellations and mocks."""
    settings = engine.settings if engine is not None else A.CFG.api
    engine = engine or A.CFG.engine
    if not uid or not settings.ready():
        yield from engine.stream(turn, trace, cancel)
        return
    is_mock = settings.contract == "mock"
    is_free = settings.contract == "openrouter-free-v1"
    key = (uid, A.today(), name, "mock" if is_mock else "custom")
    with A.db() as c:
        cap = limits(A, c, uid)["daily_calls"]
        ok = c.execute(
            """INSERT INTO feature_meter(user_id,day,feature,kind,calls)
            SELECT ?,?,?,?,1 WHERE COALESCE((SELECT SUM(calls) FROM feature_meter WHERE user_id=? AND day=?),0)<?
            ON CONFLICT(user_id,day,feature,kind) DO UPDATE SET calls=calls+1""",
            (*key, *key[:2], cap),
        ).rowcount
    if not ok:
        raise AIError("Daily API call limit reached. Try again tomorrow.")
    trace = trace if trace is not None else {}
    start = time.monotonic()
    failed = 1
    cancelled = 0
    length = 0
    # Do not count base64 payloads as text or persist the content.
    chars = len(turn.system)
    vision = False
    for m in turn.messages:
        x = m.get("content", "")
        if isinstance(x, str):
            chars += len(x)
        else:
            vision = True
            chars += sum(len(part.get("text", "")) for part in x)
    try:
        for piece in engine.stream(turn, trace, cancel):
            length += len(piece)
            yield piece
        failed = 0
    except GeneratorExit:
        failed = 0
        cancelled = 1
        raise
    finally:
        if cancel and cancel.is_set():
            failed = 0
            cancelled = 1
        elapsed = int((time.monotonic() - start) * 1000)
        nt, ot = rough(chars), rough(length)
        attempts = trace.get("attempts", 0)
        # Paise per million tokens multiplied by 10 = nano-rupees per token.
        rates = [
            os.getenv("AIRA_" + k + "_PAISE_PER_MILLION", "")
            for k in ("INPUT", "OUTPUT")
        ]
        if is_free:
            rates = ["0", "0"]
        known = (
            all(v.isascii() and v.isdecimal() and len(v) <= 8 for v in rates)
            and not vision
            and not failed
            and not cancelled
            and attempts == 1
        )
        cost = (
            (nt * int(rates[0]) + ot * int(rates[1])) * 10
            if known and not is_mock
            else 0
        )
        try:
            with A.db() as c:
                c.execute(
                    """UPDATE feature_meter SET finished=finished+1,attempts=attempts+?,input_est=input_est+?,
                  output_est=output_est+?,elapsed_ms=elapsed_ms+?,errors=errors+?,cancelled=cancelled+?,
                  cost_nano=cost_nano+?,unpriced=unpriced+? WHERE user_id=? AND day=? AND feature=? AND kind=?""",
                    (
                        attempts,
                        nt,
                        ot,
                        elapsed,
                        failed,
                        cancelled,
                        cost,
                        int(not known and not is_mock),
                        *key,
                    ),
                )
        except Exception:
            A.diag.log("error", "meter_update_failed")


def activity(A, uid, name):
    # The only inputs are server-defined feature names and account ids.
    try:
        with A.db() as c:
            c.execute(
                """INSERT INTO product_activity(user_id,day,feature,count)
              SELECT user_id,?,?,1 FROM product_optin WHERE user_id=?
              ON CONFLICT(user_id,day,feature) DO UPDATE SET count=count+1""",
                (A.today(), name, uid),
            )
    except Exception:
        A.diag.log("error", "activity_unavailable")


def overview(A, c, uid):
    plan, state = subscription(A, c, uid)
    today = A.today()
    usage = c.execute(
        "SELECT count FROM usage WHERE day=? AND who=?", (today, "u" + str(uid))
    ).fetchone()
    meter = [
        dict(zip(EXPORT["usage_estimates"][1], row))
        for row in c.execute(
            EXPORT["usage_estimates"][0] + " AND day=?", (uid, today)
        ).fetchall()
    ]
    for row in meter:
        row["inr"] = (
            None
            if row["unpriced"] or row["finished"] < row["calls"]
            else row["cost_nano"] / 1e9
        )
    consent = c.execute(
        "SELECT since FROM product_optin WHERE user_id=?", (uid,)
    ).fetchone()
    active = c.execute(
        "SELECT COUNT(DISTINCT day) FROM product_activity WHERE user_id=? AND day>=date(?,'-27 days')",
        (uid, today),
    ).fetchone()[0]
    return jsonify(
        plan=plan,
        subscription=state,
        testing=testing(A),
        plans={
            k: dict(v, daily_messages=min(A.CFG.user_per_day, v["daily_messages"]))
            for k, v in PLANS.items()
        },
        day=today,
        messages=usage[0] if usage else 0,
        limit=min(A.CFG.user_per_day, PLANS[plan]["daily_messages"]),
        meter=meter,
        analytics=bool(consent),
        active_days=active,
    )


def register(A):
    @A.app.get("/api/admin/retention")
    def cohorts():
        denied = A.admin_gate(True)
        if denied:
            return denied
        with A.db() as c:
            return jsonify(
                cohorts=[
                    dict(zip(("first_day", "users", "d1", "d7"), row))
                    for row in retention(c, A.today())
                ]
            )

    @A.app.route("/api/personal", methods=["GET", "POST"])
    def dashboard():
        user, err = A.login_needed()
        if err:
            return err
        uid = user[0]
        with A.db() as c:
            if request.method == "POST":
                d = request.get_json(silent=True)
                if (
                    not isinstance(d, dict)
                    or set(d) != {"analytics"}
                    or type(d["analytics"]) is not bool
                ):
                    return jsonify(error="Choose whether to share feature counts."), 400
                if d["analytics"]:
                    c.execute(
                        "INSERT OR IGNORE INTO product_optin VALUES (?,?)",
                        (uid, A.today()),
                    )
                else:
                    c.execute("DELETE FROM product_activity WHERE user_id=?", (uid,))
                    c.execute("DELETE FROM product_optin WHERE user_id=?", (uid,))
            return overview(A, c, uid)

    @A.app.post("/api/billing/simulate")
    def simulate():
        user, err = A.login_needed()
        if err:
            return err
        if not testing(A):
            return jsonify(error="Test billing is off."), 403
        d = request.get_json(silent=True)
        if (
            not isinstance(d, dict)
            or set(d) != {"action", "plan", "version", "confirm"}
            or d.get("confirm") is not True
            or not isinstance(d.get("plan"), str)
        ):
            return jsonify(error="Review and confirm a simulated change."), 400
        uid = user[0]
        sid = "sandbox-" + str(uid)
        now = datetime.now(timezone.utc)
        month = now.month % 12 + 1
        year = now.year + int(month == 1)
        end = now.replace(
            year=year,
            month=month,
            day=min(now.day, calendar.monthrange(year, month)[1]),
        ).timestamp()
        plan = d["plan"]
        action = d["action"]
        with A.db() as c:
            current, state = subscription(A, c, uid)
            if d["version"] != (state or {}).get("started"):
                return jsonify(error="Refresh the plan first."), 409
            if (
                action == "subscribe"
                and plan in PLANS
                and PLANS[plan]["monthly_paise"]
                and plan != current
            ):
                # Simulated invoices have their own status and id namespace.
                amount = PLANS[plan]["monthly_paise"]
                changed = c.execute(
                    """INSERT INTO subscriptions VALUES(?,?,?,?,?,?,'test','test_active')
                ON CONFLICT(id) DO UPDATE SET plan_name=excluded.plan_name,billing_cycle=excluded.billing_cycle,
                start_date=excluded.start_date,renewal_date=excluded.renewal_date,status='test_active'
                WHERE subscriptions.user_id=? AND subscriptions.payment_status='test' AND subscriptions.start_date=?""",
                    (
                        sid,
                        uid,
                        plan,
                        "monthly",
                        now.timestamp(),
                        end,
                        uid,
                        d["version"],
                    ),
                )
            elif (
                action in ("cancel", "resume") and current == plan and current != "free"
            ):
                old, new = (
                    ("test_active", "test_cancelled")
                    if action == "cancel"
                    else ("test_cancelled", "test_active")
                )
                changed = c.execute(
                    """UPDATE subscriptions SET status=? WHERE id=? AND user_id=? AND start_date=? AND status=? AND payment_status='test'""",
                    (new, sid, uid, d["version"], old),
                )
            else:
                return jsonify(error="Invalid simulated plan change."), 400
            if not changed.rowcount:
                return jsonify(error="Plan changed. Refresh and retry."), 409
            if action == "subscribe":
                c.execute(
                    "INSERT INTO invoices VALUES(?,?,?,'inr','simulated',?)",
                    (sid + "-" + str(time.time_ns()), sid, amount, now.timestamp()),
                )
            return overview(A, c, uid)


def observe(A, response):
    if request.method not in ("POST", "PATCH") or not 200 <= response.status_code < 300:
        return
    path = request.path
    for prefix, name in [
        ("/api/study", "study"),
        ("/api/tasks", "organizer"),
        ("/api/docs", "documents"),
        ("/api/agents", "agents"),
        ("/api/workflows", "workflows"),
        ("/api/expenses", "expenses"),
    ]:
        if path.startswith(prefix):
            try:
                u = A.current_user()
                if u:
                    activity(A, u[0], name)
            except Exception:
                A.diag.log("error", "activity_unavailable")
            return


def retention(c, today):
    """Aggregate only consenting accounts, anchored to the first recorded product action."""
    return c.execute(
        """WITH first_use AS (SELECT user_id,MIN(day) first_day FROM product_activity GROUP BY user_id)
        SELECT first_day,COUNT(*),
        CASE WHEN date(first_day,'+1 day')<=? THEN SUM(EXISTS(SELECT 1 FROM product_activity a WHERE a.user_id=f.user_id AND a.day=date(f.first_day,'+1 day'))) END,
        CASE WHEN date(first_day,'+7 days')<=? THEN SUM(EXISTS(SELECT 1 FROM product_activity a WHERE a.user_id=f.user_id AND a.day=date(f.first_day,'+7 days'))) END
        FROM first_use f GROUP BY first_day HAVING COUNT(*)>=5 ORDER BY first_day DESC""",
        (today, today),
    ).fetchall()
