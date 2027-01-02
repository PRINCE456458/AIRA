# AIRA Cookbook integration inventory (local candidate)

Source: [OpenAI Cookbook](https://github.com/openai/openai-cookbook/tree/8ec11bf2d4377382ce3b6e9ccb51209c19a794cb); pinned 8ec11bf2d4377382ce3b6e9ccb51209c19a794cb. The recursive tree was enumerated: 1,805 files, 1,592 under `examples`, not truncated. The relevant example families were reviewed by functionality; this is not a claim that every example was executed or integrated. The MIT-licensed repository contains examples and guidance rather than proprietary Codex, Claude, or model weights.

| Feature | Local implemented adaptation | Not established |
|---|---|---|
| Coding | Multi-language source editing/export, explicit source verification, changed-file evidence, repair draft, corrected language selection; real bounded isolated SQLite scratch | Native multi-language server execution; external compiler actual output; real Codex agent or Claude model |
| Images | Structured optional composition/text/constraints, exact bounded submitted prompt, manual output acceptance, decoded dimensions; official GPT Image wire shape corrected when configured | Real model generation, editing/video provider connection |
| Voice | Clearer uncertainty handling, interrupted-turn audio/caption gating | Real-time native provider quality or audible user hardware test |
| Retrieval | Owner-scoped request-local sparse term vector/cosine plus lexical ranking, exact citations | External persistent vector DB or neural embeddings |
| Response formatting | Final-only channel handling, reject raw Harmony delimiters, strict JSON shapes/keys | Native Harmony model/runtime |
| Evaluation | Objective format/evidence gates and deterministic benchmark fixtures | Live multi-model quality benchmark or parity |

The individual source notes live in `docs/cookbook-coding-integration.md`, `docs/aira-cookbook-media.md`, `docs/aira-cookbook-retrieval.md`, `docs/aira-cookbook-response-contracts.md`. Original AIRA production, Preview and databases are untouched; no external model calls, key reads, paid fallback, or release action.

All 68 current registered recipe entries are also indexed from the pinned `registry.yaml`; every recipe path was matched to the pinned Git tree. Search them privately using `/skill cookbook <keywords>`; the catalog fetches only the bundled same-origin JSON and does not execute examples. MIT notice is preserved in `docs/upstream-licenses/openai-cookbook-MIT.txt`.
