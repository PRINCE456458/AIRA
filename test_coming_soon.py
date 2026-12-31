"""Integration contract for the same-origin AIRA 2.0 launch experience."""
import re
import unittest
from pathlib import Path
import app as A

ROOT=Path(__file__).resolve().parent
BUILD=ROOT/"public"/"static"/"coming-soon"

class ComingSoonIntegration(unittest.TestCase):
    def test_homepage_links_to_same_origin_teaser(self):
        client=A.app.test_client()
        page=client.get("/")
        self.assertEqual(page.status_code,200)
        html=page.get_data(as_text=True)
        self.assertIn('href="/coming-soon"',html)
        self.assertIn('AIRA 2.0 — Coming Soon',html)
        self.assertIn('href="/chat"',html)

    def test_built_teaser_has_all_same_origin_assets(self):
        if not (BUILD/"index.html").exists():
            self.skipTest("Run scripts/build_coming_soon.sh to generate the teaser")
        client=A.app.test_client()
        page=client.get("/coming-soon")
        self.assertEqual(page.status_code,200)
        html=page.get_data(as_text=True)
        self.assertIn("AIRA 2.0 — Coming Soon",html)
        urls=re.findall(r'(?:src|href)="(/static/coming-soon/[^"]+)"',html)
        self.assertGreaterEqual(len(urls),2)
        for url in urls+["/static/coming-soon/aira-portrait.glb","/static/coming-soon/voice/sample-0.mp3"]:
            with self.subTest(url=url):
                self.assertEqual(client.get(url).status_code,200)
        self.assertEqual(client.get("/chat").status_code,200)
        self.assertIn('href="/coming-soon"',client.get("/chat").get_data(as_text=True))
        self.assertEqual(client.get("/coming-soon/unknown").status_code,404)

    def test_homepage_motion_is_versioned_and_has_independent_fallback(self):
        client=A.app.test_client()
        html=client.get("/classic").get_data(as_text=True)
        self.assertIn('class="hero-energy"',html)
        self.assertIn('id="motion" aria-pressed="false"',html)
        worker=(ROOT/"public"/"service-worker.js").read_text()
        for asset in ("atlas.css", "atlas.js"):
            url="/static/"+asset+"?v=motion-20261227-2"
            self.assertIn(url,html)
            self.assertIn(url,worker)
            self.assertEqual(client.get(url).status_code,200)
        css=client.get("/static/atlas.css").get_data(as_text=True)
        self.assertIn("@keyframes energy-orbit-a",css)
        self.assertIn('data-motion="paused"',css)
