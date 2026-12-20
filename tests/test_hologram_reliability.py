"""Regression contracts for AIRA's WebGL hologram lifecycle and accessibility."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
HOLOGRAM = (ROOT / "public" / "static" / "hologram.js").read_text(encoding="utf-8")


class HologramReliabilityTests(unittest.TestCase):
    def test_hologram_respects_reduced_motion_preference(self):
        self.assertIn('"(prefers-reduced-motion: reduce)"', HOLOGRAM)
        self.assertIn("if (!reducedMotion) raf = requestAnimationFrame(frame);", HOLOGRAM)
        self.assertIn("STATIC MODE", HOLOGRAM)

    def test_hologram_uses_mobile_safe_render_budget(self):
        self.assertIn("1000 / 30", HOLOGRAM)
        self.assertIn("isMobile ? 1.1 : 1.4", HOLOGRAM)
        self.assertIn('powerPreference: "low-power"', HOLOGRAM)

    def test_webgl_context_loss_exposes_fallback(self):
        self.assertIn('addEventListener("webglcontextlost", onContextLost)', HOLOGRAM)
        self.assertIn('connection.textContent = "2D FALLBACK MODE"', HOLOGRAM)
        self.assertIn("fallback.hidden = false", HOLOGRAM)
        self.assertIn('removeEventListener("webglcontextlost", onContextLost)', HOLOGRAM)

    def test_renderer_releases_gpu_resources_on_cleanup(self):
        self.assertIn("gl.deleteBuffer(buffer)", HOLOGRAM)
        self.assertIn("gl.deleteProgram(program)", HOLOGRAM)
        self.assertIn("gl.deleteShader(vs)", HOLOGRAM)
        self.assertIn("gl.deleteShader(fs)", HOLOGRAM)

    def test_hologram_still_has_no_external_runtime_dependency(self):
        self.assertNotIn('from "three"', HOLOGRAM)
        self.assertIn('getContext("webgl"', HOLOGRAM)


if __name__ == "__main__":
    unittest.main()
