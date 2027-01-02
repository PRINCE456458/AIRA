# Cookbook-inspired coding harness (local)

Pinned upstream: [OpenAI Cookbook](https://github.com/openai/openai-cookbook/tree/8ec11bf2d4377382ce3b6e9ccb51209c19a794cb), MIT. Reviewed the `examples/codex/prompting`, `examples/codex/workflow_review`, and `examples/agents_sdk/agent_improvement/guides/agent_improvement_loop` READMEs, including the instructions/tool boundary, staged verification, and traces-to-regressions guidance. The repository is examples, not the model weights, source for Claude, or a drop-in proprietary Codex implementation. Local implementation is original and does not execute upstream scripts or call paid APIs.

## What works
- Coder/builder/repair modes request explicit acceptance criteria, bounded edits, exact named files, and honest test evidence.
- Account-authenticated `/api/coding/review` reviews only explicitly submitted source text, with a rate limit and path/count/size checks. Python compile (no execution), JSON parse, TOML parse, and a limited SQL statement-boundary check run locally. SQL schemas/runtime, C/C++/Java/other runtime behavior are explicitly not-run. No database connection or application code execution is performed. Source and filenames are not logged.
- Code Workspace shows checked/failed/not-run counts and exact source file names. It tracks changed files against the initial generated version. If code changes during review, the evidence is discarded. AI repair is a draft, never automatically sent. A second review is required after edits. Full source is retained or the over-limit request is explicitly refused.
- Real browser → Flask → static review and editable source flow verified at 1360, 820, 390, 360 pixels. Model response is a fixture, not a real model benchmark. External compiler not contacted. No public deployment or keys.

- SQL scratch executes explicit, bounded statements in a new SQLite `:memory:` database per run; authorizer denies external databases, PRAGMA, extension loading, triggers, recursive CTEs and unsafe functions. No live database connection or persistent writes. Code Lab language-picker reversed parameters were corrected so Python/C++/SQL selections no longer return to Web.
