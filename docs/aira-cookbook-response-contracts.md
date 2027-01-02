# Cookbook-inspired response boundaries and deterministic evaluations

Reviewed OpenAI Cookbook at pinned commit `8ec11bf2d4377382ce3b6e9ccb51209c19a794cb` (MIT). Relevant upstream references:

- [Harmony response format](https://github.com/openai/openai-cookbook/blob/8ec11bf2d4377382ce3b6e9ccb51209c19a794cb/examples/harmony_response_format/README.md): channel and recipient define public final output versus private or tool messages; hosted inference APIs already apply their own chat template.
- [Handling raw reasoning for gpt-oss](https://github.com/openai/openai-cookbook/blob/8ec11bf2d4377382ce3b6e9ccb51209c19a794cb/articles/gpt-oss/handle-raw-cot/README.md): raw private reasoning must not be displayed. AIRA does not need or replay the raw reasoning in its plain-text contract.
- [Agent improvement with traces and evals](https://github.com/openai/openai-cookbook/blob/8ec11bf2d4377382ce3b6e9ccb51209c19a794cb/examples/agents_sdk/agent_improvement/guides/agent_improvement_loop/README.md): isolate deterministic checks from model-assisted grading; use reproducible fixtures to gate changes.
- [Structured Outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs): treat refusal, incomplete output and validation failures distinctly. The current AIRA providers do not advertise native JSON Schema constrained output as a uniform capability, so AIRA validates after generation rather than asserting that capability.

## Implemented in existing HTTP response and chat paths

- `aira_core/contracts.py`: content lists previously promoted every `text` field, including private typed blocks. Now only explicit public-compatible text blocks are decoded. Explicit non-final channels/roles/recipients remain non-public across continuation deltas. Reasoning-specific fields and typed blocks are not exposed or stored. Refusal/tool requests cannot become successful final answers. Streaming strings that contain raw Harmony delimiters or raw think/analysis tags fail closed even across chunks; valid ordinary text and Unicode remain unchanged. This is deliberately **not native Harmony tokenization**, tool execution, a local GPT-OSS installation, or a new model; inference providers must expose correctly parsed messages. It cannot infer private reasoning that an upstream incorrectly labels as ordinary public text; raw control-token examples may intentionally be rejected by this boundary.
- `aira_core/response_format.py` and `chat_v3_policy.py`: shared bounded strict JSON parser rejects duplicate keys, non-finite named constants, invalid Unicode, excessive nesting/size/node count. Explicit JSON-only requests can require an object or array and exactly named key sets (including three or more names, when the list is explicit). Fenced example code does not trigger a strict contract. The existing chat path buffers strict output and verifies it before sending visible text. Existing exact unit/arithmetic check stays in place. No provider switch, repair call, new endpoint or provider-specific structured output claim.
- `ai_quality_eval.py`: strict requests use the same validator as the live path. Explicit invalid JSON is an objective failure with zero score; missing required points fail the contract despite a high heuristic average, with phrase boundaries to avoid substring gaming. Complete fenced source blocks and structurally rectangular Markdown table starts are checked; JSON examples may still use a complete fence when not an explicit strict JSON-only request. Explicit source quote checks require the same exact string in a cited supplied excerpt, not merely an unrelated valid link. URL credentials are rejected. Ordinary citation structure and lexical similarity still do **not** establish truth, entailment or general hallucination detection.
- `scripts/run_ai_quality_benchmark.py`: expanded deterministic output and evidence fixtures, including wrong exact keys, duplicate JSON key, incomplete code and irrelevant citation for an explicit quote. Report is reproducible locally; no live provider score or model parity is claimed.

## Verification

Using synthetic upstream frames, disposable SQLite and the actual `/api/chat` Flask SSE route, tests verify private-channel fragments do not enter visible replies and wrong exact key sets produce a failed terminal event without streaming an invalid answer. Raw marker boundary tests also cover each delimiter split index. Run:

```
python -m unittest test_cookbook_response_contracts test_chat_retry test_core_api test_model_hub test_chat_v3_policy tests.test_ai_quality_eval tests.test_evidence_traceability test_brain_verified_v3
python scripts/run_ai_quality_benchmark.py
```

99 targeted tests passed; 10 answer fixtures, 4 evidence fixtures and 10 benchmark quality gates met expectations. All responses were synthetic, not an actual provider, and no network inference, model subscription, database migration or deployment was performed. No upstream source code was copied; the implementation adapts the documented ideas to AIRA's existing contracts.
