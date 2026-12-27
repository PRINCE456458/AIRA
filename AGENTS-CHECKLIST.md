# DOT Agents release checklist

This branch is a functional preview. Hosted AI, worker and storage verification are release gates. The existing chat, specialist hub, login and homepage remain available. Use **Agents → Settings → Classic workflows** for the older hub.

## Implemented and tested

- Open /agents in a signed-in workspace. Desktop 1280px and mobile 375px Chromium checks covered the sidebar, template display, editor, tab draft recovery, save, refresh, run, activity, back navigation and actual PDF download.
- Local Flask and SQLite tests covered ownership, optimistic version checks and restore, direct invitations, revocation, Space membership changes, publishing and archive. Private knowledge and memory are runner-scoped. Invited users can inspect and duplicate agent configuration. Never include secrets in instructions.
- A PDF was created, uploaded, parsed, retrieved and referenced by filename in model input. Reviews and specialist delegation passed prior outputs into subsequent calls. The tests substituted model and search responses. They do not establish live model quality or citation accuracy.
- Scheduled dispatch, worker authentication, step state persistence, approval rejection before search, pause and resume, retry, concurrent accounts and cancellation of a running task were exercised. A separate local worker process picked up a due research job and stopped at approval with no browser open.
- Reproduce with python -m unittest discover, python tests/agents_ui.py and python tests/sidebar.py. Browser checks require Python Playwright and Chromium. Use disposable local storage with TURSO_DATABASE_URL unset. Set CHROMIUM_PATH when required.

## Implemented but awaiting configuration

- The AI creator, tests, generation, review and delegation call AIRA's server-side text provider and daily quota. Use the existing provider configuration in app.py on both web and worker hosts. Search uses the existing ddgs installation and needs outbound access. Agents → Settings reports configuration, not a live connection test.
- For unattended work run python agent_worker.py under a process supervisor using the same code, persistent database and server-side provider settings as the web application. Keep preview storage separate from production. Check the last worker timestamp in Scheduled. A foreground task page can advance its own steps without a worker.
- Alternatively have an authenticated external scheduler POST /api/agents/worker/tick with Authorization Bearer and the server CRON_SECRET. Each tick enqueues up to 20 due schedules and processes one runnable step. Use frequent ticks. A single daily invocation cannot service hourly work. No credentials are sent to the client.
- Manually verify hosted Turso migrations and cleanup on an isolated database. Test actual model output, document citations, approved web research and a full scheduled run after closing the browser before release.

## Partially implemented

| Area | Current scope and remaining work |
| --- | --- |
| Discovery and settings | Fifteen templates, search, filters, ranking by recent categories, favorites, ratings, grid/list and client pagination. Individual sidebar pins, marketplace moderation, advanced filters and admin policy controls remain. |
| Builder and chat | Manual and AI-assisted configuration, instructions, language, tone, ordered workflow, test runs, tab-local drafts and bounded follow-up context. No token streaming, per-agent provider selection, synchronized drafts, branching graph or full chat parity. |
| Knowledge and memory | Private document selection, keyword-ranked excerpts with section labels and editable per-agent user memory. No OCR, vector indexing, project-wide memory, external knowledge sync or guaranteed page-level citations. |
| Tools and collaboration | Explicit sequential Generate, Review, Delegate, Knowledge, Web search and Approval steps. Delegate uses a specialist prompt without its own tools. No arbitrary tool planner, recursive delegation, coordinated teams, conditions or loops. |
| Scheduling | Once, hourly, daily and weekly. Missed intervals coalesce. Edited agent versions stop old schedules. Event, email, webhook and file-change triggers remain. |
| History and files | Per-run activity, approval, text results, PDF, DOCX, Markdown and library notes. Spreadsheet, slide, image, video and archive outputs remain. History is retained until deletion. |
| Publishing | Direct run access, Space membership and signed-in publication. No co-editing, custom permission matrix, public anonymous distribution, review process or link expiry. Private visibility still honors direct grants. |
| Analytics and evaluations | Personal counts, elapsed time, activity, manual evaluation, in-page completion notice. No cost or token dashboard, automated benchmarks, email or push alerts. |

## Requires external infrastructure

- An always-on worker or authenticated frequent scheduler and persistent shared storage for unattended execution.
- Sandboxed browser, computer and code execution, OCR and vector services, credential vault, connected app OAuth grants and notification delivery need additional implementation and infrastructure. These tools are unavailable to agents. Existing app connections do not automatically authorize agent actions.

## Outstanding issues

- Cancellation prevents late result commits. A provider request already sent may finish and consume quota. Stale work becomes failed after 180 seconds when polled. Retry is manual. No exact-once guarantee for external calls.
- Search sends the first 200 characters of the goal only after approval. Knowledge and search retrieval use the goal. Step instructions for those tools are descriptive. The model receives bounded evidence and conversation history.
- Complete hosted end-to-end verification, load testing, security review, retention and cost controls, large-history server pagination, accessibility and full dark-theme review before production. Remaining untested controls include AI design, alternate export formats, rating, duplicate, archive restoration UI and production notification behavior.
