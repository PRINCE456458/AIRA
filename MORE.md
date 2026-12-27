# AIRA More checklist

Open /chat on the preview. Use More → Customize sidebar to pin, reorder, hide, restore or revisit tools. DOT, Spaces and Business are pinned by default. Other tools are under More. Projects stays in its own section by default.

## Implemented and checked locally

| Area | Working scope | Verification |
|---|---|---|
| Navigation | Central registry, active links, desktop popover, mobile sheet, keyboard selection, chat filter, project links, guest preferences, account storage | Chromium at 1280 and 375 px, all 15 tool routes, browser history, Escape, outside click, collapse, drag reorder, pin and reload |
| Images | Prompt styles, suggestions, gallery, fullscreen, reuse, download, favorites and native share where available | Page opened. Generation and native sharing need device and provider checks |
| Library | Library items, search, sort, grid/list, notes, rename, favorites, send short text to chat, download, delete | Created, renamed and favorited a note. Search covers up to 100 matching items |
| Apps | Public GitHub README lookup, Drive through Spaces, built-in tool links, unavailable integrations labeled | Page opened. External credentials and OAuth consent untested |
| Deep research | Domain search hint, server search and synthesis with source list, history, elapsed time, stop waiting, Markdown, Word and PDF export | Checked Markdown source links using controlled results. Stopping the wait does not abort server work |
| Codex | Existing code lab editor and preview | Preview ready state reached |
| Explore GPTs | Starter prompts, searchable private assistants, create, edit, duplicate, delete, launch in chat | Created an assistant and verified instructions reached the test model. Active assistant association stays in this browser tab |
| Projects | Project list, create shortcut, existing project workspace | Created project through API and checked sidebar listing |
| Tasks | Existing task manager with calendar, reminders and Space schedule links | Page opened |
| Canvas | One saved draft per user, Markdown, plain text and sandboxed static HTML, export, selection rewrite, accept/reject and edit undo/redo | Draft save, rendered Markdown, AI edit accept and undo with test provider |
| Study and learn | Lessons, hints, quizzes, flashcards and mock test prompts, document and planner links | Opened generated flashcard with test provider |
| Shopping research | Product, brand, location and budget query, source links and private wishlist | Verified saved URL with controlled search results. No live price or inventory guarantees |
| Agent mode | Existing specialist workflows | Page opened |
| Files | Existing document manager and links to file creation and Space folders | Page opened, mobile file upload and Spaces UI tests passed |
| DOT | Direct temporary text chat, call and return to text in one conversation, private memory controls | Local simulated call checks passed. Physical mic and ElevenLabs unverified |
| Personalization | Account profile, language, personality, style and instructions applied to regular model conversations, memory link | Save and reload, isolation, context injection and temporary request exclusion |
| Settings | Routed settings page with desktop vertical navigation, mobile tabs, profile, privacy, security, memory and subscription links | Page and history tested. Removed blocked inline stylesheet |

## Verification boundary

67 Python unit tests passed. Local Playwright checks used disposable SQLite databases. Run tests/sidebar.py and tests/more_ui.py with CHROMIUM_PATH set. Regression scripts covered conversation_ui, chat_table, chat_replies, dot_call, mobile and spaces_ui. Model, search and voice test doubles verify UI and data flow. They do not establish production provider readiness.

## Requires setup or live checks

- Configure an AI provider, web search and a supported image provider on the server. Check live output, quotas and timeouts.
- Verify signed-in Google Drive import, microphone permissions, interrupt and playback on a physical device, ElevenLabs audio and native share. Verify hosted database migration and owner isolation before promotion.

## Remaining development

- Advanced image editing, reference images, ratio controls, variations, enhancement and background removal.
- Unified multi-file storage, batch project moves, storage accounting and sharing across file types.
- Additional OAuth integrations, private GitHub write access, repository synchronization, full IDE and sandbox execution.
- Background research jobs, document-grounded research workflows, persistent agent control, verified merchant feeds and product comparisons.
- Public assistant discovery and publishing, assistant knowledge uploads, cross-device assistant bindings, multi-draft Canvas version history, richer study progress and quiz grading.
- Extended project permissions, automation history, shared screen and camera coverage, full modal settings and notification controls.
