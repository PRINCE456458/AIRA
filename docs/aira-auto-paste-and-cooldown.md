# AIRA: automatic pasted TXT and provider cooldown

Scope: existing Original AIRA chat, no production changes, no new storage service or paid provider.

## Input reader, document context, routing, model, verification
- 20,000+ UTF-16 units pasted into the main composer become a pending `pasted-text.txt` File; normal typed draft remains. The clipboard is not destroyed. Pending attachments can be downloaded/removed. There is no auto-upload on paste.
- Signed-in regular chat with text at most 120,000 UTF-16 units and at most 3 MiB follows the existing owner-scoped document upload only on Send; selected-document retrieval routes the evidence to the existing chat, rather than automatically running multiple specialist/reviewer provider requests. The document is treated as data; selected context may not cover every character.
- Larger or privacy-sensitive drafts are browser-only until the user reviews and sends an excerpt. Local files are held in the tab, not saved across reload; download the original to preserve it. A new chat/account removes pending attachments.
- Up to 10 MB uses the existing indexed reader. Large files use a bounded-memory streaming UTF-8 reader, checks 900 million Unicode code points maximum, up to 3.6 GB bytes, with a rolling boundary overlap and at most 50 matching-chunk excerpts. The main composer checks 900 million UTF-16 units (browser clipboard/string/memory limits may be substantially lower). No claim of 900 MB physical clipboard paste, model context, server upload, unlimited memory, or 900 million characters in a single inference. A local stream scans the full file and only the reviewed excerpt enters a model request.
- Modules are input reader, owner-scoped context/evidence, task router, selected model, and objective response checks. None of these requires a separate model request just to read the input.

## API cooldown
Existing provider rate limits (HTTP 429 with Retry-After) remain enforced. The server emits typed cooldown seconds in the terminal SSE event and sanitized logs. Chat respects the cooldown per selected provider/model route in the tab, preserving the unfinished draft rather than submitting repeated requests; the retry control shows remaining seconds. A confirmed rate limit before output on a simple text-only, no-tool, no-search prompt may schedule exactly one cancellable foreground retry for waits up to 120s. Changes to the chat, input, account/model/mode or visibility cancel the implicit retry; no auto-retry for documents, actions, partial answers, daily quota or other errors. No quota bypass, paid fallback or background retry.

## Verification
Local browser → Flask → isolated SQLite/SSE fixture; actual provider not called. Unit streaming test covers 900,000,000 generated ASCII characters and Unicode boundary; browser test includes a real synthetic 100,000,000-character Blob plus 11,000,000-character clipboard event. These tests are not actual provider capacity tests.
