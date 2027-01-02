# AIRA Brain verified reasoning upgrade

This local candidate extends the existing provider-neutral Brain, rather than
claiming a new foundation model or increasing provider cost.

- Exact bounded rational arithmetic using an AST allowlist; decimals are not
  converted through binary floats. Results-only requests with a finite exact
  answer (or explicitly requested fraction) bypass generation. An explanation
  remains with the configured model and receives exact arithmetic evidence.
  Ambiguous dates, unsafe expressions, unsupported types, division by zero,
  excessive bounds and nonterminating number-only formats are not guessed.
- The offline evaluator gives explicit results-only math a decisive objective
  check instead of allowing a high lexical score for an incorrect number.
  It does not establish general factual accuracy or live-model intelligence.
- Opt-in saved chat excerpts search the entire already bounded, owner/project
  scoped transcript, not only the latest 12 turns. Unicode tokenization and
  explicit Hindi/Gujarati/Hinglish topic aliases improve matching; no implicit
  writes, embeddings, new database tables, or cross-account retrieval.
- Explicit whole-message Hindi/Hinglish port corrections are recognized in the
  active branch. The rule does not infer general preferences or actions.
- Explicitly attributed quotations must appear in an individual cited excerpt;
  existing citation ID, URL, and figure validation remains. This verifies quote
  fidelity, not truth or general semantic entailment.

Run `python -m unittest test_brain_verified_v3`, full Python discovery at root
and in tests/, and the Chat/context browser regressions. Real model quality
still requires a separately authorized provider benchmark with known answers.
No external model or production data was used for the local tests.
