# AIRA Spaces

Open **Space** from AIRA Chat or visit `/spaces` after signing in. A first visit creates My Workspace when the user has no spaces. **Team tasks** still opens the previous board. Use the panel buttons on narrow screens. Drag the separators on desktop. Ctrl/Cmd+K searches inside the active space.

## Setup

- Use the existing Flask entry point, dependencies, authentication, account policies and SQLite schema upgrade. For persistent hosting use the existing TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Use separate preview storage for testing. Back up the database before upgrading. No new login or browser API keys.
- Configure the existing server AI providers (AI_API_KEY, AI_MODEL and AI_BASE_URL for the primary provider). Tools lets users choose a configured provider, request high effort, enable web search and choose a file type. Search uses the existing ddgs configuration. Illustration uses the existing AIRA image endpoint and its provider settings. Dictation requires HTTPS or localhost and a browser with speech recognition. Browser speech services may receive audio.
- Optional semantic search uses SPACE_EMBEDDINGS_KEY on the server. On confirmation it sends the query and missing excerpts to OpenAI text-embedding-3-small. It indexes up to 80 files, with 3,000 characters each. Edits invalidate the affected vector. Reindexing happens on the next semantic search. Normal search runs locally. Public Google Drive import accepts direct responses from supported Google file links. For one-time private imports, enable the Drive API, register https://YOUR-HOST/auth/google/callback in the Google web client, set GOOGLE_REDIRECT_URI to that exact URL, and set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and SESSION_SECRET (at least 16 characters). Use the canonical host. Drive recognizes only its own signed, short-lived state on the shared callback. To use a dedicated redirect instead, register https://YOUR-HOST/auth/spaces/drive/callback and set SPACE_DRIVE_REDIRECT_URI to that URL. Google may require verification of the restricted drive.readonly scope. The separate consent screen requests read access across Drive. The server reads only the linked file, requests online access and discards the access token. Google Docs exports plain text, Sheets exports first-tab CSV and Slides exports PPTX. If the space changes during authorization, restart the import. Redirect downloads and continuous Drive sync are unavailable.
- ELEVENLABS_API_KEY with speech-to-text permission enables optional Scribe v2 dictation. The mic asks for confirmation, records at most 30 seconds, then inserts text for review. Audio is sent for transcription and is not saved by AIRA. The endpoint caps recordings at 2 MB and 15 attempts per hour per account. Select browser dictation from Tools for the browser alternative.
- Configure CRON_SECRET on the server. The Vercel daily cron calls GET /api/cron/spaces with a bearer secret at 09:00 UTC. A pass claims up to eight due jobs, subject to runtime limits. Dates use local input and UTC timestamps. Reports, research, change monitoring and reminders run on a pass after their due time. Choose a new page or replace a selected document with version history. Check Schedules and Activity for results. Jobs interrupted by timeouts may remain Started and require manual rescheduling. Notifications are in-app.

## Device verification before promotion

Use a separate test account with a non-sensitive document. Keep preview credentials restricted to the test branch. Ensure the preview uses isolated storage. Sign in, then open /spaces?check=connections or choose Check connections. Record a short phrase, stop and listen. Only the explicit transcription button sends that clip to ElevenLabs. Compare the text to your spoken words. Close the dialog to discard local audio. Import a private test document through Google, confirm the account and destination, and verify the imported text. Do not promote until these live checks pass. The browser automation uses synthetic recording and simulated provider replies.

## Sharing and data

- Owner controls privacy, schedules, settings, archive and trash. Admin manages non-admin members. Editor can create, edit, move and trash content. Commenter can comment and resolve their own comments. Viewer can read and ask temporary questions. All roles are scoped to this space. Membership exposes the entire space, including previous versions, saved chats and trash. Keep restricted content in a separate private space.
- Grant access by entering an existing account email. This adds membership directly without sending an email. Verify the account first. Invite only and Workspace members both require explicit membership. Authorized links let signed-in users join as viewers for one or seven days until link expiry or revocation. Remove joined members separately to end access. Private removes other members.
- Server checks access on every space request. The spaces table stores revisioned JSON including members, items, comments, versions, chat threads, vectors, schedules and activity. space_blobs stores attachments. space_prefs stores per-user favorites, search history, preferences and presence. Trash is reversible and still consumes storage. Text state must stay below 2.7 MB. Files are limited to 2.5 MB each and 25 MB total per space. Space export includes attachment data. Treat exported files as private.
- Visible tabs poll every five seconds or about every 1.6 seconds while editing shared files. Saved edits sync automatically when idle. Pages and documents merge independent character ranges and simultaneous plain text insertions against saved versions. Overlapping changes, unsupported markup and simultaneous edits in other editors offer a conflict copy. There are no remote cursors. The last ten versions per item are subject to a combined size limit. On Turso, separate SQL operations such as attachment insert and revision update are independent. A failed update may leave an unreferenced blob.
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

The tests use disposable SQLite databases. Spaces browser tests exercise desktop and phone layouts, page autosave, versions, comments, formulas, slides, canvas, mock generation, refresh, sharing, another browser session editing a file and access removal. API tests cover roles, expiry, revision conflicts, trash, exports, isolation, reviewed organization and a reminder. The browser mic test uses Chromium test audio with a stub transcription service. OAuth and file download tests use simulated Google responses. Verify remote Turso, search, illustration, physical microphone, Google consent and cron execution separately before production.

To run the optional billable language model test with synthetic data and temporary SQLite, use python tests/spaces_live.py --live in a preview environment with the primary AI provider configured. It performs six requests and prints only status checks. It is never part of the default build. When the model omits inline citations the answer labels supplied file context separately. This is not a fact-check of each claim.

Local assets bundle Lucide, Papa Parse, DOMPurify and Inter. See public/static/spaces/LICENSES.txt.
