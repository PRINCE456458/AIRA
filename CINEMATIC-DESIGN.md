# AIRA cinematic design
The original Flask app remains the application owner. The new landing route serves the compiled React/Vite/TypeScript/Tailwind hero. Run `sh scripts/build_cinematic_home.sh` before serving the site to build it. The previous public GPU experience remains at `/experience/motion-lab`; `/classic` and `/experience/bowl` are retained.

The valley artwork is an original generated image inspired by the supplied visual reference. The local silent 10-second loop combines camera movement, water and vegetation motion. VP9/WebM and H.264/MP4 are provided; no external video or music is fetched at runtime. A requestAnimationFrame fade uses the actual playback clock, and automatic CSS poster movement provides an autoplay/media-error fallback. The pause control and OS reduced-motion preference are respected.

The signed-in workspace uses the same neutral editorial typography, landscape, black controls, and soft movement. Dark/cosmic remains optional; the AIRA three-dimensional knot, chat, existing app directories, authentication and routes remain intact. The existing plugin directory retains its actual availability and actions, with real brand icons and flat rows. The new plugin engine and its schema remain in a separate local candidate; no database migration is included.

## Verification
- Build: `cd cinematic && npm ci && npm run build`
- Python: `python -m unittest discover` and `python -m unittest discover -s tests`
- Browser: `python tests/workspace_server.py cinematic_home_ui`, `cinematic_workspace_ui`, `login_redesign` and `cosmic_ui` (fresh local database; no live generation).
- Browser binaries are supplied via `AIRA_CHROME`, or CI's pinned serverless Chromium.
