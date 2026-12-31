# AIRA Live — native two-way voice call

## Scope and reference
This local change extends the existing DOT call screen; it does not replace Chat, Workspace, Automation, authentication or stored user data. The reference video (YCkVtEoWYU8) was examined through its full transcript, including the conversational call and workflow demonstration. Audio playback in the video itself was not independently reviewed. The native call uses AIRA branding and does not adopt the reference project's branding or unrelated UI.

## Connection
AIRA uses Gemini Live (gemini-live-1) native audio, not voice dictation followed by a normal text message and synthesized reply. The signed-in server mints a short-lived, single-use credential after explicit microphone processing consent. The browser uses HTTPS, a constrained provider WebSocket, mono 16 kHz PCM input and native PCM output. The speaker and microphone can be muted; an interruption stops queued playback; the browser displays live transcript and status. Leaving the page, signing out, disconnecting or ending the call closes the microphone and socket. Calls have a five-minute app limit and token quotas of five/user/hour and thirty globally/day. No paid fallback is configured.

The only provider tool is a draft of an existing AIRA workflow. It does not execute actions. The exact step and approval button stay in the call screen. AIRA's authenticated backend validates the approval digest and performs the approved step; verified generic status returns to the spoken conversation. Detailed private action results stay in the local app. **Voice-only approval is intentionally not enabled:** sensitive actions require on-screen approval. This does not implement local PC control or new integrations.

## Owner configuration (protected Preview only)
Create a dedicated free-tier Google AI Studio project/API key: https://aistudio.google.com/api-keys. Check its billing is not enabled. Google's free tier has quotas and may use submitted call content to improve products. Do not share sensitive information. The app cannot independently determine whether billing is enabled on your Google account.

In Vercel, use the approved development branch's **Preview** environment:
- `AIRA_LIVE_GEMINI_API_KEY` — sensitive value, paste the key directly in Vercel, never in chat, source or browser.
- `AIRA_LIVE_VOICE_ENABLED=1`
- `AIRA_LIVE_VOICE_FREE_PROJECT_CONFIRMED=1` — only after confirming the project is unbilled.
- Leave `AIRA_LIVE_VOICE_PRODUCTION_ENABLED` unset. Production is explicitly blocked by default.

Use only after a separate protected Preview deployment approval, correct isolated DB configuration and any previously pending schema/backup approval. No additional schema changes are required by this native voice patch itself. In Preview, sign in, open DOT, press Call, accept the microphone/privacy prompt and speak. Verify spoken greeting, followup, interruption, mic mute and hangup. Try a benign task; review its exact fields, approve once, then check Tasks/Activity.

## Verification boundary
The local suite exercises token authorization, origin, quotas, secret isolation and production gating. Browser tests use Chromium's fake microphone device and a synthetic provider WebSocket; PCM capture, audio scheduling, captions, interruption, mute and actual approved local database task are exercised. Neither real Google inference nor physical microphone, audible speech quality, latency, provider compatibility on the target account or live deployment has been verified. The previous turn-based mode remains separate; no fallback is silently started.

## Voice Orbit visual design (user-selected reference)
The separate DOT/AIRA Live screen now uses a procedural dark cosmic constellation background, rotating two-tone diagnostic rings, a morphing luminous liquid membrane, a changing gradient heading, state indicator and per-word caption animation. All graphics are rendered by local Canvas/CSS (no remote imagery or reference branding); the user's reference remains private and is not bundled. The existing call controls, typed chat, full transcript drawer, automation review, settings and account actions remain functional. A native call's PCM magnitude drives the visual energy; the renderer does not access the microphone itself. The display has a motion toggle and defaults to reduced motion when the OS requests it. Animations stop on hidden document or destroyed view, and app state controls on-screen listening/speaking/mute labels. The initial standby screen does not imply the microphone is active.

Local visual verification includes desktop 1360px and mobile 390px/360px, animated canvas changes, motion pause, real browser fake microphone and provider fixture, caption and transcript drawer, review/approval, and call cleanup. The actual Gemini service, real laptop microphone and frame rate on that device are not verified. The silent review clip is a time-lapse of local browser frames with synthetic voice messages; it is not a live inference recording.
