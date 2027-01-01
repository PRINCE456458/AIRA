# AIRA Ocean — local design candidate

AIRA-branded real-time WebGL scene based on the owner's supplied wave reference. No video background or external runtime network requests, and no provider/database logic or migration changes. The embedded rider, craft, and headline font were extracted as assets from the owner's supplied HTML; no executable HTML or scripts from the attachment were run. The renderer, fallback, navigation, controls and integration are new. The reference's exact lighting and stunt simulation are not claimed to be reproduced pixel-for-pixel.

- `/` and `/experience/ocean`: new hero (local only)
- `/experience/cinematic`: previous cinematic hero
- `/experience/motion-lab`, `/classic`: previous experiences retained
- AIRA Chat, settings, Spaces and server logic preserved.
- Supported controls: automatic wave motion; explicit pause/resume; optional ride controls (arrow keys or drag); Escape restores AIRA navigation.
- The scene respects reduced motion. A live Canvas renderer replaces WebGL on unavailable graphics or context loss. No user click is required for ordinary animation.
- Models use bundled Three.js and Meshopt decoder, with a procedural fallback model if loading fails. No remote tracking or asset CDN is needed. The narrow ocean-page CSP permits same-origin assets and local blob textures only.

Build: `cd ocean && npm ci && npm run build`. For review, a generated bundle is included so the Flask route works without a second frontend build. Local tests: `python -m unittest test_ocean_home`, run `node ocean/test.cjs` with a Chromium path and Playwright installed. Prior cinematic browser test now covers its retained URL.
