"""Stripe subscription reconciliation and transactional mail."""

import hmac
import base64
import secrets
import os
import time
from datetime import datetime, timezone, timedelta
import requests
import stripe
from flask import request, jsonify

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS subscriptions(
        id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan_name TEXT NOT NULL, billing_cycle TEXT NOT NULL, start_date REAL NOT NULL,
        renewal_date REAL, payment_status TEXT NOT NULL, status TEXT NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS sub_owner ON subscriptions(user_id,start_date)",
    "CREATE INDEX IF NOT EXISTS renewal_day ON subscriptions(renewal_date)",
    """CREATE TABLE IF NOT EXISTS invoices(
        id TEXT PRIMARY KEY, subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
        amount INTEGER, currency TEXT, status TEXT, created REAL)""",
    "CREATE INDEX IF NOT EXISTS invoice_owner ON invoices(subscription_id,created)",
    """CREATE TABLE IF NOT EXISTS email_log(
        event TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL, provider_id TEXT, last_event REAL, created REAL DEFAULT (strftime('%s','now')),sent REAL)""",
    """CREATE TRIGGER IF NOT EXISTS welcome_queue AFTER INSERT ON users
       WHEN NEW.email IS NOT NULL AND NEW.email NOT LIKE '%.invalid' BEGIN
       INSERT INTO email_log(event,user_id,status) VALUES('welcome-'||NEW.id,NEW.id,'queued'); END""",
]


def deliver(A, event, uid, subject, message):
    key, sender = os.getenv("RESEND_API_KEY"), os.getenv("AIRA_EMAIL_FROM")
    if not key or not sender:
        return
    with A.db() as c:
        row = c.execute("SELECT email FROM users WHERE id=?", (uid,)).fetchone()
        if not row or not row[0] or row[0].endswith(".invalid"):
            return
        if not c.execute(
            """UPDATE email_log SET status='sending'
                WHERE event=? AND user_id=? AND status IN ('queued','failed') RETURNING event""",
            (event, uid),
        ).fetchone():
            return
    state, provider = "failed", None
    try:
        result = requests.post(
            "https://api.resend.com/emails",
            timeout=4,
            headers={"Authorization": "Bearer " + key, "Idempotency-Key": event},
            json={"from": sender, "to": [row[0]], "subject": subject, "text": message},
        )
        result.raise_for_status()
        provider = result.json()["id"]
        state = "accepted"
    except (requests.RequestException, ValueError, KeyError, TypeError):
        pass
    with A.db() as c:
        c.execute(
            "UPDATE email_log SET status=?,provider_id=?,sent=? WHERE event=?",
            (state, provider, time.time() if provider else None, event),
        )


def session_mail(A, uid):
    if not os.getenv("RESEND_API_KEY") or not os.getenv("AIRA_EMAIL_FROM"):
        return
    from workspace import claim

    try:
        event = "welcome-" + str(uid)
        with A.db() as c:
            welcome = c.execute(
                "SELECT 1 FROM email_log WHERE event=? AND status IN ('queued','failed')", (event,)
            ).fetchone()
            if not welcome:
                if not claim(c, uid, "login", time.time()):
                    return
                event = "login-" + secrets.token_hex(16)
                c.execute(
                    "INSERT INTO email_log(event,user_id,status) VALUES(?,?,'queued')", (event, uid)
                )
        if welcome:
            deliver(
                A,
                event,
                uid,
                "Welcome to AIRA",
                "Your account is ready. Open your dashboard to set up your workspace.",
            )
        else:
            deliver(
                A,
                event,
                uid,
                "New sign-in to AIRA",
                "Your account was just used to sign in. If this wasn't you, secure your account and contact support.",
            )
    except Exception:
        A.diag.log("warn","account_mail_failed")


# Recurring base amounts in paise, before any applicable taxes.
from aira_core.product import PLANS
PRO_PLANS = {"monthly": (PLANS["pro"]["monthly_paise"], "month"), "yearly": (int(os.getenv("AIRA_PRO_YEAR_PAISE","199900")), "year")}


def prices():
    return {cycle: os.getenv("STRIPE_PRICE_" + cycle.upper()) for cycle in ("monthly", "yearly")}


def enabled():
    return bool(
        os.getenv("AIRA_ENV")=="development" and os.getenv("AIRA_STRIPE_TEST")=="1"
        and not (os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))
        and os.getenv("STRIPE_SECRET_KEY","").startswith("sk_test_")
        and os.getenv("STRIPE_WEBHOOK_SECRET")
        and os.getenv("AIRA_PUBLIC_URL", "").startswith("https://")
    )


def sync(A, sid, invoice=None):
    sub = stripe.Subscription.retrieve(
        sid, expand=["latest_invoice"], api_key=os.environ["STRIPE_SECRET_KEY"]
    ).to_dict()
    uid = sub.get("metadata", {}).get("aira_uid")
    if not uid:
        return
    item = sub["items"]["data"][0]
    cycle = next((k for k, v in prices().items() if v and v == item["price"]["id"]), None)
    if not cycle:
        return
    latest = sub.get("latest_invoice") or {}
    renewal = (
        None
        if sub.get("cancel_at") or sub.get("cancel_at_period_end") or sub["status"] == "canceled"
        else (item.get("current_period_end") or sub.get("current_period_end"))
    )
    writes = [
        (
            """INSERT INTO subscriptions VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET billing_cycle=excluded.billing_cycle,
        renewal_date=excluded.renewal_date,payment_status=excluded.payment_status,status=excluded.status
        WHERE subscriptions.user_id=excluded.user_id""",
            (
                sid,
                int(uid),
                "AIRA Pro",
                cycle,
                sub["start_date"],
                renewal,
                latest.get("status", "pending"),
                sub["status"],
            ),
        )
    ]
    for inv in (invoice, latest):
        if inv and inv.get("id"):
            writes.append(
                (
                    """INSERT INTO invoices VALUES(?,?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET amount=excluded.amount,status=excluded.status
                WHERE invoices.status!='paid'""",
                    (
                        inv["id"],
                        sid,
                        inv["amount_paid"],
                        inv["currency"],
                        inv["status"],
                        inv["created"],
                    ),
                )
            )
    with A.db() as c:
        A.batch(c, writes)


def register(A):
    @A.app.get("/api/billing")
    def billing_data():
        user, error = A.login_needed()
        if error:
            return error
        with A.db() as c:
            subs = [
                dict(
                    zip(
                        (
                            "id",
                            "plan_name",
                            "billing_cycle",
                            "start_date",
                            "renewal_date",
                            "payment_status",
                            "status",
                        ),
                        r,
                    ),
                    invoices=[],
                )
                for r in c.execute(
                    """SELECT id,plan_name,billing_cycle,start_date,renewal_date,payment_status,status
                      FROM subscriptions WHERE user_id=? ORDER BY start_date DESC""",
                    (user[0],),
                ).fetchall()
            ]
            index = {s["id"]: s for s in subs}
            for r in c.execute(
                """SELECT i.* FROM invoices i JOIN subscriptions s ON s.id=i.subscription_id
                        WHERE s.user_id=? ORDER BY i.created DESC""",
                (user[0],),
            ).fetchall():
                index[r[1]]["invoices"].append(
                    dict(zip(("id", "subscription", "amount", "currency", "status", "created"), r))
                )
        return jsonify(
            subscriptions=subs,
            cycles=[k for k, v in prices().items() if v and enabled()],
            plans={k: f"₹{amount // 100:,}/{period}" for k, (amount, period) in PRO_PLANS.items()},
        )

    @A.app.post("/api/checkout")
    def checkout():
        user, error = A.login_needed()
        if error:
            return error
        d = request.get_json(silent=True)
        cycle = d.get("cycle") if isinstance(d, dict) else None
        if cycle not in ("monthly", "yearly"):
            return jsonify(error="Choose a billing cycle."), 400
        if not enabled() or not prices()[cycle]:
            return jsonify(error="Checkout is not configured."), 503
        # Bound external Stripe calls even in the development test integration.
        if A.too_many("billing-checkout:" + str(user[0]), 12, 3600):
            return jsonify(error="Checkout rate limit reached. Please try later."), 429, {"Retry-After":"3600"}
        base = os.environ["AIRA_PUBLIC_URL"].rstrip("/") + "/tracker"
        try:
            price_id = prices()[cycle]
            price = stripe.Price.retrieve(price_id, api_key=os.environ["STRIPE_SECRET_KEY"]).to_dict()
            amount, interval = PRO_PLANS[cycle]
            recurring = price.get("recurring") or {}
            if not (
                price.get("active") and price.get("currency") == "inr"
                and price.get("unit_amount") == amount
                and price.get("billing_scheme") == "per_unit"
                and not price.get("transform_quantity")
                and recurring.get("interval") == interval and recurring.get("interval_count") == 1
                and recurring.get("usage_type") == "licensed"
            ):
                return jsonify(error="The Stripe price does not match this plan. Checkout paused."), 503
            session = stripe.checkout.Session.create(
                api_key=os.environ["STRIPE_SECRET_KEY"],
                mode="subscription",
                client_reference_id=str(user[0]),
                subscription_data={"metadata": {"aira_uid": str(user[0])}},
                line_items=[{"price": price_id, "quantity": 1}],
                success_url=base + "?session_id={CHECKOUT_SESSION_ID}#settings",
                cancel_url=base + "#settings",
            )
            return jsonify(url=session.url)
        except stripe.StripeError:
            return jsonify(error="Checkout unavailable."), 502

    @A.app.get("/api/order/<sid>")
    def order(sid):
        user, error = A.login_needed()
        if error:
            return error
        if not enabled() or not sid.startswith("cs_"):
            return jsonify(error="Order unavailable."), 404
        if A.too_many("billing-order:" + str(user[0]), 60, 3600):
            return jsonify(error="Order lookup rate limit reached. Please try later."), 429, {"Retry-After":"3600"}
        try:
            obj = stripe.checkout.Session.retrieve(sid, api_key=os.environ["STRIPE_SECRET_KEY"])
            if obj.client_reference_id != str(user[0]) or obj.mode != "subscription":
                return jsonify(error="Order unavailable."), 404
            if obj.payment_status == "paid":
                sync(A, obj.subscription)
            return jsonify(
                status=obj.payment_status,
                invoice=obj.invoice,
                amount=obj.amount_total,
                currency=obj.currency,
                subscription=obj.subscription,
            )
        except stripe.StripeError:
            return jsonify(error="Could not confirm payment."), 502

    @A.app.post("/api/stripe/webhook")
    def stripe_hook():
        if not enabled():
            return "", 503
        try:
            event = stripe.Webhook.construct_event(
                request.get_data(),
                request.headers.get("Stripe-Signature", ""),
                os.environ["STRIPE_WEBHOOK_SECRET"],
            ).to_dict()
        except (ValueError, stripe.SignatureVerificationError):
            return "", 400
        kind, obj = event["type"], event["data"]["object"]
        invoice = None
        if kind in ("invoice.paid", "invoice.payment_failed"):
            invoice = obj
            sid = obj.get("subscription") or (
                (obj.get("parent") or {}).get("subscription_details") or {}
            ).get("subscription")
        elif kind in (
            "customer.subscription.created",
            "customer.subscription.updated",
            "customer.subscription.deleted",
        ):
            sid = obj["id"]
        elif kind == "checkout.session.completed":
            sid = obj.get("subscription")
        else:
            return "", 204
        if sid:
            sync(A, sid, invoice)
        return "", 204

    @A.app.post("/api/resend/webhook")
    def mail_status():
        key = os.getenv("RESEND_WEBHOOK_SECRET", "")
        if not key:
            return "", 503
        stamp = request.headers.get("svix-timestamp", "")
        message = request.headers.get("svix-id", "")
        try:
            if not message or abs(time.time() - int(stamp)) > 300:
                return "", 400
            data = (message + "." + stamp + ".").encode() + request.get_data()
            mac = hmac.digest(
                base64.b64decode(key.removeprefix("whsec_"), validate=True), data, "sha256"
            )
            expected = b"v1," + base64.b64encode(mac)
            if not any(
                hmac.compare_digest(sig.encode(), expected)
                for sig in request.headers.get("svix-signature", "").split()
            ):
                return "", 400
            d = request.get_json()
            state = d["type"].removeprefix("email.")
            if state not in (
                "delivered",
                "bounced",
                "failed",
                "delivery_delayed",
                "complained",
                "suppressed",
            ):
                return "", 204
            ts = datetime.fromisoformat(d["created_at"].replace("Z", "+00:00")).timestamp()
            with A.db() as c:
                found = c.execute(
                    "SELECT 1 FROM email_log WHERE provider_id=?", (d["data"]["email_id"],)
                ).fetchone()
                if found:
                    c.execute(
                        """UPDATE email_log SET status=?,last_event=? WHERE provider_id=?
                        AND (last_event IS NULL OR last_event<?)""",
                        (state, ts, d["data"]["email_id"], ts),
                    )
        except (ValueError, TypeError, KeyError, AttributeError):
            return "", 400
        return "", 204

    @A.app.get("/api/cron/renewals")
    def renewals():
        secret = os.getenv("CRON_SECRET")
        if not secret or not hmac.compare_digest(
            request.headers.get("Authorization", "").encode(), ("Bearer " + secret).encode()
        ):
            return "", 403
        day = datetime.now(timezone.utc).date() + timedelta(days=3)
        start = datetime.combine(day, datetime.min.time(), timezone.utc).timestamp()
        with A.db() as c:
            rows = c.execute(
                """SELECT id,user_id,renewal_date FROM subscriptions
               WHERE status IN ('active','trialing') AND renewal_date>=? AND renewal_date<?""",
                (start, start + 86400),
            ).fetchall()
            if rows:
                A.batch(
                    c,
                    [
                        (
                            "INSERT OR IGNORE INTO email_log(event,user_id,status) VALUES(?,?,'queued')",
                            ("renew-" + sid + "-" + str(int(ts)), uid),
                        )
                        for sid, uid, ts in rows
                    ],
                )
        for sid, uid, ts in rows:
            deliver(
                A,
                "renew-" + sid + "-" + str(int(ts)),
                uid,
                "AIRA Pro renews in three days",
                "Your AIRA Pro subscription renews on "
                + day.isoformat()
                + " UTC. See Settings for details.",
            )
        return jsonify(due=len(rows))
