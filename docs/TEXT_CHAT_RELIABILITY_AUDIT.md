# AIRA text chat reliability – local review branch

Baseline: protected development commit `41eee2d665ef5feef5e3873363123375eab22089`,
source tree `c3b5f7a20ab54f4bce54b58a0fcf0a164961d041`. No production, database schema, Voice, Workspace, Website Builder or App Builder release changes.

## Audit findings and fixes

| Area | Baseline | New behavior |
| --- | --- | --- |
| Composer | Trimmed typed text and queued drafts; JS UTF-16 length disagreed with Python length for emoji | Exact submitted text, Unicode-codepoint character count; whitespace-only prompts cannot send |
| Chat transport | User messages trimmed on server; earlier assistant text silently limited | Normal text chat preserves content; over-limit errors explicit |
| Context | Browser supplied last 24 turns, server bounded 64k characters without a visible notice | Visible omitted-turn notice; OpenRouter metadata-derived context/output guard additionally reserves instructions and latest prompt, removes only old turns, fails safely on overflow |
| Models | Free-only selection but no detailed capacity metadata | Real catalog context/output metadata, documented supported reasoning efforts, omit unsupported temperature; no paid fallback |
| Streaming | Plain body warnings inferred completion | Opt-in text/event-stream with delta and terminal events; legacy contract retained for other clients; missing terminal signal = incomplete |
| Partial answer | Appended warning strings into content | Preserves raw partial text with separate status; length-limited answer can explicitly continue on same available free model |
| Persistence | Local last 40 messages and server last 200 silently copied; versions limited to 20k strings | Local full history attempted; storage failure visible; server rejects >200 rather than overwriting; full prior answers preserved within existing overall cap |
| Presets | Hidden quick/auto/deep control and Think Deeper toggle | Fast, Balanced (adaptive), Deep reasoning in the tools menu; Think Deeper still works |
| Logging | Unexpected exception text potentially included private context | Log sanitized exception type and reference, not raw exception text |

Existing chat search, rename, archive, export, memory controls, account isolation, and approved tool workflows remain. No new provider account, secret, paid call, or schema migration required. AIRA's original 50,000-character signed-in and 24,000 guest limits remain; individual model limits can be smaller. The byte-based context estimate is conservatively high and is not a provider tokenizer or exact usage count. Older turns are omitted from provider context, never from the saved chat; the existing relevant-history summaries and memory controls still apply.

Official OpenRouter metadata references: https://openrouter.ai/docs/guides/overview/models and https://openrouter.ai/docs/guides/best-practices/reasoning-tokens. Model context and output ceilings are not guarantees of availability or answer length.

## Verification

- Baseline local: 185 core (1 skipped) + 236 regression = 421 run; 420 passed.
- Exact preservation fixtures: 2,001 / 12,000 / 40,000 / 50,000 codepoints, Hindi, Gujarati, emoji, indented code and boundary whitespace. Compare the complete input at adapter and SQLite readback. No real provider calls in these fixtures.
- New backend fixture coverage: model limits, unsupported sampling controls, opt-in SSE delta/terminal state, length-limited partial text, oversized storage refusal without overwrite, full older answer versions. Node streaming parser checks fragmented Unicode frames and missing/duplicate terminal conditions.
- Local baseline UI and updated text chat browser suites use synthetic provider replies. Live reply/latency/answer quality need a separate approved benchmark; no real user messages are required or used.

## Deployment / rollback

Changes are in a local isolated development branch. Do not push or deploy automatically. After user approval and final tests, publish only the reviewed chat changes to the approved private-protected Preview workflow. AIRA uses the existing Preview-only sensitive OpenRouter key and `AIRA_MODEL_HUB_ENABLED=1`. No key values in source. Production alias and database are untouched; require verified backup/restore, Preview login and separate release authorization before production.

Since no migration is introduced, rollback consists of reverting/redeploying the previous reviewed Preview commit and keeping the existing production deployment. Full-history saves intentionally reject chat histories exceeding bounded storage limits instead of deleting existing rows. Export or start another conversation when that happens.

## Remaining work / no fake claims

- Run real free-model tests for selected-model context and long answers under user-authorized quota, plus multilingual answer-quality and latency comparisons against baseline. A successful short reply is not proof of all long outputs.
- Model-specific exact tokenizers are not bundled; provider-reported metadata and conservative estimation are used. Native model context may differ across provider endpoints.
- Continuation is one explicit new follow-up using the existing chat and selected-model allowance; it is not an unlimited background loop. User can compare and export parts. An unavailable model must be selected explicitly again (no paid fallback).
- Existing older history retrieval and opt-in memory controls were preserved; no new cross-user data store or automatic memory extraction added.
- Server-side request idempotency, durable pagination for conversations beyond 200 messages/400k serialized characters, and crash-resilient asynchronous long generations remain larger follow-up projects. Prove provider behavior and data backup before release.
