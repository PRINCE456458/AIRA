"""Exercise the rendered public routes and their shared navigation."""

from pathlib import Path
import re
import unittest
from unittest.mock import patch
import app as aira

ROOT = Path(__file__).resolve().parents[1]

HTML = (ROOT / "public" / "static" / "landing3d.html").read_text(encoding="utf-8")
CSS = (ROOT / "public" / "static" / "atlas.css").read_text(encoding="utf-8")
THREE_JS = (ROOT / "public" / "static" / "landing3d.js").read_text(encoding="utf-8")
PAGE_JS = (ROOT / "public" / "static" / "landing-page.js").read_text(encoding="utf-8")


class PublicLandingTests(unittest.TestCase):
    def page(self, slug=""):
        with patch.object(aira, "ensure_db"):
            r = aira.app.test_client().get("/" + slug)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.mimetype, "text/html")
        html = r.get_data(as_text=True)
        self.assertEqual(html.count('<main id="main"'), 1)
        self.assertNotIn("__ORIGIN__", html)
        return html

    def test_classic_still_serves_the_existing_landing_page(self):
        home = self.page("classic")
        self.assertIn('id="hero"', home)
        self.assertIn('aria-label="Primary navigation"', home)
        self.assertIn('href="/login"', home)
        self.assertIn('href="/chat"', home)
        self.assertIn('href="/coming-soon"', home)

    def test_all_primary_landing_navigation_targets_exist(self):
        for slug, target in (
            ("features", "features"),
            ("how-it-works", "how"),
            ("mobile", "mobile"),
            ("pricing", "pricing"),
            ("feedback", "reviews"),
            ("faq", "faq"),
            ("download", "download"),
        ):
            with self.subTest(slug=slug):
                self.assertIn(f'href="/{slug}"', HTML)
                page = self.page(slug)
                self.assertRegex(page, rf'<section\b[^>]*id="{target}"')
                self.assertIn(f'aria-current="page" href="/{slug}"', page)
                self.assertNotIn('id="hero"', page)

    def test_existing_workspace_tools_remain_discoverable(self):
        features = self.page("features")
        for route in (
            "/chat",
            "/writing",
            "/image",
            "/builder",
            "/repair",
            "/voice",
            "/files",
            "/agents",
            "/research",
            "/pdf",
            "/study-planner",
            "/vision",
            "/toolbox",
            "/life",
            "/projects",
            "/tasks",
            "/reminders",
            "/expenses",
            "/library",
            "/memory",
            "/settings",
            "/guardian",
            "/hologram",
            "/pro",
            "/help",
        ):
            self.assertIn(f'href="{route}"', features)
        self.assertIn('id="toolSearch"', features)
        self.assertIn('data-filter="create"', features)
        self.assertIn('data-filter="learn"', features)
        self.assertIn('data-filter="organise"', features)

    def test_tool_search_cards_match_the_existing_landing_filter_selector(self):
        self.assertEqual(self.page("features").count('class="tool-card card"'), 25)
        self.assertIn('querySelectorAll("#tools .tool-group .card")', THREE_JS)
        self.assertIn('querySelector(".card:not([hidden])")', THREE_JS)

    def test_three_d_landing_and_new_interactions_are_loaded(self):
        home = self.page("classic")
        for element in ("cosmos", "prev", "next", "position", "motion"):
            self.assertIn(f'id="{element}"', home)
        for asset in (
            "atlas.js",
            "atlas.css",
            "landing3d.js",
            "landing-page.js",
            "home-phone.css",
        ):
            self.assertIn("/static/" + asset + "?", home)
            self.assertTrue((ROOT / "public" / "static" / asset).is_file())
        self.assertIn('serviceWorker.register("/service-worker.js"', PAGE_JS)
        self.assertIn("beforeinstallprompt", PAGE_JS)

    def test_layout_is_responsive_accessible_and_respects_reduced_motion(self):
        self.assertIn('media="(max-width:759px)"', HTML)
        self.assertRegex(CSS, r"prefers-reduced-motion:\s*reduce")
        self.assertIn('class="skip-link" href="#main"', HTML)
        self.assertIn('aria-label="Primary navigation"', HTML)
        self.assertIn('aria-live="polite"', self.page("features"))
        faq = self.page("faq")
        self.assertIn("<details", faq)
        self.assertIn("<summary>", faq)

    def test_mobile_install_claims_remain_browser_based_and_truthful(self):
        mobile = self.page("mobile")
        download = self.page("download")
        self.assertIn("modern browser", mobile)
        self.assertIn("supported browsers", download)
        self.assertIn("install it from the browser", download)
        self.assertIn("Add to Home Screen", download)
        self.assertNotIn("always listening", (HTML + mobile + download).lower())
        self.assertNotIn("native android app", (HTML + mobile + download).lower())

    def test_no_fake_ratings_or_customer_testimonials(self):
        feedback = self.page("feedback")
        self.assertIn("Your ideas help", feedback)
        self.assertIn("Share feedback with AIRA", feedback)
        self.assertNotRegex(HTML + feedback, r"\b\d(?:\.\d)?\s*/\s*5\b")
        self.assertNotIn("real reviews from real users", (HTML + feedback).lower())


if __name__ == "__main__":
    unittest.main()
