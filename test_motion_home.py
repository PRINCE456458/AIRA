"""Real-route integration for the original AIRA Motion Lab visual release."""
from unittest import TestCase
from unittest.mock import patch
from pathlib import Path
import app as A

ROOT = Path(__file__).resolve().parent
class MotionHomeTests(TestCase):
    def test_motion_home_and_classic_preserve_public_navigation(self):
        c = A.app.test_client()
        with patch.object(A, "ensure_db", side_effect=AssertionError("public reads must not initialize a database")):
            r=c.get("/")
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
            for path in ("/static/aira-motion-lab.css?v=2","/static/aira-motion-lab.js?v=2","/static/motion-lab/context.webm","/static/motion-lab/orbit.mp4"):
                self.assertEqual(c.get(path).status_code,200,path)
        sw=(ROOT/"public/service-worker.js").read_text()
        self.assertIn("/static/aira-motion-lab.css?v=2",sw)
        self.assertIn("/static/aira-motion-lab.js?v=2",sw)
