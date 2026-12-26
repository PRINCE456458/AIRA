# AIRA conversations · preview

Based on the deployed Spaces revision ecf9dd3. This feature branch uses the existing Flask, SQLite/Turso, and browser application. Keep the Spaces changes when merging. A complete production rollout requires the release checks below.

## Local setup

1. In a Python 3.11+ virtual environment run `pip install -r requirements.txt`. Copy .env.chat.example to .env only if you do not already have one. Never commit credentials.
2. Configure AI_BASE_URL (OpenAI-compatible base including the provider's version path), AI_MODEL and its server key or one of the optional provider pairs. Run `python app.py` and open /chat on the printed address. Use local password login only on your development instance. Keep production authentication configured separately.
3. Existing schema initialization adds chat_shelves and chat_links. Conversation versions, timestamps and document references live in chats.messages. Back up the database before rollout. Use a separate Turso database for previews. Local Vercel filesystem storage is temporary. Keep preview access restricted.
4. Google sign-in and Drive need an authorized redirect, client credentials, session secret and consent. Vision, image generation, search, and ElevenLabs depend on provider availability. See SPACES.md. No integration should be assumed to work based only on configured variables.
5. Run `python -m unittest discover`. Install Playwright and Chromium for the browser suites using `pip install playwright` and `python -m playwright install chromium`. Run each of tests/conversation_ui.py, tests/chat_table.py, tests/chat_replies.py, tests/sidebar.py, tests/dot_call.py and tests/spaces_ui.py with Python. These use isolated data and test doubles. Optionally set CHROMIUM_PATH.
6. To run a billable synthetic provider test explicitly, use `python tests/chat_live.py --live` in a clean process with test credentials. It forces a temporary SQLite database and makes two chat requests including one additional planning call. Do not run this on every deployment.
7. Math and syntax highlighting load from a local licensed bundle. To rebuild in an isolated npm prefix, install katex@0.19.2 highlight.js@11.13.0 esbuild@0.28.2 there. Run `sh tests/bundle-rich.sh /absolute/prefix/node_modules`.

## Using this preview

- Top menu ••• opens reading size, fullscreen where available, conversation search and export, memory, numeric tools and the library. Use / as the first character for prompts, @ for a saved document, or Up on a blank input for the last prompt. Press Enter during generation to queue one text follow-up. Cancel returns it to the input. A chat switch discards the queue.
- Auto uses existing provider routing. A named provider pins regular text chat. Specialized tools such as vision and research require Auto. The model selector reports configuration, not provider health.
- Upload up to five files of up to 3 MB each. Uploads are saved to the private library immediately, even if detached. The most recent attached set is referenced on subsequent regular text requests until detached or replaced. Sources are excerpts and may be truncated. Removing a reference does not delete a file or previous answers.
- Past-chat context is off by default and resets when switching conversations. It retrieves up to three matching excerpts from the last 12 turns in at most 30 active conversations in the same project and account. This uses word overlap. Saved memory and past chat settings apply to regular chat only. Relevant excerpts are sent to the configured provider.
- Regeneration retains up to five alternatives. Shares are read-only snapshots of the saved title and visible message text, including file names, code and any personal information in those messages. Review the text before sharing. Anyone holding the link can read it for seven days. New links replace the previous link. Revoke in the library. Trash revokes the link. Expired snapshots are denied but retained until replaced, revoked or deleted. Exclude /shared paths from analytics and access log capture.
- Numeric tools are opt-in per conversation. They allow an extra planning call per regular text turn, then at most three validated read-only calculations. No shell, filesystem, network or arbitrary evaluation is exposed to the planner. The planner sees the current question. Execution logs contain tool name, success flag and elapsed time. Other integrations still use their existing permission and routing systems.

## Coverage and release checklist

Checked means the stated subset has an automated test. Unchecked items include existing features with partial coverage. The entire brief is not certified.

- [x] 01–02 Responsive chat shell, starter prompts, model selector and navigation. Check additional physical devices before release.
- [x] 03–05 File selection, follow-up context, response rendering and layouts with a streamed provider double. Manual long-stream stop, queue and reconnection checks remain.
- [x] 06–07 MathML, code highlighting, tables, answer version switching and saved versions. Mermaid is pending.
- [x] 08–10 Account isolation, project-filtered retrieval, temporary exclusion, favorites, archive, trash, restore, model validation. Semantic search across chats and cloud preference sync remain.
- [ ] 11–12 Existing search and research need live source-quality and background-resume tests.
- [x] 13 Two-document comparison context and PowerPoint slide text extraction. OCR, video and archive indexing remain.
- [ ] 14–16 Existing JavaScript, site preview, canvas and charts need further isolation and data analysis testing. No general remote Python, C++ or SQL execution service.
- [ ] 17–19 Existing image, voice and multilingual paths need real generation, physical microphone, playback and language checks.
- [x] 20 Calculator and statistics selection, output validation, limits and unsafe input rejection. Other tools have not been migrated to the registry.
- [ ] 21 Durable agents with pause, resume and approval queues remain.
- [ ] 22–24 Existing custom instructions, temporary chat, projects and Spaces require cross-device checks and a real private Drive import.
- [ ] 25 Existing office exports require round-trip checks for large outputs.
- [x] 26 Snapshot sharing, expiration, account isolation and revocation. Check links against hosted routing before release.
- [ ] 27–29 Provider failover, durable jobs, database retention and production-scale testing remain. Retained the current stack.
- [ ] 30 Confirm live provider results, credentials, access control, regression suite, preview review and rollback before production. Roll back to the prior app revision if needed. Revoke active snapshots first and retain database backups.
