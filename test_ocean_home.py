import unittest
from unittest.mock import patch
import app as A
class OceanHomeTests(unittest.TestCase):
    def test_ocean_public_routes_and_assets(self):
        c=A.app.test_client()
        with patch.object(A,"ensure_db",side_effect=AssertionError("public design must not initialize the database")):
            for path in ("/","/experience/ocean"):
                r=c.get(path)
                self.assertEqual(r.status_code,200,path)
                self.assertIn("Beyond",r.get_data(as_text=True))
                self.assertIn('href="/chat"',r.get_data(as_text=True))
                self.assertIn("img-src 'self' data: blob:",r.headers["Content-Security-Policy"])
                self.assertNotIn("https:",r.headers["Content-Security-Policy"])
            for asset in ("ocean.js","ocean.css","rider.glb","craft.glb","mona.woff2"):
                with c.get("/static/ocean/"+asset) as response:
                    self.assertEqual(response.status_code,200,asset)
            for path in ("/experience/cinematic","/experience/motion-lab","/classic"):
                self.assertEqual(c.get(path).status_code,200,path)
