# AIRA Core integration guide

## Audit and scope

The base is production commit `a1db825819c367d0eba95bda40e2bd4908cbea89` on `feature/aira-my-day-20261228`. The older default branch was excluded. The pre-change source archive was checked against the Git tree for all 320 files. The development branch is `dev/aira-core-20261229`. It has no production rollout or data transfer step.

| Component | Responsibility |
| --- | --- |
| pages, public/static | Existing chat, Spaces, My Day, modes, mobile layout, desktop and motion assets. AbortController cancels a turn. The UI coalesces streamed Markdown on phones. |
| app.py | Flask sessions, same-origin checks, validation, user-scoped quotas, prompting, text streaming and safe errors. |
| aira_core/contracts.py | Private settings and the boundary between internal events and an external wire format. |
| aira_core/engine.py | Single transport, timeout budget, cancellation, retry and cooldown. Shared by chat, Spaces, feature helpers and DOT through stream_ai. |
| brain.py, conversations.py, features.py, aira_core/memory.py | Local arithmetic, multi-step checks, follow-up anchors, saved notes, matching prior chats and preferences. |
| aira_core/tools.py | Server-only permission checks for bound operations. No model-directed writes. |
| aira_core/storage.py, dbx.py, aira_core/backup.py | SQLite transactions, per-thread Turso sessions and offline snapshot tooling. |

The previous multi-provider chat picker, cross-provider review and automatic fallback are retired. Existing optional integrations such as voice, web search, image creation and device tools are separate. Keep their keys unset for isolated tests. No new provider is required. Existing production settings have not been edited.

## Start safely

Use a clean checkout, a new virtual environment, Python 3.12 and a new private directory. Keep any real .env file out of the checkout. On a POSIX shell run

```sh
python -m pip install -r requirements.txt
work=$(mktemp -d)
export DB_PATH="$work/dev.db" TURSO_DATABASE_URL="" TURSO_AUTH_TOKEN=""
export AIRA_API_URL="" AIRA_API_KEY="" AIRA_API_MODEL=""
export AIRA_ENV=development AIRA_API_CONTRACT=mock SEARCH_ENABLED=0
export PASSWORD_LOGIN=1
python app.py
```

Open http://127.0.0.1:5000/chat and sign in using a disposable account. The mock displays a development notice and returns a fixed labeled message. A simple calculation may be handled locally. A mock cannot measure model quality. Restart after configuration changes. Clear AIRA_API_CONTRACT for the default offline state (HTTP 503). Vercel previews force temporary SQLite, ignore Turso settings and disable the chat provider. Use no real user data, secrets or live integrations there. The preview build runs offline tests in a separate process with a fresh database.

## Server-only configuration

| Variable | Meaning |
| --- | --- |
| AIRA_API_CONTRACT | Empty disables chat. `mock` works only in explicit local development with no key or endpoint. `example-v1` selects the optional reference codec. Register a distinct name for your confirmed format. |
| AIRA_API_URL | Full HTTPS POST URL including the exact path, without user info, query string or fragment. No appended path or redirects. HTTP is restricted to loopback in local development. |
| AIRA_API_AUTH | Explicitly choose `bearer`, `x-api-key` or `none` for HTTP. Other schemes need a reviewed implementation. |
| AIRA_API_KEY | Server secret for the first two schemes. Leave empty for none. Never place it in browser code, a request body from the browser, Git or examples. |
| AIRA_API_MODEL | Optional private model identifier, interpreted by the selected codec. |
| AIRA_API_RETRY_SAFE | Leave at 0 until the server guarantees idempotent replay for the same Idempotency-Key. |
| AIRA_API_VISION | Default 0. Enable only after image input and privacy tests pass. |
| AIRA_ALLOW_GUEST_CHAT | Default 0 requires a session. Set to 1 only for intentionally public basic chat. Documents, saved history and research remain account scoped. |
| AIRA_ENV | Set to development only for local tests. Remove for real deployments. |

Use the host's private configuration facility. AIRA does not read the former provider variables for chat. A configured status indicates valid settings only. It does not verify API reachability.

## Contract handoff

Before wiring the real API, supply a redacted example of the HTTP method and path, auth header name and scheme, model identifier rules, request fields, accepted roles, input and output limits, success JSON, streaming data with final and error events, retry semantics and any cancellation endpoint. Include response content types and one 429 example. Keep the actual credential private.

1. Implement the `Contract` protocol in aira_core/contracts.py or another server module. Register an instance under your version name in CONTRACTS. Select that exact name in AIRA_API_CONTRACT. Unknown names fail closed.
2. Implement `encode(turn, model) -> dict`. TurnRequest has system (string), messages (ordered user and assistant turns), limit (integer output budget), temperature (float) and effort (optional hint). Content is a string or, when enabled, text and image parts. Never forward cookies, browser authorization or private IDs. Minimize the contextual text sent to the API.
3. Implement `decode(response) -> Iterator[Event]`. Consume bounded bytes, validate status and framing, emit Event(text=...) and finish with Event(done=True). Raise AIError with a safe fixed message for unsupported or truncated content. Do not log provider bodies or headers. Change the transport explicitly if the confirmed API requires another method, non-JSON requests, custom signing, async jobs or a separate cancel operation.
4. Add real redacted fixtures to test_core_api.py. Run all local checks. Use an isolated staging account and synthetic conversations for the first authorized live test. Verify incremental delivery, a user stop, expiration, 429s, a dropped stream, duplicate prevention, permissions and privacy before requesting production approval.

### Reference fixture only

The owner API format is pending. The example codec accepts this optional JSON POST shape. The system message is built by the server.

```json
{"messages":[{"role":"system","content":"Test instructions"},{"role":"user","content":"Hello"}],"stream":true,"max_tokens":128,"temperature":0.3,"model":"fixture"}
```

The model field is omitted if empty. A 200 application/json reply may contain `{"reply":"[DEVELOPMENT MOCK] Hello"}` or a choices array with message.content. A 200 text/event-stream uses one JSON object per data line and a terminal marker or finish_reason of stop.

```text
data: {"choices":[{"delta":{"content":"[DEVELOPMENT MOCK] Hello"}}]}

data: [DONE]

```

The browser still posts to /api/chat with the account session and JSON such as `{"messages":[{"role":"user","content":"Hello"}],"use_memory":true,"use_preferences":false,"use_history":false,"temporary":false,"search":false}`. The main chat sends X-Aira-Owner to detect stale tabs. The server derives identity from the session. The response is streamed UTF-8 text/plain with X-Messages-Left and no-store. Invalid input, missing authentication, account change, rate limit and unavailable setup can return 400, 401, 409, 429 and 503 respectively. After streaming starts, failures appear as warning text. A first upstream 429 can be a streamed warning. Subsequent cooldown requests receive HTTP 429 and Retry-After.

The transport permits up to 2 MiB per example response. It uses a five-second connect timeout, twenty-second read inactivity timeout and a cooperative 48-second budget per generation. The budget is checked between operations. Synchronous reads may block until timeout. Multi-step research or planning can consume multiple budgets. Browser stop closes the stream on disconnect when the server observes it. Upstream compute cancellation requires provider support. One opt-in replay is possible before output on connect timeout, 429, 502, 503 or 504 with a short wait. Never replay partial answers. Provider cooldown is per process. AIRA's existing database usage limits still apply. Distributed provider throttling requires a future shared coordinator.

## Memory and permissions

For a signed-in regular chat, conversation options can disable memory and preference use or disable style preferences while keeping relevant notes. Matching prior chats require separate opt-in and reset on chat change. Retrieval reads the newest 30 active threads from the same user and project, excludes the current thread, ranks up to 12 recent turns per thread, and returns at most three unique user excerpts. Documents require owner checks. References are untrusted text. Temporary chat excludes saved notes, preferences, projects, file references, prior chats and AI activity traces. It still sends the current conversation to the selected transport.

The server grants calculator planning and search from explicit request flags. Saved files require an authenticated regular chat. Research requires login and existing rate limits. Unknown tools and future external actions are denied. Existing My Day confirmation remains separate. Before adding a write operation, bind a server handler, validate arguments, scope resources to the session and require a single-use confirmation tied to that exact action. Never derive grants from model text.

## Verify a database backup

Use a private encrypted directory outside Git. Never import a live database into a preview. The snapshot command reads SQLite through a consistent read transaction. Use a trusted, completed SQLite export from the owner account for Turso. This tool does not fetch, overwrite or migrate the remote database. Verify the export's database identity, snapshot time and expected row counts separately. A stale export can pass all local checks.

```sh
python -m aira_core.backup snapshot /private/source.db /private/aira-snapshot.db
python -m aira_core.backup verify /private/aira-snapshot.db
python -m aira_core.backup restore /private/aira-snapshot.db /private/restore-test.db
```

Keep both the snapshot and its .json manifest together. Retain the printed SHA-256 separately in trusted storage. The manifest detects corruption and does not authenticate an untrusted source. Verification checks SQLite integrity, foreign keys, schema and table counts. Restore requires a new path and verifies the copied bytes. Only inspect the restored copy in isolation. Existing schema mismatches block automatic migration. Do not start the app against a live backup, as ordinary application startup can run scheduled maintenance. A code archive excludes remote databases, external files and host secrets. Keep the original database and production deployment until a separately approved cutover and rollback drill.

## Repeatable checks

Use a clean checkout without .env and a disposable directory. The test client uses synthetic sessions and a loopback HTTP fixture. The Chromium runner installs its pinned browser dependencies into a temporary directory.

```sh
work=$(mktemp -d)
env -i PATH="$PATH" HOME="$work" DB_PATH="$work/tests.db" PASSWORD_LOGIN=1 python -m unittest test_core_api test_chat_retry test_core_storage
env -i PATH="$PATH" HOME="$work" DB_PATH="$work/all.db" PASSWORD_LOGIN=1 python -m unittest discover
node scripts/test_home_motion.cjs
node tests/brain_context.cjs
TZ=Asia/Kolkata node tests/day_intent.cjs
python tests/day_server.py
env -i PATH="$PATH" HOME="$work" DB_PATH="$work/legacy.db" PASSWORD_LOGIN=1 python -m unittest discover -s tests
```

The last command runs the separate legacy suite. It already had failures at the audited base. Track its results separately from the preview gate. It must be investigated before a production release. Roll back this development work by leaving production at the audited commit. No schema changes or migration are part of this branch.

## Temporary Groq restoration for the protected development preview

Prince explicitly requested restoring his existing Groq connection for DOT testing while his own API is built. This is a limited, text-only preview opt-in, not a production switch. Set the non-secret `AIRA_PREVIEW_GROQ=1` only in Vercel Preview, scoped to `dev/aira-workspace-20261229`. The server requires that exact branch, the official `https://api.groq.com/openai/v1` base (or its exact chat-completions endpoint), a stored `AI_API_KEY`, and an allowlisted stored `AI_MODEL` supported by this adapter. Do not paste or reveal secrets. This cannot activate on production or other preview branches. The database stays disposable, guest AI access is restricted to the isolated first-chat trial described below, output is capped and no fallback provider or hosted model tools are enabled. The account/global preview budgets are reduced to 20/100 daily messages, subject to the isolated preview storage and provider quota. Keep Vercel SSO protection enabled.

A small synthetic live probe runs only on the explicitly approved restoration commit after offline CI checks, and reports only completion/availability/latency. It does not print a key, model response or audio, or use personal records. A rerun of that exact commit can consume another tiny provider call. Groq generates answers; ElevenLabs can render speech only after the user chooses it. Browser and device microphone consent remain required. The speaker test is independent of model generation. A successful provider byte-response does not prove physical speaker playback or real-time duplex interruption; those require testing on the owner's device. To disable the temporary preview integration remove or set the opt-in flag to 0 and redeploy the protected preview. The future owner API contract remains available independently.


### Free first chat (protected development preview only)
The opt-in Groq preview offers an unauthenticated AIRA visitor one text-only trial per pseudonymous IP per day, with two attempts and existing global budget, on the disposable preview database. Chat history, private memory, attachments, provider selection and external tools are not accepted by the trial endpoint. The browser offers free sign-in only after completion; premium is optional. Account authentication remains mandatory for signed-in chat and private capabilities. The preview quota is instance-local and is **not sufficient for a public production trial**. A shared durable quota, trusted client identity, abuse monitoring and production approval are required before enabling anonymous provider access on the public site.

### Long chat content and system-map preview
Protected preview uses a 50,000-character signed-in text limit and a 24,000-character guest limit. Long inputs remain intact in the editor and are rejected explicitly when above the configured limit. Groq completion requests are bounded to 8,192 tokens for complex signed-in code tasks, while guest requests keep their much smaller output budget and existing attempt quotas. This is a ceiling, not a guarantee of a complete answer; provider quota, context and finish status are still enforced. Long code blocks and answers are presented as collapsible file-like cards with local copy and download actions; saved message content is not silently cut. The original AIRA system-map homepage is selected only on the approved protected development branch; its example flows and illustrations are explanatory, not claims of completed live tasks or provider availability.

### Empty-answer recovery and intact long prompts
Preview signed-in prompt limit is 50,000 characters; guest first prompt limit is 24,000 characters. Large design briefs go to ordinary chat/model routing rather than being silently shortened to a workflow action. A signed-in text-only Groq completion with no visible text may retry once using the same model and lower reasoning, at most 4,096 additional completion tokens within the existing time budget. Guest, action and partial-output calls never use this recovery. No provider switch occurs. Guest drafts deliberately carried through free sign-in are restored for review, not auto-submitted.

### Sky-cyan homepage redesign
The protected development branch selects the AIRA bowl-glow homepage instead of the previous dark system map. The map remains available under /experience and AIRA 2.0 remains separate. The new design uses local open-licensed Inter Tight, procedural canvas and SVG art, reversible scroll reveals, keyboard-accessible navigation and reduced-motion fallback. The feature tiles are AIRA's own capability directory, not fictional partners or guarantees of live third-party integration. The one-time long-prompt CI probe uses a synthetic 50,000-character brief with a tiny response cap and does not submit personal content.

### Persistent protected-preview sessions
The default preview still discards the production Turso connection and uses instance-local SQLite, so a fresh server instance can lose preview sessions. To enable reliable signed-in Spaces/Business/chat, separately create a **new empty** preview Turso database (never use a production backup or production account records). Configure branch-scoped Preview variables: AIRA_PREVIEW_DB_ENABLED=1, AIRA_PREVIEW_TURSO_URL and AIRA_PREVIEW_TURSO_TOKEN. The configured preview host and token must both differ from the existing production host and token; invalid, same-host or partial configuration fails closed. No preview connection is enabled on production or other branches. An empty isolated database initializes its schema; existing unknown schema migrations remain forbidden. Users sign in again with disposable preview accounts. Spaces/Business show the session error and explicit retry/sign-in controls rather than looping. Separate approval and verified production backup/restore are still required before any production migration.

### Feature authentication and route audit
The current regression checks exercise 40 page routes, 34 safe GET API families with guest and authenticated fixture users, and 50 workspace hash screens on a disposable local database. Private routes must reject guest calls and normal signed-in users must not receive unexpected 401/5xx. Administrator/editor-only endpoints may correctly reject a basic account. Browser route scan source is tests/feature_routes.cjs; run it only against a disposable local server (AIRA_AUDIT_ORIGIN). The scan verifies initial rendering and read access; it does not prove every external service, device, payment or write action. Session expiration is surfaced in the app and explicit safe feature return URLs are allowlisted. Private tools are gated before invocation; expired export requests do not navigate users to raw JSON.
