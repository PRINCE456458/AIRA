# AIRA workspace

Open /tracker after sign-in. Navigation and cards use authenticated data. Reports filter by project creation date (inclusive UTC days). Export includes every matching project, including those beyond the current page. Public readers can visit /posts.

## Accounts and publishing

New accounts start as viewers. The verified Google owner configured by ADMIN_EMAIL can assign user IDs under Team. Find your ID in Settings. Onboarding templates are descriptive only. The workspace accepts the existing AIRA session cookie or the same session token via Authorization Bearer. Keep tokens private.

| Capability | Viewer | Editor | Admin |
| --- | --- | --- | --- |
| Read accessible projects, team and reports, see published posts | Yes | Yes | Yes |
| Update own profile, onboarding and billing | Yes | Yes | Yes |
| Create projects, edit permitted projects and tasks, accept invites | No | Yes | Yes |
| Manage own email designs, edit and submit posts | No | Yes | Yes |
| Approve, reject or delete posts and assign account roles | No | No | Yes |

Project ownership and membership checks remain in force. Only an owner can delete their project. Platform operations such as private feedback remain restricted to the verified site owner. Existing accounts with viewer roles will need editor access for project writes.

Manage posts under Dashboard. Edits to a published post return it to draft and remove it from the public list until approved again. Pending posts are locked. Review decisions must match the submitted revision. The history records UTC times and actor IDs. Email templates use a sandboxed preview with no script access. Remote images can contact external hosts. HTML mode stores raw HTML separately from visual sections. Saving raw HTML replaces the visual section data.

## Provider setup

Install requirements.txt and configure persistent storage. Startup migrations handle new and existing schemas. Back up the target database before rollout. Test provider callbacks on an accessible HTTPS test domain with test keys before accepting live payments.

- Set AIRA_PUBLIC_URL to the canonical HTTPS origin, without a path. Configure STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_MONTHLY and STRIPE_PRICE_YEARLY with recurring AIRA Pro prices. Checkout shows the configured price. The app never accepts a price ID from the browser.
- Point the Stripe webhook at /api/stripe/webhook for checkout.session.completed, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid and invoice.payment_failed. The app reads current Stripe status and keys invoices by provider ID. Only subscriptions created with AIRA user metadata and configured prices are imported.
- Set RESEND_API_KEY, AIRA_EMAIL_FROM (verified sender), and RESEND_WEBHOOK_SECRET. Send delivered, delivery_delayed, failed, suppressed, bounced and complained email events to /api/resend/webhook. The email_log table distinguishes provider acceptance from delivery.
- Set CRON_SECRET for GET /api/cron/renewals. The Vercel schedule is 08:00 UTC daily. The job selects active or trialing subscriptions renewing three UTC calendar days later. It sends synchronously. Monitor function duration and retry failed rows on the same day using the same authorized request. Configure a queue before high-volume mail campaigns.

## Local checks

Use a new path for each fixture. These commands refuse to reuse existing databases. They do not seed real accounts. Optionally set DEMO_PASSWORD (8–100 characters) before generating the demo to sign in locally as studio+0@example.invalid. Run the app with DB_PATH pointing at the new file, TURSO_DATABASE_URL unset, and no live provider credentials.

```sh
python sample_tracker.py demo.db
python sample_tracker.py scale.db --load
python -m unittest test_page_access test_tracker test_workspace test_aira_local test_aira_controls
python -m pip install playwright
python -m playwright install chromium
python smoke_workspace.py
```

The scale check reads all 17 pages sequentially through Flask against SQLite. It verifies dashboard counts before and after a status change, unique pagination, date filtering, and status totals. It does not simulate concurrent traffic. The browser check blocks external resources and uses disposable SQLite. It validates the viewer default before granting editor rights in the fixture. The payment and mail tests use synthetic signed events and mocked outbound requests.
