"""Private AIRA links: public catalogue never emits private destinations."""
import json, os, tempfile, unittest
from unittest.mock import patch
import app as A
from aira_core.ecosystem import PRODUCTS, destination

FIXTURES={slug:f'https://fixture-{slug}.example-owner.chatgpt.site' for slug in PRODUCTS}

class EcosystemTests(unittest.TestCase):
    def setUp(self):
        self.client=A.app.test_client()
        self.env=patch.dict(os.environ,{'AIRA_ECOSYSTEM_LINKS_JSON':json.dumps(FIXTURES),'VERCEL_ENV':'preview','AIRA_ECOSYSTEM_PREVIEW_LINKS':'1','VERCEL_URL':'fixture-preview.vercel.app','AIRA_PUBLIC_ORIGIN':'https://fixture-preview.vercel.app'})
        self.env.start(); self.addCleanup(self.env.stop)

    def get(self, path, **kwargs):
        return self.client.get(path, base_url="https://fixture-preview.vercel.app", **kwargs)

    def test_home_and_catalog_have_only_same_origin_launch_routes(self):
        with patch.object(A,'ensure_db',side_effect=AssertionError('public directory needs no database')):
            for path in ('/','/ecosystem'):
                res=self.get(path);self.assertEqual(res.status_code,200)
                html=res.get_data(as_text=True)
                for slug in PRODUCTS:
                    self.assertIn(f'/ecosystem/{slug}',html)
                    self.assertNotIn(FIXTURES[slug],html)
                self.assertIn('/chat',html)

    def test_preview_opt_in_all_redirects_no_referrer_no_cache(self):
        with patch.object(A,'ensure_db',side_effect=AssertionError('configured protected Preview does not access database')):
            for slug,url in FIXTURES.items():
                res=self.get('/ecosystem/'+slug,query_string={'next':'https://evil.invalid/'})
                self.assertEqual(res.status_code,302)
                self.assertEqual(res.headers['Location'],url+'/')
                self.assertIn('no-store',res.headers['Cache-Control']);self.assertEqual(res.headers['Referrer-Policy'],'no-referrer')
            self.assertEqual(self.get('/ecosystem/unknown').status_code,404)

    def test_production_rejects_nonowner(self):
        with patch.dict(os.environ,{'VERCEL_ENV':'production'}),patch.object(A,'ensure_db'),patch.object(A,'current_user',return_value=(9,'other@example.invalid')),patch.object(A.auth_google,'is_admin',return_value=False):
            res=self.get('/ecosystem/ceo');self.assertEqual(res.status_code,403);self.assertNotIn(FIXTURES['ceo'],res.get_data(as_text=True));self.assertNotIn('Location',res.headers)
        with patch.dict(os.environ,{'VERCEL_ENV':'production'}),patch.object(A,'ensure_db'),patch.object(A,'current_user',return_value=None):
            res=self.get('/ecosystem/director');self.assertEqual(res.status_code,302);self.assertTrue(res.headers['Location'].startswith('/login?next='))
        with patch.dict(os.environ,{'VERCEL_ENV':'production'}),patch.object(A,'ensure_db'),patch.object(A,'current_user',return_value=(1,'owner@example.invalid')),patch.object(A.auth_google,'is_admin',return_value=True):
            res=self.get('/ecosystem/director');self.assertEqual(res.status_code,302);self.assertEqual(res.headers['Location'],FIXTURES['director']+'/')

    def test_unconfigured_and_unsafe_urls_fail_closed(self):
        for value in ('https://evil.invalid','https://fixture.example-owner.chatgpt.site.evil.invalid','https://fixture.example-owner.chatgpt.site@evil.invalid','http://fixture.example-owner.chatgpt.site','https://fixture.example-owner.chatgpt.site:443','https://fixture.example-owner.chatgpt.site/?token=fake','https://fixture.example-owner.chatgpt.site/folder','https://fixture.example-owner.chatgpt.site/#x'):
            with patch.dict(os.environ,{'AIRA_ECOSYSTEM_LINKS_JSON':json.dumps({'ceo':value})}):
                self.assertIsNone(destination('ceo'));self.assertEqual(self.get('/ecosystem/ceo').status_code,503)
        with patch.dict(os.environ,{'AIRA_ECOSYSTEM_LINKS_JSON':''}):
            self.assertEqual(self.get('/ecosystem/ceo').status_code,503)

    def test_preview_requires_opt_in(self):
        with patch.dict(os.environ,{'AIRA_ECOSYSTEM_PREVIEW_LINKS':'0'}),patch.object(A,'ensure_db'),patch.object(A,'current_user',return_value=None):
            res=self.get('/ecosystem/agents');self.assertEqual(res.status_code,302);self.assertNotIn('chatgpt.site',res.headers['Location'])
