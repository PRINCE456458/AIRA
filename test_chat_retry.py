import unittest
from unittest.mock import Mock, patch
import app


class ChatRetry(unittest.TestCase):
    def setUp(self):
        isolated=patch.dict(app._review_after,clear=True)
        isolated.start()
        self.addCleanup(isolated.stop)

    def simulate(self, statuses, delay="3"):
        providers = [dict(name=name, base_url="https://example.org", model="test")
                     for name in ("primary", "gemini")]
        replies = []
        for status in statuses:
            response = Mock(status_code=status, headers={"Retry-After": delay})
            response.iter_lines.return_value = [
                'data: {"choices":[{"delta":{"content":"ok"}}]}', "data: [DONE]"]
            replies.append(response)
        with patch.object(app, "ai_provider_candidates", return_value=providers), \
             patch.object(app.requests, "post", side_effect=replies) as post, \
             patch.object(app.time, "sleep") as sleep:
            try:
                return "".join(app.stream_ai([{"role":"user","content":"hello"}]))
            finally:
                self.assertEqual(post.call_count, len(statuses))
                self.assertEqual(sleep.call_count, int(len(statuses)==3))

    def test_recovery(self):
        self.assertEqual(self.simulate([429,404,200]), "ok")

    def test_working_backup(self):
        self.assertEqual(self.simulate([429,200]), "ok")

    def test_limit(self):
        with self.assertRaisesRegex(app.AIError, "busy"):
            self.simulate([429,404,429])

    def test_respect_long_wait(self):
        with self.assertRaisesRegex(app.AIError, "busy"):
            self.simulate([429,404], "60")

    def test_healthy_backup_first(self):
        app._review_after["primary"]=float("inf")
        self.assertEqual(self.simulate([200]),"ok")

    def test_all_providers_cooling(self):
        app._review_after.update(primary=float("inf"),gemini=float("inf"))
        with self.assertRaisesRegex(app.AIError, "busy"):
            self.simulate([])

    def test_gemini_model_recovery(self):
        import requests
        provider=dict(name='gemini',model='models/gemini-retired',api_key='fixture',
                      base_url=app._GEMINI_API+'/openai')
        catalog=requests.Response()
        catalog.status_code=200
        catalog._content=b'{"models":[{"name":"models/gemini-3.1-flash-lite","supportedGenerationMethods":["generateContent"]}]}'
        done=Mock(status_code=200)
        done.iter_lines.return_value=['data: {"choices":[{"delta":{"content":"ok"}}]}','data: [DONE]']
        with patch.dict(app._gemini_replacements,clear=True),patch.object(app,"ai_provider_candidates",return_value=[provider]), \
             patch.object(app.requests,'get',return_value=catalog) as catalog_request, \
             patch.object(app.requests,'post',side_effect=[Mock(status_code=404),done,done]) as post:
            for _ in range(2):
                self.assertEqual(''.join(app.stream_ai([dict(role='user',content='hello')])),'ok')
            self.assertEqual(catalog_request.call_count,1)
            self.assertEqual(post.call_count,3)
            self.assertEqual(post.call_args.kwargs['json']['model'],'gemini-3.1-flash-lite')

    def test_reject_preview_and_expensive_models(self):
        options=[dict(name='models/'+name,supportedGenerationMethods=['generateContent'])
                 for name in ('gemini-3.1-flash-lite-preview','gemini-3-pro','gemini-3-flash-lite')]
        self.assertIsNone(app.brain.gemini_alternative(options,'gemini-3-flash-lite'))

    def test_stream_limit_retry_without_replaying_partial_text(self):
        provider=dict(name="primary", base_url="https://example.org", model="example")
        for partial in (False,True):
            limited = Mock(status_code=200, headers={"Retry-After":"2"})
            fragment = 'data: {"choices":[{"delta":{"content":"ok"}}]}'
            limited.iter_lines.return_value = ([fragment] if partial else []) + ['data: {"error":{"code":"429"}}']
            complete = Mock(status_code=200)
            complete.iter_lines.return_value=[fragment,'data: [DONE]']
            app._review_after.clear()
            with patch.object(app,'ai_provider_candidates',return_value=[provider]), \
                 patch.object(app.requests,'post',side_effect=[limited,complete]) as post, \
                 patch.object(app.time,'sleep'):
                stream=app.stream_ai([dict(role='user',content='hi')])
                if partial:
                    self.assertEqual(next(stream),'ok')
                    with self.assertRaises(app.AIError):
                        next(stream)
                    self.assertEqual(post.call_count,1)
                else:
                    self.assertEqual(''.join(stream),'ok')
                    self.assertEqual(post.call_count,2)

    def test_real_wait_is_used(self):
        with self.assertRaisesRegex(app.AIError,'3 minutes'):
            self.simulate([429,429],"171")
        self.assertEqual(app.brain.cooldown_remaining(['primary','other'],app._review_after,0),0)
