# AIRA Brain high-mode reliability (local-only candidate)

This candidate is layered on the verified-math and multilingual-context upgrade.
It does not publish, promote, edit environment settings, change database schemas,
or access user/provider credentials.

- Long high-effort requests above 6,000 characters get a bounded 2x output
  allowance (ordinary high effort stays at 1.5x; quick mode is unchanged).
  Original current prompts/required continuation messages are never shortened;
  context capacity overflow is explicit. Estimates are conservative UTF-8
  ceilings, not exact model tokenization. Both server and selected-model
  history omissions are counted in the terminal status.
- When an explicitly selected model cannot fit context, suggest up to three
  verified-free models from its existing catalog snapshot, sorted by estimated
  retained history and output capacity. No automatic switching, paid fallback,
  unknown-context recommendations, or new inference request.
- Reuse a bounded per-worker transport for each selected free model so cooldown
  cannot be discarded by creating a new request. Catalog verification still
  gates access. This is not a distributed rate limiter.
- High mode answers unambiguous standalone exact arithmetic directly where
  format permits. Study/detail/learn mode still receives verified evidence for
  explanations. The offline grader objectively rejects wrong results-only
  arithmetic; open-ended factual/semantic quality remains unverified.
- The correction scan examines the already selected current-path conversation
  rather than just the last 24 messages. Existing privacy and scope checks apply.
- Empty or whitespace-only responses terminate as failed; visible output retains
  leading whitespace and existing partial/cancel/refusal/length statuses.

Verification: isolated Flask/SQLite SSE and real Chromium high-mode interface
on 1360, 820, 390 and 360px with an explicit synthetic provider. The suite tests
exact math without model invocation, long multi-turn Unicode streaming, and
a no-visible-answer failure. The existing Chat, Model Hub, and branch-context
suites are retained. No real provider benchmark was performed.
