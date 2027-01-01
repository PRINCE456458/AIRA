"""Real-route integration for the original AIRA Motion Lab visual release."""
from unittest import TestCase
from unittest.mock import patch
from pathlib import Path
import re
import app as A

ROOT = Path(__file__).resolve().parent
class MotionHomeTests(TestCase):
    def test_motion_home_and_classic_preserve_public_navigation(self):
        c = A.app.test_client()
        with patch.object(A, "ensure_db", side_effect=AssertionError("public reads must not initialize a database")):
            r=c.get("/experience/motion-lab")
            self.assertEqual(r.status_code,200)
            self.assertIn("default-src 'self'",r.headers["Content-Security-Policy"])
            self.assertNotIn("cdn.jsdelivr.net",r.headers["Content-Security-Policy"])
            s=r.get_data(as_text=True)
            self.assertIn('id="bg"',s)
            self.assertIn("AIRA — Intelligence in motion",s)
            self.assertNotIn("__ORIGIN__",s)
            for target in ("chat","canvas","research","chat#/dot","features","privacy","login","coming-soon","how-it-works","mobile","pricing","download","feedback","faq","classic"):
                self.assertIn(f'href="/{target}"',s)
            for path in ("/classic","/welcome","/features","/experience/bowl"):
                self.assertEqual(c.get(path).status_code,200,path)
            # The current served versions, not an obsolete literal, must be
            # reachable and precisely synchronized with the offline manifest.
            assets=[]
            for ext in ("css","js"):
                pattern=rf'(/static/aira-motion-lab\.{ext}\?v=[A-Za-z0-9._-]+)'
                matches=re.findall(pattern,s)
                self.assertEqual(len(matches),1,(ext,matches))
                assets.append(matches[0])
            for path in (*assets,"/static/motion-lab/context.webm","/static/motion-lab/orbit.mp4"):
                self.assertEqual(c.get(path).status_code,200,path)
        sw=(ROOT/"public/service-worker.js").read_text()
        for asset in assets:
            stem=asset.split("?")[0]
            self.assertEqual(re.findall(re.escape(stem)+r"\?v=[A-Za-z0-9._-]+",sw),[asset])
