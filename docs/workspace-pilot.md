# AIRA personal workspace pilot

This branch is a local pilot for a student using one account. Its base is PRINCE456458/AIRA at 9f57c9b1a802f52e6adabd9403231137af12ab76. No deployment, payments or existing database upgrade are part of the pilot.

## Phase 1 · Existing architecture

The default main branch was older than dev/aira-core-20261229. The downloaded snapshot matched all 330 tracked paths in the Core Git tree. The Flask application registers modular routes and serves the existing HTML and JavaScript views. The main dashboard, landing geometry, 3D assets and animation engine are unchanged. These changes extend the existing planner, settings, Guardian, subscription page and chat renderer.

| Module | Existing implementation reused | What changed |
| --- | --- | --- |
| Brain | Core adapter, configured model, intent routing, streaming, cancellation, retries, local arithmetic, citation review, memory settings | Meter the common stream path and separate reference data from privileged text. Apply the existing quality checks for code, research and high effort answers. |
| Work | Spaces, file library, PDF and DOCX creation, code workspace, workbooks and export | Study shortcuts, file inspection, export coverage and publication confirmation. |
| Study | Study Planner, Tasks, Flashcard Studio format | Private exam topics, notes, bilingual examples, adaptive practice, exact daily minutes, opt-in tutor, offline review. |
| Agents | DOT jobs, scheduler, history, tasks, reminders, workflows, permission registry | Track shared text calls and require fresh approval for the saved-site publisher. Existing jobs still need a running worker. No new autonomous external actions. |
| Shield | Settings, memory, export, deletion, Guardian, authentication | Passkey second step, session management, scanner integration, encrypted local backup, local message checks. |

SQLite and Turso adapters remain in place. The workspace adds study_topics, feature_meter, product_optin, product_activity, credentials and tickets. It reuses subscriptions, invoices, usage, tasks, sessions and account deletion. A schema mismatch blocks startup on an existing database. The inspected local baseline schema was d41ffe2e443f. A fresh workspace database reports 2ee46c0b9477. Neither value confirms a remote database schema.

## Phase 2 · Run a local pilot

Use Python 3.12 on a private local machine. From the repository root, the following commands start an empty local database. Use localhost in the browser for passkeys. Keep the same port and host throughout sign-in.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
pilot="$(mktemp -d)"
env -i PATH="$PATH" HOME="$pilot" DB_PATH="$pilot/pilot.db" AIRA_IGNORE_DOTENV=1 AIRA_ENV=development AIRA_TEST_BILLING=1 PASSWORD_LOGIN=1 python -m flask --app app run --host 127.0.0.1 --port 5050
```

1. Visit http://localhost:5050/login and create a synthetic account. Open /planner and choose the Loops example. The demo is authored content.
2. Save the topic. Answer 3 and then 4. Check the weak flag, score and next review. A miss stays due today. Consecutive correct matches schedule reviews after 1, 3, 7, 14 and 30 days. An attempted card is weak after a miss or below 60 percent lifetime accuracy. A weak card stays flagged until both conditions clear. Topic completion is independent of recall accuracy.
3. Explanations and notes come from the selected card. Matching uses normalized case and spacing. It cannot evaluate equivalent formulas or grade essays. Changing the question or answer resets its score. A confirmed tutoring request transmits only this subject, topic, question and key, using the existing API adapter. When unavailable the tutor displays its offline status.
4. Use the topics in a plan. Choose an exam date and daily hours, then create the schedule. Review dated tasks and mark them complete. Turn on the local schedule option to skip API tips. The account server still needs connectivity.
5. Download the standalone revision HTML and open it offline. It contains plaintext and uses no scripts. It will not sync offline practice. Protect or remove your downloaded copy separately. Export cards as JSON for the Flashcard Studio format. Eligible test accounts can paste up to 30 cards per batch.
6. Open /guardian to check a redacted sample for warning signs. The local keyword check cannot certify a message. Open /settings for memory, export, deletion, passkeys and session revocation.

## Phase 3 · Plans, usage and privacy

Edit aira_core/plans.json or set process variables before startup. AIRA_PLAN_<TIER>_<FIELD> overrides the matching field. Monthly prices use integer paise. Set BATCH_CARDS to 0 or 1. The pilot assumes the following experimental values.

| Plan | INR per month | Messages per day | Logical calls per day | Topics | Batch import |
| --- | ---: | ---: | ---: | ---: | --- |
| Free | 0 | 40 | 80 | 60 | No |
| Pro | 199 | 120 | 240 | 180 | Yes |
| Power | 499 | 300 | 600 | 300 | Yes |
| Business | Unpriced | 600 | 1200 | 600 | Yes |

The existing USER_PER_DAY safety ceiling defaults to 80 messages. The dashboard displays effective limits. PER_MINUTE and GLOBAL_PER_DAY still apply. No plan gates privacy, account protection or export. Existing topics remain accessible after a downgrade. Review the Free cap against existing usage before a rollout.

GET /api/personal returns the signed-in user's limits, daily counters, analytics consent and subscription state. POST with only an analytics boolean sets consent. GET /api/billing reads invoices for that user. POST /api/billing/simulate accepts action, plan, version and confirm. Actions are subscribe, cancel and resume. Version is the last subscription start timestamp or null. A test switch begins a fresh monthly period. Cancel preserves access until period end. Expired test periods fall back to Free without renewal. No prorating, charges, refunds, taxes, collection or automatic billing. Business has no purchase button until priced.

Simulation requires AIRA_ENV=development, AIRA_TEST_BILLING=1, local SQLite, no Vercel and an offline or mock model. The separate existing Stripe path requires development mode, an explicit AIRA_STRIPE_TEST=1 and a test secret. Keep it disabled for this pilot. Real subscriptions do not grant new plan entitlements in this branch. Reconciliation and provider event handling must be reviewed before any commercial rollout.

Only authenticated calls through the common text engine are metered. A logical call may have several HTTP attempts. Failed calls consume the call budget even when a message allowance is refunded. An interrupted process may leave a pending reservation. Counters contain day, account ID, feature, mock/custom mode, counts, elapsed time and estimated costs. No prompts or replies are kept by the meter. Guest tests, administrative probes, external voice, images, storage and network costs are outside this estimate.

The initial estimate rounds each text direction up at four characters per token. Set AIRA_INPUT_PAISE_PER_MILLION and AIRA_OUTPUT_PAISE_PER_MILLION only after measuring the actual API. Missing rates, partial streams, image input, retries and errors make the corresponding estimate unavailable. Mocks show zero network cost. Do not bill customers from these estimates.

Product analytics is off by default. Opt-in records dates and counts for selected successful workspace changes. Turning it off erases these counts. It does not erase operational quotas or saved work. GET /api/admin/retention requires the existing Google-verified administrator. It shows first-action cohorts of at least five consenting accounts. D1 and D7 count distinct returning accounts on the exact calendar day, with null for immature cohorts. Voluntary feedback is explicitly confirmed and linked to the submitting account. Never paste private chat content into feedback.

## Security and recovery

On any future host set AIRA_ENV=production and AIRA_PUBLIC_ORIGIN to the exact HTTPS origin in the process. Terminate TLS at a trusted edge. Only set TRUST_PROXY=1 behind one controlled reverse proxy which strips incoming forwarded headers. Require HTTPS all the way to the configured API. Keep secrets in a server secret manager or AIRA_SECRETS_DIR outside the checkout. The Unix mount expects an owner-only directory and regular files named after allowed variables, with modes 0700 and 0600. No API key belongs in HTML or a client settings field.

Passkeys are a second factor after primary login. Sign in within five minutes before enrolling or removing keys. After initial enrolment, sign in again using the passkey to change the key list. Save the six recovery codes immediately. Enrolment replaces previous codes and revokes other sessions. Codes expire after one year. The primary-login challenge expires after three minutes. Sessions last seven days with a maximum of ten per account. On hosted servers export, deletion and publication require a recent sign-in. Review support and recovery policy before onboarding real users.

Configure AIRA_CLAMD_SOCKET as a local trusted ClamAV Unix socket with updated signatures. Hosted uploads fail closed if the scanner is absent. Local development without that socket skips malware scanning. Type checks, archive bounds and signature checks have limits. Avoid untrusted uploads until the dependency audit and real daemon tests pass. The intended host needs a compatible scanner service.

For a disposable recovery drill use an owner-only directory on an encrypted volume, an encrypted temporary directory and separate protected key storage. The archive contains all users. The commands create new files and refuse overwrite.

```sh
umask 077
export TMPDIR=/private/encrypted-tmp
python -m aira_core.vault keygen /private/keys/aira.key
python -m aira_core.vault seal /private/keys/aira.key /private/source.db /private/snapshots/aira.sealed
python -m aira_core.vault recover /private/keys/aira.key /private/snapshots/aira.sealed /private/restore/new.db
```

Generate the key once and retain a separate secure copy. The SQLite utility uses an online snapshot, integrity and foreign-key checks, a schema digest, table counts, SHA-256 and authenticated encryption. It buffers the snapshot and supports up to 128 MiB. Record the digest outside the archive and verify a recovered copy. For Turso, first obtain an authorized consistent snapshot independently, record its source, timestamp and counts, verify it in isolation, and test reads as two synthetic principals. The local vault cannot fetch Turso or back up Vercel settings. Keep the original online database intact. Obtain explicit approval for an upgrade plan and rollback drill before changing any existing data. Never manually override the schema marker.

## Phase 4 · API evaluation gate

Follow docs/custom-api.md for the existing internal TurnRequest and stream contract. No owner protocol is assumed. Supply a redacted successful response, partial stream, terminal event, actual token fields, authentication scheme, model map, error body, rate limits, timeout and idempotency rules. Implement a named codec in aira_core/contracts.py. The existing example-v1 codec is a fixture. AIRA_API_CONTRACT=mock is limited to development and labels its responses. No new paid provider is required.

Use the existing loopback fixture in test_core_api.py. Add the owner's redacted examples and test split UTF-8, malformed chunks, 429, 5xx, cancellation, usage reconciliation and isolation. Compare the same bilingual study questions, arithmetic, coding and citation tasks against known answers. Record accuracy separately from time to first token, p95 latency, partial answer rate, cost and reviewer corrections. No live model was evaluated here.

## Phase 5 · Pilot and launch gate

Recruit consenting students only after a private staging review. Observe whether each learner can add a topic, complete a quiz, review a miss, create a schedule, download notes and return later. Collect completion rates, D1/D7, failure counts and voluntary feedback. Keep lesson content out of analytics. Compare measured API, hosting, storage, support and payment expenses per active account with net plan revenue before deciding prices.

Potential integrations remain planned. Colleges need explicit institution and course membership with a separate instructor permission model. Creators can use the existing document and deck formats after a sharing review. Businesses need organization-level isolation, roles, seat billing, audit retention and a reviewed identity integration. No organization-wide access is granted by a Business label.

Before launch resolve outstanding security findings and legacy tests, test real recovery, exercise physical passkeys, verify email and phone flows, review every external action and test payment reconciliation in a sandbox. Deployment and collection require separate approval.

## Workspace rollout

The Vercel preview accepts only its own deployment and branch hosts over HTTPS. It uses temporary SQLite and disables the custom provider. Production requires persistent Turso configuration. Set AIRA_PUBLIC_ORIGIN to the canonical HTTPS origin or use Vercel's production domain. Verify the domain before enrolling passkeys.

Treat the schema upgrade as a separate operator action. Verify a real private snapshot by restoring it into an isolated database, comparing the schema and table inventory, and running integrity and foreign key checks. Confirm the live base version is d41ffe2e443f and the new objects and extension marker are absent. Stop on any mismatch. Rehearse on the restore first. The additive transaction consists of shield.SCHEMA, product.SCHEMA and study.SCHEMA with strict CREATE statements, then one insert of workspace_schema_v = 2ee46c0b9477 in meta. Preserve the original schema_v for existing app instances. Abort the entire transaction on any failure. Check the six tables and four indexes, both markers and the existing records before switching traffic. Roll back the app release without dropping tables. The development test test_release.py uses disposable data only.

## Practice quizzes in Study Planner

Open /planner, sign in and save a few topics with short answer keys. Choose a subject or mix subjects, then select mixed review, due, weak or never tried. A round contains up to 30 questions. Weak topics take priority, followed by earlier due dates. Flag questions to return to them. Retry only missed answers or practise flagged cards once the results appear.

- Check & save posts answers to /api/study/quiz with the existing session and same-origin protections. Send an answers array of objects containing id, revision and response. The server reads the owner's saved answer keys, normalizes case, Unicode and whitespace, and returns score and ordered results containing id, matched, revision and due. No language model is involved. Mathematical equivalents, synonyms and alternate phrasing require care when you choose your answer keys.
- An incomplete or repeated question ID gives HTTP 400. A stale, missing or unowned question gives HTTP 409. The write only succeeds if all revisions still match. A lost response can leave a completed quiz on the server. Refresh before repeating it. The app stores progress counters and dates, without saving typed quiz answers.
- Check on device works in a loaded tab without a connection. This practice stays in memory and does not sync. Close or refresh the tab to discard it. Lowercasing on the device can differ from server case folding. Download practice paper before disconnecting for a separate script-free HTML document with an answer key. The file is unencrypted. Keep it private.
- Subject progress shows completion separately from recall accuracy. A correct saved answer schedules another review after 1, 3, 7, 14 or 30 days, depending on streak. A missed answer resets the streak and remains due today. Mark completion manually.

The quiz uses existing study_topics columns and requires no further schema changes. Run python -m unittest test_personal and python tests/workspace_server.py quiz_ui with the Chromium environment used by the existing UI tests. SQLite tests include simulated simultaneous edits. Remote Turso verification still requires a restored private production snapshot.
