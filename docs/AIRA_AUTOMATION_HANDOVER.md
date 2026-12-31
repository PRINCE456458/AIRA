# AIRA Automation — local implementation checkpoint

## Scope and identity
Based on the existing Flask/Turso AIRA tree, local V3 checkpoint `c749c4374f2f9a5ee41472a090fbe15fcdfb6131`. The video reference informed the features, not the source code or product identity. The public product name is **AIRA**; the new feature is AIRA Automation. Existing third-party project names remain documentary references in the user-supplied AI project directory; they are not AIRA product branding. No external tutorial code, secret values, user files, databases, paid services or domain changes were imported. The old local-assistant connector stays functional under a neutral UI label; its actual technical setup remains described in repository documentation.

## Implemented locally
- Entry points in regular Chat (explicit `Automation:` prefix and Chat tools), DOT (manual menu and explicit voice/text commands), Agents and Plugins. The app retains its own light-blue UI.
- Voice recognition hands off to a review dialog; the microphone pauses while reviewing. After the user approves a step, DOT can read the verified outcome using the existing speech pipeline. Real microphone, speech quality and ElevenLabs live service still require device-side testing.
- Action editor, explicit natural-language planning through the existing configured provider (user consent; no external call for basic commands), templates, bounded 1–8-step workflows, exact action preview, per-step approval, progress, activity, cancellation of remaining steps, and repeat-as-new-review. Stored result and plan digests prevent stale/duplicate execution. An ambiguous provider or worker outcome stops without automatic retry.
- Private persisted owner-scoped history and outcome counts; local workflow actions operate on AIRA's actual Tasks, Calendar, Library and extracted Files. Search uses existing AIRA research only if configured; search returns source snippets with honest coverage, not full-paper verification.
- A later note, Google Doc or Gmail draft can use `@result:1` to refer to a previous completed file-read or research step. The server resolves the actual saved evidence and hashes the exact next step; the UI displays it for separate approval. Provider output is data, never an instruction. No silent truncation or arbitrary execution.
- Five individually scoped Google OAuth connectors: Gmail, Drive, Calendar, Docs and Sheets. PKCE, short single-use server-bound state, client secret and encrypted short-lived access token stay server-side. Access expires in at most an hour in this version; no background token refresh. Disconnect removes local credentials; provider consent can be revoked in Google settings.
- Optional paginated managed app directory, from the actual provider's documented catalog service (not a hardcoded claim of 150 connected apps). An optional managed connection flow supports up to 200 operator-reviewed authorization configurations using a pseudonymous user identity, HTTPS callback identity verification, stored pending account ID matching, and explicit status refresh. It has **no arbitrary remote execution**. No connection is inferred from catalog discovery. The external managed provider stores its own credentials; removing AIRA's mapping does not revoke the provider's grant.

## Exact executable action registry

| Service | Actions |
|---|---|
| AIRA Tasks | create task, read task list, create in-app reminder |
| AIRA Calendar | create private event, read upcoming events |
| AIRA Library | create private note |
| AIRA Files | list owned extracted files, read selected owned excerpt |
| AIRA Research | bounded live search of source snippets when existing search enabled |
| Gmail | create draft only (never send) |
| Google Drive | read file metadata list |
| Google Calendar | list primary events; create private event without attendees |
| Google Docs | create text document using Drive import |
| Google Sheets | create bounded CSV spreadsheet using Drive import, reject formulas |

15 direct actions (9 AIRA and 6 Google). Google API calls were simulated against their documented request/response shapes in tests; do not treat as live calls. Local actions executed against disposable real Flask/SQLite accounts, not Turso. Search and planning provider quality are not measured live. There is no generic arbitrary URL, shell, paid fallback, public post, share, payment or email send operation. Managed catalog listings and managed authorizations do not become executable actions automatically.

## Setup (only after separate Preview approval and verified backup/migration)

Create variables as server-only sensitive values where appropriate, **Preview branch only**. Do not paste real credentials into chat or commit them. Defaults are off; Production requires explicit separate enablement.

**Direct Google:**
- `AIRA_AUTOMATION_EXTERNAL_ENABLED=1`
- `AIRA_AUTOMATION_GOOGLE_CLIENT_ID`, `AIRA_AUTOMATION_GOOGLE_CLIENT_SECRET`: a dedicated Google OAuth web client; enable Gmail, Drive, Calendar APIs and configure allowed OAuth scopes/test users. The client is separate from existing AIRA login if desired.
- `AIRA_AUTOMATION_GOOGLE_REDIRECT_URI`: exact stable HTTPS Preview origin + `/auth/automation/google/callback`; register the identical redirect in Google Cloud. Local tests use loopback only.
- `AIRA_AUTOMATION_TOKEN_KEY`: a dedicated Fernet key, never the database or login key. Generate in PowerShell locally after installing the repo dependencies: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` and save directly as sensitive environment variable. Rotation invalidates prior grants.
- Gmail compose and Drive metadata scopes may require Google OAuth verification or security assessment for public rollout. Test owner consent on a dedicated account before wider enablement.

**Expanded directory / managed connections (optional; confirm terms, free quota and privacy before enablement):**
- `AIRA_AUTOMATION_CATALOG_ENABLED=1`, `AIRA_AUTOMATION_CATALOG_KEY`: scoped provider project key for read-only native toolkit catalog.
- `AIRA_AUTOMATION_MANAGED_ENABLED=1`, `AIRA_AUTOMATION_MANAGED_VERIFIER_READY=1` (only after the project really has callback identity verification enabled).
- `AIRA_AUTOMATION_MANAGED_KEY`: separate scoped project key. `AIRA_AUTOMATION_MANAGED_NAMESPACE_KEY`: random secret of at least 32 characters unique to this environment, not an email address or reused login key.
- `AIRA_AUTOMATION_MANAGED_AUTH_CONFIGS`: JSON object mapping approved exact toolkit slugs to their reviewed provider auth-config identifiers. Maximum 200 keys, no credentials in this mapping. Each auth config must have least-privilege scopes.
- `AIRA_AUTOMATION_MANAGED_VERIFIER_URL`: exact stable HTTPS Preview origin + `/auth/automation/managed/callback`; configure the same URL as the managed provider's callback identity verifier. The callback must verify the logged-in AIRA user and pending account before marking connected.
- Do not connect a paid account, enable auto-top-up, or grant wide scopes by default. Managed provider logs and retention must be reviewed; per-app action schemas need independent acceptance tests.

`AIRA_AUTOMATION_PRODUCTION_ENABLED=1` is an additional separate gate for external integrations in Production, not a request to enable it now.

Official interface references:
- Google OAuth: https://developers.google.com/identity/protocols/oauth2/web-server
- Gmail draft: https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.drafts/create
- Calendar: https://developers.google.com/workspace/calendar/api/v3/reference/events/list and https://developers.google.com/workspace/calendar/api/v3/reference/events/insert
- Drive metadata/import: https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list and https://developers.google.com/workspace/drive/api/guides/manage-uploads
- Managed toolkit catalog: https://docs.composio.dev/reference/api-reference/toolkits/getToolkits
- Managed consent and callback verification: https://docs.composio.dev/reference/api-reference/connected-accounts

## Remaining work before calling the entire video scope done

- Configure and verify the actual Google accounts and live inference for plan generation, search and natural voice; no live calls were made on the user's behalf.
- 150+ usable app actions need a real enabled managed catalog, reviewed authorization configurations, individual tool adapters, exact schema/version contracts, quota controls and real account-isolated acceptance tests. Catalog and linking are foundations, not equivalent to full execution across every app. Notion/Slack/GitHub/Instagram/WhatsApp, social-media publication, file/image transfer between external apps, etc. remain unavailable until their specific action adapters and service restrictions are verified. Instagram publishing requires the appropriate eligible account and permissions.
- Always-on schedules, external triggers/notifications, cross-worker long-running actions and Windows desktop control need a durable worker/approved local companion. Current steps run on explicit user approval in a request; existing Scheduler/Agents are preserved, but are not automatically authorized to operate these new connected accounts. AIRA in-app reminders are saved, not guaranteed out-of-app notifications.
- Explicit external send/post must expose exact account, destination, content and files at approval. No background provider invocation or arbitrary browser/desktop access has been enabled.
- No public branch update or Vercel changes yet. Schema changes add four private tables. Preserve the V3 checkpoint, review the cumulative code, then obtain the separate permission for protected Preview code upload and a verified Preview database backup/restore + additive migration. Production remains unchanged; only after successful live protected Preview review and separate Production approval may it be promoted.

## Regression evidence

The local backend and browser tests use isolated fixtures only. Historical schema migration tests remain intact; a disposable restored V3 database test verifies the new guard and additive upgrade without touching any live database. Test files are included in the implementation patch.

- Final full Python test run: **478 executed, 477 passed, 1 skipped** (227 core with one skip; 251 regression). Both suites returned OK. Targeted automation and migration suite: 18 passed. No provider key or remote DB used.
- New integrated real-local browser suite passed at 1360, 390 and 360 px: signed-in DOT typed command, synthetic browser speech input and speech output, regular Chat command, exact approval, Tasks and Library persistence, disconnected state, Agents activity and mobile dialog fit.
- Existing Chat shell, workspace tools and Model Hub browser fixtures passed at 1360, 390 and 360 px. One earlier concurrent test had a navigation timeout; the standalone retry passed all sizes. Existing UI behavior was not treated as failed based on that transient timeout.
- Final desktop and mobile design rendered and inspected: sky-blue cards, subtle motion with reduced-motion support, status badges, visible sticky close button and scrollable responsive layout; nothing named after the reference product is shown as AIRA branding.
- JavaScript syntax verification passed for all changed JavaScript; offline manifest and expected asset count both 176. No actual microphone hardware, live model inference, external OAuth credentials or paid action was exercised.
- Direct Google credential and managed auth paths were tested with synthetic transport responses, including wrong-account rejection, callback identity validation, CSRF, invalid action parameters, exact reference transfer, repeat/replay protection, ambiguous-outcome stop, disabled-provider zero calls, and safe output projection.

## Changed files (incremental from V3 checkpoint)
    A	aira_core/automation.py
    A	aira_core/automation_catalog.py
    A	aira_core/automation_google.py
    A	aira_core/automation_managed.py
    M	aira_core/server_secrets.py
    M	aira_local.py
    M	app.py
    A	docs/AIRA_AUTOMATION_HANDOVER.md
    M	pages/index.html
    M	pages/privacy.html
    M	pages/public/download.html
    M	public/service-worker.js
    M	public/static/agents.js
    A	public/static/aira-automation.css
    A	public/static/aira-automation.js
    M	public/static/app.js
    M	public/static/assistant-views.js
    M	public/static/chat-kit.js
    M	public/static/dot-agents.js
    M	public/static/dot-call.js
    M	public/static/offline-workspace.js
    A	test_automation.py
    M	test_release.py
    A	tests/automation_ui.cjs
    M	tests/run_brain_ui.sh
    M	tests/test_navigation_contract.py
    M	tests/test_route_snapshot.py
    M	tests/workspace_server.py
