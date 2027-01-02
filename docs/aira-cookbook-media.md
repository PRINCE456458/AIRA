# Cookbook-inspired Image Studio and Voice (local candidate)

## References reviewed

- MIT-licensed OpenAI Cookbook, pinned `8ec11bf2d4377382ce3b6e9ccb51209c19a794cb`: [Image Evals](https://github.com/openai/openai-cookbook/blob/8ec11bf2d4377382ce3b6e9ccb51209c19a794cb/examples/evals/imagegen_evals/README.md), [Realtime Eval Guide](https://github.com/openai/openai-cookbook/blob/8ec11bf2d4377382ce3b6e9ccb51209c19a794cb/examples/evals/realtime_evals/README.md). Their full Markdown was inspected; no notebook/example code was executed or copied.
- Official [Image prompting](https://developers.openai.com/api/docs/guides/image-prompting), [Images Generate API](https://developers.openai.com/api/reference/resources/images/methods/generate), and [Realtime prompting](https://developers.openai.com/api/docs/guides/voice-prompting) guide the provider-neutral adaptation. OpenAI Realtime transport is not substituted for existing Gemini Live; no new model or service is enabled automatically.

## Implemented

- Image Studio has optional composition, exact visible lettering and constraints fields, plus the actual assembled request preview. The combined existing 500-character quota applies before generation, including when switching modes. Backend rejects an oversized prompt rather than truncating it and preserves the submitted internal whitespace. Style/brand, existing saved image history, reuse, download and disconnected modes remain intact. Reuse does not add duplicated fields.
- Each decoded image shows its actual browser-reported dimensions. Three independent manual candidate checks cover scene/composition, lettering, and style/constraints. Acceptance requires all three and a decoded image. This is a local unsaved human checklist, not automated vision grading; it sends no extra provider requests. Each separately displayed image starts unreviewed.
- The already configured official `https://api.openai.com/v1` `gpt-image-*` route now uses the supported base64-only image generation contract and no legacy `response_format` parameter or redirects. A returned URL is not fetched for that contract; image payload length and base64 encoding are bounded/validated. The legacy custom-provider contract and Cloudflare precedence remain unchanged; there is no automatic provider configuration, paid fallback, retry, or model switch. A real provider still needs the owner's approved key and model access.
- Voice instructions encourage natural speech, precise confirmation, recovery from unclear audio, and refusing to infer actions from background noise. On an interruption, queued PCM is discarded; stale audio/captions remain suppressed through a subsequent waiting-for-input/activity event until the terminal turn-complete event, then a fresh response resumes. The existing consent, signed-in scope, draft-only workflow tool and time limit remain in place.

## Tests and limits

- 12 isolated Python token/image adapter integration tests; all outbound provider requests are fixture-mocked.
- Image Studio browser fixture at 1360/390/360: exact preview-to-request, combined limit and mode-toggle guard, three manual checks and reset, actual 1×1 fixture image decode/PNG+JPG export, history/disconnected mode regression. No real image generation.
- Native Voice Chromium fixture at 1360/390/360: fake capture device and provider WebSocket, actual browser AudioWorklet frames and playback buffer; interrupted audio suppression before turn-complete and a fresh reply after it; mute, workflow approval and cleanup regressions. The fixtures verify browser/runtime protocol behavior, not voice naturalness, acoustic intelligibility, model quality, or live provider correctness.
- Real OpenAI image-model replies, real Gemini responses/audio, photo editing/reference/upscaling/video, and model-based grading remain unverified or disconnected. Do not enable provider calls or deployment without explicit owner approval.
