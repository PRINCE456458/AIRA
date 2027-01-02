# AIRA Brain large context (local-only)

The application and model context limits are different.

- The signed-in text-chat configuration now defaults to a maximum 100,000
  Unicode characters per prompt, bounded by the configured per-request limit.
  The current prompt is preserved exactly; a 100,001-character prompt receives
  explicit rejection. The signed-in chat save path supports 100,000-character
  user messages, keeps existing response and entire-chat limits, and does not
  overwrite rejected saved histories. Guest trial quotas and upload/request
  body limits are unchanged. Older whole turns may be omitted for context fit
  and are reported; a selected model can still reject a prompt too large for
  its actual capacity. No model-token or output-size guarantee is implied.
- Chat tools > Large text · local reader accepts up to 10,000,000 Unicode
  characters of plain UTF-8 text (maximum 40 MB input file) or pasted text.
  The browser reads bounded chunks, tracks exact codepoint offsets, supports
  literal search across chunk boundaries, and allows browsing all chunks.
  The original file is never uploaded, persisted or executed by this reader.
  It is cleared when the view closes or the account/chat changes. Only an
  explicitly selected chunk is placed in the regular composer for review;
  sending that message is a separate user action. This is not a claim that
  a single model processes 10 million characters or that every chunk is
  automatically summarized by an AI.

Tests: exact 100,000-character Unicode prompt sent through the configured
loopback fixture adapter, rejected 100,001, signed-in SQLite save/readback;
real browser-to-Flask fixture send at 100,000 characters, 10,000,000-character
synthetic UTF-8 File processed and searchable locally, boundary match,
over-limit rejection, Unicode preservation, invalid encoding rejection,
no automatic send, and responsive 1360/820/390/360 layouts. Smaller files
are used for the tablet and mobile viewport checks. Real provider behavior,
latency on physical devices, automatic multi-chunk AI synthesis and actual
production storage remain unverified. No deployment or database changes.
