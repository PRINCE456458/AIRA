# AIRA / DEMONE intelligence continuation

Base: `7c85a3e30c06c8eae504dd3a52cd860a5bd4e6c1` (workspace development branch). This document maps the current two product blueprints into staged work. AIRA is the application; DEMONE is a versioned orchestration layer, not a claim of independent model training. Only real, verified capabilities may be advertised.

## Current batch: core chat + supervised Agent Mode

- Core: the existing `app.py` chat path, `aira_core/engine.py`, `conversations.py` and `memory_live.py` already supply the custom API transport, conversation persistence/recovery, authorized context and memory. This batch extends the server-allowlisted response style choices and Gujarati guidance; selecting a style cannot grant tools or connect a provider. Quick/Standard/Detailed/Learn/Research guidance/Coding/Creative are response styles; Auto chooses default behavior. The pre-existing thinking selector remains distinct. Actual multilingual answer quality needs the user's real API and measured evaluations.
- Agent: `dot_agents.py` uses authenticated run ownership and versioned workflow snapshots. Approval and rejection now require a challenge bound to the exact pending run/step transition. A failed or interrupted web-search attempt consumes its approval and a retry must request fresh consent. Stale or malformed and cross-account requests fail closed. No external tool is granted by model output. Saving a completed result to Library is idempotent by run and never deletes older notes at a quota boundary.
- The existing UI, 3D animation, account model, database schema and production configuration are unchanged. No schema migration is required for this batch. No live model, new provider or real external tool call is added. In-flight external operations already started may not be cancellable; cancellation blocks subsequent result application, and no provider-side cancellation guarantee is claimed.

## Requirement coverage / release gates

| Blueprint area | Source / current status | Remaining acceptance work |
|---|---|---|
| Audit and existing architecture | Reviewed latest checkout and Vercel preview metadata; partial audit | Review every module before expanded scope |
| DEMONE / conversation identity | Existing core transport + server persona; response style contract updated | Real provider provenance and version compatibility tests |
| Chat UI and history | Existing composer, stable history, retries and recovery; tests on disposable data | Signed-in cross-device and real API streaming test |
| Memory and projects | Existing consent, isolation and references | Long real conversation, corrections/deletion and project isolation end-to-end |
| Research | Existing authorized search and evidence boundaries | Real research evidence/citation validity, source freshness; no invented citations |
| Agent Mode | Scoped approval, retries and Library artifact safety; local fixture tests | Approved real multi-tool run, progress, revocation and provider failure checks |
| Connected Project Workspace | Existing projects, Spaces, docs and tasks | Separate end-to-end project authorization and artifact linkage |
| Study Coach | Existing quizzes, weak-topic review and offline practice | Real student pilot, scoring validation, actual tutoring with configured API |
| Universal API Hub | Future; no user-provided credentials connected by this batch | Separate scope approval, official model discovery, encrypted per-user credentials, SSRF and cost isolation tests |
| Developer API | Future, after API Hub | Scoped sandbox keys, revocation, budgets and independent client test |
| Live Call | Separate future phase; existing voice UI does not prove real-time audio | Consent, captions, interruption, latency and real provider/device tests |
| Windows Desktop Agent | Separate future companion, not available from website alone | Device pairing, least privilege, path/command restrictions, disconnect/stop test |
| Security, privacy and performance | Existing auth/security modules and targeted new regressions | Live backup/restore, dependency advisory remediation, independent review, real-device checks, real latency baselines |
| Real quality evaluation | Existing evaluation harness and synthetic tests | Real provider evaluation by language/task; no claim of real answer quality from mocks |

## Verification and rollback

Use only disposable SQLite fixtures and no production credentials for local tests. Run both Python suites (`python -m unittest discover` and `python -m unittest discover -s tests`) and the browser tests in `tests/agents_ui.py` and `tests/chat_replies.py`. Browser test responses are synthetic. Check the service worker asset version against the HTML. Record observed results, not assumed results. Protect the preview; no live billing or production switch without a separate decision. The real Turso backup/restore and unresolved dependency advisory remain production gates. Roll back this development batch by reverting its commit, not by editing or deleting live records.
