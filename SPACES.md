# AIRA Spaces

Open **Space** from AIRA Chat or visit `/spaces` after signing in. A first visit creates My Workspace when the user has no spaces. **Team tasks** still opens the previous board. Use the panel buttons on narrow screens. Drag the separators on desktop. Ctrl/Cmd+K searches inside the active space.

## Setup

- Use the existing Flask entry point, dependencies, authentication, account policies and SQLite schema upgrade. For persistent hosting use the existing TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Use separate preview storage for testing. Back up the database before upgrading. No new login or browser API keys.
- Configure the existing server AI providers (AI_API_KEY, AI_MODEL and AI_BASE_URL for the primary provider). Tools lets users choose a configured provider, request high effort, enable web search and choose a file type. Search uses the existing ddgs configuration. Illustration uses the existing AIRA image endpoint and its provider settings. Dictation requires HTTPS or localhost and a browser with speech recognition. Browser speech services may receive audio.
- Optional semantic search uses SPACE_EMBEDDINGS_KEY on the server. On confirmation it sends the query and missing excerpts to OpenAI text-embedding-3-small. It indexes up to 80 files, with 3,000 characters each. Edits invalidate the affected vector. Reindexing happens on the next semantic search. Normal search runs locally. Public Google Drive import accepts direct responses from supported Google file links. Private OAuth, redirect downloads and continuous Drive synchronization are unavailable.
- Configure CRON_SECRET on the server. The Vercel daily cron calls GET /api/cron/spaces with a bearer secret at 09:00 UTC. A pass claims up to eight due jobs, subject to runtime limits. Dates use local input and UTC timestamps. Reports, research, change monitoring and reminders run on a pass after their due time. Choose a new page or replace a selected document with version history. Check Schedules and Activity for results. Jobs interrupted by timeouts may remain Started and require manual rescheduling. Notifications are in-app.

## Sharing and data

- Owner controls privacy, schedules, settings, archive and trash. Admin manages non-admin members. Editor can create, edit, move and trash content. Commenter can comment and resolve their own comments. Viewer can read and ask temporary questions. All roles are scoped to this space. Membership exposes the entire space, including previous versions, saved chats and trash. Keep restricted content in a separate private space.
- Grant access by entering an existing account email. This adds membership directly without sending an email. Verify the account first. Invite only and Workspace members both require explicit membership. Authorized links let signed-in users join as viewers for one or seven days until link expiry or revocation. Remove joined members separately to end access. Private removes other members.
- Server checks access on every space request. The spaces table stores revisioned JSON including members, items, comments, versions, chat threads, vectors, schedules and activity. space_blobs stores attachments. space_prefs stores per-user favorites, search history, preferences and presence. Trash is reversible and still consumes storage. Text state must stay below 2.7 MB. Files are limited to 2.5 MB each and 25 MB total per space. Space export includes attachment data. Treat exported files as private.
- Visible tabs poll every five seconds. Saved edits sync automatically when idle. Simultaneous changes to a file trigger a conflict and offer to save a separate copy. There is no character-level merge or remote cursor tracking. The last ten versions per item are subject to a combined size limit. On Turso, separate SQL operations such as attachment insert and revision update are independent. A failed update may leave an unreferenced blob.
- AI receives instructions, recent conversation and excerpts of up to eight ranked files. Mentions prioritize specific sources. Users can open source links. Disabling memory prevents new saved chats. Existing history remains until trashed. Stop aborts the browser request. An in-flight server request may finish and incur usage. Review AI replacements and folder moves before accepting them.

## Editors

Use New or drop files into the workspace. Pages and documents support rich text, slash blocks, arrange mode, links and images. Sheets handle up to 10 tabs of 1,000 rows by 26 columns with arithmetic, cell references, SUM, AVERAGE, COUNT, MIN and MAX, filters, sorting, highlights and basic column charts. Slides include layouts, themes, images, shapes, notes and presentation mode. Canvas supports zoom, pan, freehand, groups, connectors, mind maps and undo. Print to PDF uses the browser. Office and Markdown exports simplify formatting. PPTX exports text content. Canvas PNG captures the visible viewport. These formats do not preserve every visual element.

## Verification

Install requirements.txt, Playwright and Chromium. Optionally set CHROMIUM_PATH. Run these commands from the repository root.

    python -m unittest test_spaces test_workspace test_tracker test_page_access test_dot_voice test_study_time test_chat_retry test_chat_search test_aira_controls test_aira_local
    python tests/spaces_ui.py
    python tests/sidebar.py
    python tests/chat_replies.py
    python tests/chat_table.py
    python tests/dot_call.py

The tests use disposable SQLite databases. Spaces browser tests exercise desktop and phone layouts, page autosave, versions, comments, formulas, slides, canvas, mock generation, refresh, sharing, another browser session editing a file and access removal. API tests cover roles, expiry, revision conflicts, trash, exports, isolation, reviewed organization and a reminder. Verify remote Turso, provider credentials, search, illustration, microphone, Drive and cron execution separately before production.

Local assets bundle Lucide, Papa Parse, DOMPurify and Inter. See public/static/spaces/LICENSES.txt.
