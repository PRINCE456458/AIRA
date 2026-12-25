"""Contract tests for AIRA's public, Jarvis-inspired landing page."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
APP = (ROOT / "app.py").read_text(encoding="utf-8")
HTML = (ROOT / "public" / "static" / "landing3d.html").read_text(encoding="utf-8")
CSS = (ROOT / "public" / "static" / "landing3d.css").read_text(encoding="utf-8")
THREE_JS = (ROOT / "public" / "static" / "landing3d.js").read_text(encoding="utf-8")
PAGE_JS = (ROOT / "public" / "static" / "landing-page.js").read_text(encoding="utf-8")


class PublicLandingTests(unittest.TestCase):
    def test_public_root_still_serves_the_existing_landing_page(self):
        self.assertIn('@app.get("/")', APP)
        self.assertIn('return send_from_directory(STATIC_DIR, "landing3d.html")', APP)

    def test_all_primary_landing_navigation_targets_exist(self):
        targets = ("features", "how", "mobile", "pricing", "reviews", "faq", "download")
        for target in targets:
            self.assertIn(f'href="#{target}"', HTML)
            self.assertRegex(HTML, rf'<section\b[^>]*id="{target}"')
        self.assertIn('href="/login"', HTML)
        self.assertIn('href="/chat"', HTML)

    def test_existing_workspace_tools_remain_discoverable(self):
        for route in (
            "/chat", "/writing", "/image", "/builder", "/repair", "/voice", "/files",
            "/agents", "/research", "/pdf", "/study-planner", "/vision", "/toolbox",
            "/life", "/projects", "/tasks", "/reminders", "/expenses", "/library",
            "/memory", "/settings", "/guardian", "/hologram", "/pro", "/help",
        ):
            self.assertIn(f'href="{route}"', HTML)
        self.assertIn('id="toolSearch"', HTML)
        self.assertIn('data-filter="create"', HTML)
        self.assertIn('data-filter="learn"', HTML)
        self.assertIn('data-filter="organise"', HTML)

    def test_tool_search_cards_match_the_existing_landing_filter_selector(self):
        self.assertEqual(HTML.count('class="tool-card card"'), 25)
        self.assertIn('querySelectorAll("#tools .tool-group .card")', THREE_JS)
        self.assertIn('querySelector(".card:not([hidden])")', THREE_JS)

    def test_three_d_landing_and_new_interactions_are_loaded(self):
        self.assertIn('id="gl"', HTML)
        self.assertIn('aira-character.glb', THREE_JS)
        self.assertIn('landing3d.js?v=aira-jarvis-public-site-20261220', HTML)
        self.assertIn('landing-page.js?v=aira-cream-pwa-refresh-20261224-1', HTML)
        self.assertIn('landing3d-antigravity.css?v=aira-antigravity-20261224-1', HTML)
        self.assertIn('aira-antigravity-motion.js?v=aira-antigravity-motion-20261224-1', HTML)
        self.assertIn('serviceWorker.register("/service-worker.js"', PAGE_JS)
        self.assertIn('beforeinstallprompt', PAGE_JS)

    def test_layout_is_responsive_accessible_and_respects_reduced_motion(self):
        self.assertIn('@media (max-width: 640px)', CSS)
        self.assertIn('@media (prefers-reduced-motion: reduce)', CSS)
        self.assertIn('class="skip-link"', HTML)
        self.assertIn('aria-label="Primary navigation"', HTML)
        self.assertIn('aria-live="polite"', HTML)
        self.assertIn('<details', HTML)
        self.assertIn('<summary>', HTML)

    def test_mobile_install_claims_remain_browser_based_and_truthful(self):
        self.assertIn("modern browser", HTML)
        self.assertIn("supported browsers", HTML)
        self.assertIn("not as a native app download", HTML)
        self.assertNotIn("always listening", HTML.lower())
        self.assertNotIn("native android app", HTML.lower())

    def test_no_fake_ratings_or_customer_testimonials(self):
        self.assertIn("Your ideas help", HTML)
        self.assertIn("Share feedback with AIRA", HTML)
        self.assertNotRegex(HTML, r"\b\d(?:\.\d)?\s*/\s*5\b")
        self.assertNotIn("real reviews from real users", HTML.lower())


if __name__ == "__main__":
    unittest.main()
