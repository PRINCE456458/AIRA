"""Offline integration tests. Provider calls are replaced by fixtures."""

import base64
import hashlib
import hmac
import json
import os
import tempfile
import time
import unittest
from datetime import datetime, timezone, timedelta
from unittest.mock import patch, Mock


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env = patch.dict(
            os.environ,
            {
                "TURSO_DATABASE_URL": "",
                "RESEND_API_KEY": "",
                "ADMIN_EMAIL": "",
                "STRIPE_SECRET_KEY": "sk_test_local",
                "AIRA_ENV":"development", "AIRA_STRIPE_TEST":"1",
                "STRIPE_WEBHOOK_SECRET": "whsec_fake",
                "STRIPE_PRICE_MONTHLY": "price_local",
                "AIRA_PUBLIC_URL": "https://example.invalid",
                "CRON_SECRET": "local",
                "DB_PATH": folder.name + "/temp.db",
            },
        )
        env.start()
        self.addCleanup(env.stop)
        import app as A

        self.A = A
        cfg = patch.multiple(A.CFG, db_path=os.environ["DB_PATH"], turso_url="")
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        self.c = A.app.test_client()
        with A.db() as db:
            for uid in (1, 2, 3):
                db.execute(
                    "INSERT INTO users(id,email,role_id) VALUES(?,?,?)",
                    (uid, f"dev+{uid}@example.org", uid),
                )
                db.execute(
                    "INSERT INTO sessions VALUES(?,?,?)",
                    (A.token_hash(str(uid)), uid, time.time() + 60),
                )

    def call(self, uid, path, method="GET", data=None, status=200):
        r = self.c.open(
            "/api/" + path, method=method, headers={"Authorization": "Bearer " + str(uid)}, json=data
        )
        self.assertEqual(r.status_code, status, r.data)
        return r.json

    def test_review(self):
        self.call(1, "projects", "POST", {"name": "Denied"}, 403)
        self.call(1, "templates", status=403)
        self.call(2, "users/1/role", "PUT", {"role": "admin"}, 403)
        self.call(
            1,
            "onboarding",
            "PUT",
            dict(company="Agency", team_size=4, template="admin", use_case="Design"),
            400,
        )
        self.call(3, "templates")
        self.call(2, "templates")
        self.call(2, "pages", "POST", {"title": "News", "body": "<b>Launch</b>"}, 201)
        path = "pages/1"
        self.call(1, path, status=404)
        self.assertNotIn(b"Launch", self.c.get("/posts").data)
        rev = self.call(2, path + "/submit", "POST", {})["revision"]
        decision = dict(action="reject", revision=rev, comment="Check sources")
        self.call(2, path + "/review", "POST", decision, 403)
        self.call(3, path + "/review", "POST", decision)
        self.call(2, path, "PATCH", {"title": "Launch news"})
        new = self.call(2, path + "/submit", "POST", {})["revision"]
        self.call(3, path + "/review", "POST", decision, 409)
        self.call(3, path + "/review", "POST", dict(action="approve", revision=new, comment="OK"))
        self.assertEqual(self.call(1, path)["page"]["status"], "published")
        self.assertIn(b"&lt;b&gt;Launch", self.c.get("/posts").data)
        self.assertEqual(
            [e["action"] for e in self.call(3, path + "/history")["events"]],
            ["created", "submitted", "rejected", "edited", "submitted", "approved"],
        )

    def test_alerts_and_profile(self):
        import workspace

        self.call(1, "settings", "PUT", {"name": "D’Angelo + <景>"})
        with self.A.db() as c:
            c.execute("UPDATE users SET google_sub='g' WHERE id=1")
            self.A.auth_google.save_google_user(
                c, dict(sub="g", email="dev+1@example.org", name="Changed")
            )
            self.assertTrue(workspace.claim(c, 1, "reminder", 100))
            self.assertFalse(workspace.claim(c, 1, "reminder", 159.9))
            self.assertTrue(workspace.claim(c, 2, "reminder", 159))
            self.assertTrue(workspace.claim(c, 1, "review", 159))
            self.assertTrue(workspace.claim(c, 1, "reminder", 160))
        self.assertEqual(self.call(1, "me")["name"], "D’Angelo + <景>")

    def test_billing(self):
        import billing

        now = int(time.time())
        inv = dict(
            id="in_1",
            subscription="sub_1",
            status="paid",
            amount_paid=1000,
            currency="usd",
            created=now,
        )
        sub = dict(
            id="sub_1",
            metadata={"aira_uid": "1"},
            items={"data": [dict(price={"id": "price_local"}, current_period_end=now + 259200)]},
            start_date=now,
            status="active",
            latest_invoice=inv,
        )
        checkout = billing.stripe.checkout.Session
        price = dict(active=True, currency="inr", unit_amount=19900, billing_scheme="per_unit",
                     recurring=dict(interval="month", interval_count=1, usage_type="licensed"))
        with patch.object(self.A, "too_many", return_value=True), patch.object(billing.stripe.Price, "retrieve") as lookup, patch.object(checkout, "retrieve") as order:
            self.call(1, "checkout", "POST", {"cycle": "monthly"}, 429)
            self.call(1, "order/cs_fixture", status=429)
            lookup.assert_not_called()
            order.assert_not_called()
        with patch.object(billing.stripe.Price, "retrieve", return_value=Mock(to_dict=lambda: price)), patch.object(
            checkout, "create", return_value=Mock(url="https://checkout.example.invalid")
        ) as create:
            self.call(1, "checkout", "POST", {"cycle": "monthly", "price": "invalid", "amount": 1, "quantity": 9, "currency": "usd", "client_reference_id": "2", "user_id": 2})
            self.assertEqual(create.call_args.kwargs["line_items"], [{"price": "price_local", "quantity": 1}])
            self.assertEqual(create.call_args.kwargs["client_reference_id"], "1")
            self.assertEqual(create.call_args.kwargs["subscription_data"]["metadata"]["aira_uid"], "1")
            os.environ["STRIPE_PRICE_YEARLY"] = "price_year"
            self.assertEqual(self.call(1, "billing")["plans"], {"monthly":"₹199/month","yearly":"₹1,999/year"})
            price["unit_amount"] = 199900
            self.call(1, "checkout", "POST", {"cycle":"monthly"}, 503)
            self.call(1, "checkout", "POST", {"cycle":"yearly"}, 503)
            price["recurring"]["interval"] = "year"
            price["currency"] = "usd"
            self.call(1, "checkout", "POST", {"cycle":"yearly"}, 503)
            create.assert_called_once()
            price["currency"] = "inr"
            self.call(1, "checkout", "POST", {"cycle":"yearly"})
            self.assertEqual(create.call_args.kwargs["line_items"][0]["price"], "price_year")
        payload = json.dumps(
            dict(id="evt_1", object="event", type="invoice.paid", data={"object": inv})
        )
        sig = hmac.new(b"whsec_fake", (str(now) + "." + payload).encode(), hashlib.sha256).hexdigest()
        path = "/api/stripe/webhook"
        self.assertEqual(self.c.post(path, data=payload).status_code, 400)
        with patch.object(
            billing.stripe.Subscription, "retrieve", return_value=Mock(to_dict=lambda: sub)
        ):
            for _ in range(2):
                self.assertEqual(
                    self.c.post(
                        path, data=payload, headers={"Stripe-Signature": f"t={now},v1={sig}"}
                    ).status_code,
                    204,
                )
            with patch.object(
                checkout,
                "retrieve",
                return_value=Mock(
                    client_reference_id="1",
                    mode="subscription",
                    subscription="sub_1",
                    invoice="in_1",
                    amount_total=1000,
                    currency="usd",
                    payment_status="paid",
                ),
            ):
                self.call(2, "order/cs_1", status=404)
                self.assertEqual(self.call(1, "order/cs_1")["status"], "paid")
        self.assertFalse(self.call(2, "billing")["subscriptions"])
        saved = self.call(1, "billing")["subscriptions"][0]
        self.assertEqual(len(saved["invoices"]), 1)
        self.assertEqual(saved["payment_status"], "paid")

    def test_email(self):
        import billing

        os.environ.update(
            RESEND_API_KEY="mock",
            AIRA_EMAIL_FROM="hello@example.org",
            RESEND_WEBHOOK_SECRET="whsec_" + base64.b64encode(b"local").decode(),
        )
        with self.A.db() as c:
            c.execute(
                "INSERT INTO subscriptions VALUES('sub',1,'Pro','monthly',0,?,'paid','active')",
                (time.time() + 259200,),
            )
        with patch.object(
            billing.requests,
            "post",
            side_effect=[Mock(json=lambda: {"id": v}) for v in ["welcome", "renew"]],
        ) as post:
            billing.session_mail(self.A, 1)
            self.call(1, "cron/renewals", status=403)
            for _ in range(2):
                self.call("local", "cron/renewals")
            self.assertEqual(post.call_count, 2)
        now = str(int(time.time()))
        raw = json.dumps(
            {
                "type": "email.delivered",
                "created_at": datetime.now(timezone.utc).isoformat(),
                "data": {"email_id": "renew"},
            }
        )
        signature = base64.b64encode(
            hmac.digest(b"local", ("abc." + now + "." + raw).encode(), "sha256")
        ).decode()
        headers = {"svix-id": "abc", "svix-timestamp": now, "svix-signature": "v1," + signature}
        self.assertEqual(
            self.c.post(
                "/api/resend/webhook", data=raw, content_type="application/json", headers=headers
            ).status_code,
            204,
        )
        with self.A.db() as c:
            self.assertEqual(
                c.execute("SELECT status FROM email_log WHERE provider_id='renew'").fetchone()[0],
                "delivered",
            )
