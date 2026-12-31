# AIRA V3 text-chat implementation — local handoff

## Scope, baseline, and release boundary

User-approved isolated local implementation only. Upstream base is PRINCE456458/AIRA `dev/aira-workspace-20261229`, commit `41eee2d665ef5feef5e3873363123375eab22089`, tree `c3b5f7a20ab54f4bce54b58a0fcf0a164961d041`. Previous V2 text-chat local checkpoint `708570466f62ae03a350fd0d522c3c5f0005741f` has been preserved. No public branch push, deployment, live database write/migration, payment, credential exposure, or change to the original production deployment was made. Voice, Workspace, App/Website Builder and Prince Studio are not replaced or extended.

The prior deployed Preview is ready with 11 verified-free OpenRouter catalog entries, but its single real generation smoke failed. All V3 functionality claims here are source-level/local fixture or isolated SQLite + browser evidence, not live model accuracy or completed production integration.

## What changed

- Existing Flask chat contract remains plaintext for older clients; opt-in signed-in regular text streaming gets typed sequenced run events. A bounded same-worker process registry offers one replay GET, with owner-bound cursor, temporary no replay, cancellation and duplicate run handling. Explicit user confirmation is required to stop and send a replacement instruction. A lost worker/expired stream will never silently resubmit.
- Prompt preservation and Unicode length counting, explicit context/storage limits, non-destructive overflow rejection, exact whitespace and draft recovery, and selected-model metadata from the existing OpenRouter adapter. V3 supplemental selected evidence is separate, labelled untrusted user-role content; original direct message stays intact. Explicit selected file-only and no-web choices suppress other retrieval/tool requests.
- Part C runtime guidance is included once in regular text chat. Current conversation ancestry supports explicit corrections and two-choice references, while the user-enabled context panel supports saved pins, immutable quotes, branch fork and switching, and manually guided/pending tasks. No speculative global memory edits.
- Selective paragraph builder uses server-side ownership/revision/range validation, one explicitly requested text-only preview, exact non-selected prefix/suffix, apply and undo. Complete non-code paragraphs only; stale, code-fence and strict JSON edits are rejected. User chooses a verified free model; no paid fallback.
- Context, templates, quality, actual free model comparison, answer styles and file controls are accessible through the existing ChatKit + menu. Separate opt-in provenance consent records only attested model/run metrics and answer digest, not raw model responses or chat text in metrics. Existing independent AI Activity consent does not enable new provenance.
- Selected docs evidence with exact saved-text coordinates, read-only explicit CSV arithmetic, local explicit download/revision panels, safe code copying, and clear unsupported capabilities. UI does not invent original PDF page numbers, OCR or file download links.

## V3 B01–B27 evidence map

“Local pass” is limited to declared isolated tests and synthetic data; “partial” highlights the full acceptance gaps that remain. Real OpenRouter output remains unverified.

| ID | State and evidence | Remaining limitations |
|---|---|---|
| B01 | Draft-only language-aware follow-up controls tested, no model or external call upon tap. | Deterministic suggestions are broad, not generated topic-specific semantic recommendations; short/strict replies suppress suggestions. |
| B02 | Isolated SQLite + actual browser: exact source revision, selected Unicode quote, remove/jump, owner scope. | Quotes reference existing saved answer revision; edits leave stale rather than silently substituting. |
| B03 | Actual browser user/assistant fork, parent/sibling branch switching and owner-scoped prefix copy. Family exclusion for broad history lookup added. | Branches are materialized prefix snapshots, not a graph-based storage engine; new unsaved chat must first be saved. |
| B04 | Actual browser private pins, explicit per-chat opt-in, removal/conflicts; mandatory context rejected if it cannot fit. | Explicit user pins only, no automatic global preference mutation. |
| B05 | Real Flask routes and actual Chat UI fixture: immutable paragraph range, stale/foreign denial, apply+undo, duplicated paragraph exact prefix/suffix. | One non-code paragraph only; real generative replacement needs successful provider. No arbitrary code execution. |
| B06 | Explicit per-message styles, preserved model and effort; Fast/Balanced/Deep. | Actual stylistic model quality not benchmarked. |
| B07 | Actual Chat shell fixture: frozen equal visible text, two distinct verified free models, explicit quota consent, independent cancellation, one chosen response added. | Attachments, pins, project context and private memory deliberately excluded or blocked; real provider independent cancellation not verified. |
| B08 | Focused clarification guidance and exact missing-second-file check; ordinary simple prompt not forced into clarification. | Semantic ambiguity beyond explicit checks is model dependent. |
| B09 | Actual supplied pin/quote/correction/task receipt, memory/summary presence markers, selected evidence separate. | Memory/summary receipt does not expose private record contents or pretend to know causal influence. |
| B10 | Explicit scoped port/key corrections and shorthand resolving from prior user anchor; conflicting pins flagged. Tests include 8000→8007. | Bounded explicit grammar, not a universal contradiction detector. |
| B11 | Temporary no V3 saved context, quality/feedback write, durable run recovery or local draft; existing temporary transcript controls preserved. | Provider retention remains subject to its policy; no claim to control upstream logs. |
| B12 | Python/JS, real Flask mock run: owner-bound replay, duplicate rejected, sequence gap, 17→18 once, stopped/expired. | Same worker only, bounded 48s run and 90s retention; no cross-worker durable or post-refresh universal recovery. |
| B13 | Private server-scoped template CRUD/search/variables, review/edit draft, unresolved variables blocked; browser fixture three widths. | Length and per-user count caps remain. |
| B14 | Optional private revision feedback exact saved digest and attested model provenance, revise/retract. | User must explicitly opt in to V3 provenance. Legacy, manually revised or duplicate ambiguous responses cannot be falsely attributed. |
| B15 | Synthetic fixture: 8/10 = 80% benchmark accuracy, 2/20 = 10% noncancelled failures; actual observed latency/usage where available and missing metric labels. | No live benchmark accuracy score. Language currently unknown unless trace supplies a verified dimension. No training consent inferred. |
| B16 | Same-ancestry explicit first/second option and multilingual follow-up fixture; manual pending choice state, no casual yes grants permission. | General active-task semantics still model-dependent; no automatic cross-branch pending state. |
| B17 | Existing language guidance preserved; exact multilingual prompt/fixture handling and Part C correction instructions. | Real English/Hindi/Hinglish/Gujarati answer quality and script consistency must be measured separately. |
| B18 | Strict JSON buffered to validate entire output, duplicate keys, exact requested keys and deterministic addition/units. Invalid answer fails explicitly, not marked complete. | General semantic/factual validation not universal, no automatic paid repair call. |
| B19 | Server checks only-selected files, no-web, strict output, auth/allowlisted model, request/time/stop before tools; existing quotas. | No claim every legacy feature is a universal agent tool. Live tool behavior depends on actual service and permission. |
| B20 | Actual source ledger for retrieved web snippets, date labels, unknown source and failed lookup checks. | Full-page reading/primary-source provenance and real search are unverified; snippet-only explicitly labelled. |
| B21 | Owner-scoped selected documents with exact saved-text lines/offsets, partial coverage and the synthetic 30→14 policy test. | Original extracted PDF page mapping / original sheet cell coordinates not present in existing DB; cannot invent them. |
| B22 | Existing photo preview/removal, visible-secret warning, configured vision-only handling and no-OCR claims. | No real OCR/vision test; selected OpenRouter chat models are text-only; use configured default vision or paste text. |
| B23 | Explicit CSV selected-file calculator, isolated exact 300 / mean100 / 3 valid + one skipped and denominator-zero tests. | Bounded CSV operations only, no arbitrary generated code execution/durable chart synchronizer. |
| B24 | Real browser fixtures: safe Markdown, exact code clipboard, 360px tables, source math and split Unicode. | Inert selectable math source fallback, not full TeX mathematical typesetting. |
| B25 | Actual browser local CSV original/revised download bytes, one cell edit; local TXT/MD/JSON/CSV/JS/PY/HTML/CSS answer-byte files, validate and download explicitly. | File revisions are local session-only and not durable cloud histories; current provider-generated answer/live file output remains unverified. |
| B26 | Explicit stop/revised request, per-run owner ID and no duplicate same-worker generation; late events ignored and partial text retained. | Best-effort cooperative provider/worker cancellation; no guarantee external endpoint instantly stops, and no automatic paid re-run. |
| B27 | User-guided state/pending next action saved on selected branch; Part C one-step help and explicit checklist exit. | Verified action outputs must be reported by user; no tool success fabricated. Live tutoring quality not measured. |

## Testing (local, not production)

- V2 baseline: 421 automated tests executed; 420 passed and 1 skipped, 3 responsive sizes.
- V2 expanded checkpoint: 428 run; 427 passed, 1 skipped.
- V3 isolated integration covers saved chat owner, stale revisions, strict JSON arithmetic, selected doc current text and context separation, duplicate provider call/replay, temp feedback bypass, and proven local backup/restore with additive schema. Selected model compare app shell and V3 context/quality UI use mocked provider or no model calls and real Flask/SQLite fixture where specified.
- Python run: `UV_CACHE_DIR=/tmp/aira-uv-cache uv run --offline --no-project --with-requirements requirements.txt python -m unittest discover` and `... python -m unittest discover -s tests` using disposable database, never a configured remote DB.
- Node parser tests: `node tests/chat_stream_events.cjs`, `node tests/chat_v3_runs.cjs`, `node tests/chat_v3_localfiles.cjs`. Browser verification: `tests/brain_ui.cjs`, `tests/model_hub_ui.cjs`, `tests/chat_v3_app_actions.cjs`, `tests/chat_v3_{context,edits,compare,evidence,library}_ui.cjs` with pinned Chromium; no actual user prompts.
- English/Hindi/Hinglish/Gujarati four-case deterministic objective benchmark is fixture-only. Real selected-model inference and true latency/quality baseline comparisons remain unverified; do not infer live correctness from these fixtures. No fake p95 or speed improvement.

## New storage and migration boundary

V3 adds branch context and V3 private prompt templates, explicit quality consent, chat attempts, revision feedback and benchmark observations, with owner indexes. No migration ran on any real database. Historical schema guard is unchanged, so a new deployment against an existing preview or production DB may intentionally block if not explicitly migrated. A disposable local backup/restore test verifies the old snapshot, refusal before approval, explicitly adds tables on the restored test copy, preserves existing users/records, advances only its test marker and confirms automatic migration is not called. Before any real preview schema move, obtain owner approval for a verified backup/restore; production is a separate gate. Never reuse production data for Preview. Roll back by reverting the local V3 commit / previous reviewed Preview; for real data, use separately authorized backup and migration plan.

## What is necessary to reach production

1. Review local implementation and documented limitations; confirm protected Preview code upload separately. Do not automatically push.
2. Approve isolated preview DB backup/restore and additive migration separately. Never advance a production schema marker based on fixture tests.
3. After preview is reviewed, explicitly approve bounded free-only per-model synthetic tests (no private chats, no key in chat, no paid fallback). Diagnose the last real OpenRouter reply failure with sanitized model ID/status; a catalog listing is not a successful answer.
4. Verify persistent login, actual chat provider response, security, and mobile UI in the protected build.
5. Only after successful preview review and verified production backup/restore, ask for explicit production deployment approval and separate production key enablement.

## Measured before/after and regression evidence

The upstream source and final local code ran the identical synthetic multilingual prompt validation cases (including leading/trailing whitespace). This is a local `clean_messages` source test, **not provider delivery latency**.

| Input characters | Upstream exact | Final local exact |
|---:|---|---|
| 2,001 | No | Yes |
| 12,000 | No | Yes |
| 40,000 | No | Yes |
| 50,000 | No | Yes |

Upstream validation preserved 0/4 inputs exactly; final local validation preserved 4/4. Single measured validation runs were 0.03–0.10 ms upstream and 0.04–0.12 ms locally. These microbenchmarks are not proof of a speed improvement, and provider-specific context limits still apply. Live model comparisons and inference latency were not measured.

Final browser checks:
- Existing chat shell (guest trial, long code, compact actions, dashboard): 1360/390/360 px passed. Model Hub (exact whitespace, draft recovery, stream completion and continue): 1360/390/360 px passed using provider fixture.
- Actual shell selective paragraph apply/undo and two-model comparison with exactly one selected result saved: 1360/360 px passed using fixture. V3 context pin/quote/branch and opt-in quality/template controls passed integrated browser checks; standalone edit, compare, evidence and local-file browser fixtures passed.
- Existing workspace tools, Image Studio, shopping personalization, Task templates and Explore/Canvas fixture suites passed at 1360/390/360 px. Shopping Research fixture passed at 360 px.
- Existing Spaces, Smart Library, Study Roadmap and Files workspace passed browser tests with isolated local SQLite; login redesign passed 1360/390/360 px. No real provider or remote database used.
- SSE/Unicode parser, V3 run replay/parser and local exact-file-byte Node tests passed. All new V3 JavaScript passed syntax checks. Source review excludes credentials, user DBs, private attachments and screenshots from the patch.

Final full backend rerun after the last source changes: **467 executed, 466 passed, 1 skipped** (216 core in 35.588 s, 251 regression in 2.148 s). Both suites returned OK. The skipped test was also skipped in the baseline; it is not counted as a pass. Against the 421-test upstream baseline this is 46 additional executed tests. Test timings are local, not real inference latency.

## Exact changed files (V2 plus V3 versus the verified upstream source)

The accompanying patch is cumulative from the verified upstream tree; apply to that baseline only, not blindly to an unrelated checkout. It includes the following source, tests and documentation. No credentials, external model weights, database or user content are included.
    A	aira_core/chat_context.py
    A	aira_core/chat_v3_context.py
    A	aira_core/chat_v3_edits.py
    A	aira_core/chat_v3_evidence.py
    A	aira_core/chat_v3_library.py
    A	aira_core/chat_v3_policy.py
    A	aira_core/chat_v3_preferences.py
    A	aira_core/chat_v3_runs.py
    M	aira_core/contracts.py
    M	aira_core/engine.py
    M	aira_core/model_hub.py
    M	app.py
    M	conversations.py
    A	docs/AIRA_V3_IMPLEMENTATION.md
    A	docs/TEXT_CHAT_RELIABILITY_AUDIT.md
    M	pages/index.html
    M	public/service-worker.js
    M	public/static/app.js
    M	public/static/chat-clean.css
    M	public/static/chat-composer-tools.js
    M	public/static/chat-kit.js
    A	public/static/chat-stream.js
    A	public/static/chat-v3-compare.css
    A	public/static/chat-v3-compare.js
    A	public/static/chat-v3-context.css
    A	public/static/chat-v3-context.js
    A	public/static/chat-v3-edits.css
    A	public/static/chat-v3-edits.js
    A	public/static/chat-v3-evidence.css
    A	public/static/chat-v3-evidence.js
    A	public/static/chat-v3-init.js
    A	public/static/chat-v3-integration.css
    A	public/static/chat-v3-library.css
    A	public/static/chat-v3-library.js
    A	public/static/chat-v3-localfiles.js
    A	public/static/chat-v3-runs.js
    M	public/static/model-picker.js
    M	public/static/offline-workspace.js
    A	scripts/benchmark_text_chat.py
    M	scripts/check_preview_openrouter.py
    A	test_chat_v3_context.py
    A	test_chat_v3_integration.py
    A	test_chat_v3_library.py
    A	test_chat_v3_policy.py
    A	test_chat_v3_runs.py
    M	test_core_api.py
    M	test_model_hub.py
    M	test_release.py
    M	tests/brain_ui.cjs
    A	tests/chat_stream_events.cjs
    A	tests/chat_v3_app_actions.cjs
    A	tests/chat_v3_compare_ui.cjs
    A	tests/chat_v3_context_ui.cjs
    A	tests/chat_v3_edits_ui.cjs
    A	tests/chat_v3_evidence_ui.cjs
    A	tests/chat_v3_library_ui.cjs
    A	tests/chat_v3_localfiles.cjs
    A	tests/chat_v3_runs.cjs
    M	tests/model_hub_ui.cjs
    M	tests/run_brain_ui.sh
    M	tests/test_chat_runtime.py
    A	tests/test_chat_v3_edits.py
    A	tests/test_chat_v3_evidence.py
    A	tests/test_chat_v3_preferences.py
    M	tests/workspace_server.py
    M	verify_preview.sh
