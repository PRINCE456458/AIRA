# AIRA Model Hub (Preview, text only)

AIRA remains one chat. Selecting an explicit model sends this text turn through
OpenRouter using a server-held key and its exact model ID. AIRA default retains
the existing provider and tools. Image generation, voice and video need separate
adapters; they are not part of this text pilot.

## Setup (no billing or production changes)

1. Open https://openrouter.ai/settings/keys and create a key. Keep it private.
2. In the existing AIRA Vercel project, set these server-only variables for the
   protected Preview branch `dev/aira-workspace-20261229`:
   - `AIRA_MODEL_HUB_ENABLED=1`
   - `AIRA_OPENROUTER_API_KEY`: sensitive, value entered directly in Vercel. The existing `AIRA_API_OPENROUTER` alias works in Preview. Production alias support additionally requires a deliberate, separately approved `AIRA_MODEL_HUB_PRODUCTION_ALIAS_ENABLED=1` in Production; never enable it before release approval.
3. Do not enable paid provider fallbacks or add credits just for this pilot.
   Redeploy Preview and sign in to AIRA. Existing Preview DB isolation remains
   mandatory when persistent preview storage is enabled.
4. Open chat, select one of the verified free models, and send a non-private
   test prompt. A catalog entry confirms advertised access and price, not a
   successful inference. A quota, provider privacy policy or unavailable model
   can still block a request.
5. Production requires a verified preview and separate approval. Never copy
   preview database credentials into Production.

The requested historic model list remains visible with disabled entries if the
provider does not list an explicit zero-priced `:free` variant. Model aliases,
arbitrary endpoint URLs, client-side credentials and automatic paid fallback
are not accepted. The catalog is rechecked, and generation sends a fixed HTTPS
endpoint, zero price limits, no fallback and data-collection denial. New key
and live database validation are separate deployment blockers.
