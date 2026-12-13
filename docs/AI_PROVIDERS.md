# AIRA hybrid AI providers

AIRA keeps the existing `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` configuration as the primary provider. Optional providers are tried in order only when the primary provider fails before it has streamed any answer text.

## Optional providers

Add these as **server-side environment variables** in Vercel. Never commit API keys to GitHub or expose them in frontend JavaScript.

| Provider | Required environment variables | Default API base URL |
|---|---|---|
| Google Gemini | `AI_GEMINI_API_KEY`, `AI_GEMINI_MODEL` | `https://generativelanguage.googleapis.com/v1beta/openai` |
| OpenRouter | `AI_OPENROUTER_API_KEY`, `AI_OPENROUTER_MODEL` | `https://openrouter.ai/api/v1` |
| Cerebras | `AI_CEREBRAS_API_KEY`, `AI_CEREBRAS_MODEL` | `https://api.cerebras.ai/v1` |

Optional base URL overrides:

- `AI_GEMINI_BASE_URL`
- `AI_OPENROUTER_BASE_URL`
- `AI_CEREBRAS_BASE_URL`

A provider is skipped unless both its API key and model name are configured. Choose a model ID currently available to your account from that provider's official model list.

## Failover behavior

- Existing primary provider settings remain supported without changes.
- Optional providers are attempted in the order listed above.
- Failover happens only before any answer text has been sent to the browser. AIRA never restarts on another provider after partial output, which avoids duplicate or contradictory streamed answers.
- Image requests continue using the configured vision model on the primary provider; optional text providers are not assumed to support image input.
- Provider credentials remain server-side. Do not add them to `public/`, browser code, or committed `.env` files.

After adding or changing Vercel environment variables, create a new deployment for the affected environment so the server process receives them.
