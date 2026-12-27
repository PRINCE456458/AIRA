"""Brain routing, isolation and fail-open reviewer regressions."""
import os
import tempfile
import unittest
from unittest.mock import patch
import app as A
import brain


class Brain(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        cfg=patch.multiple(A.CFG,db_path=tmp.name+'/brain.db',turso_url='',base_url='https://example.invalid',model='fixture')
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        self.client=A.app.test_client()

    def ask(self,q,**kw):
        r=self.client.post('/api/chat',json=dict(temporary=True,search=False,
            messages=[dict(role='user',content=q)],**kw))
        self.assertEqual(r.status_code,200)
        return r.get_data(as_text=True)

    def test_integer(self):
        with patch.object(A,'stream_ai') as model:
            self.assertEqual(self.ask('(123 + 4) × 10 = ? Return only the integer.'),'1270')
            model.assert_not_called()
        for q in ['2/0','2**999','2.5+3','write 2+3 in Python','2020-12-31','2**-1','2//3','2+3%','__import__("os")']:
            self.assertIsNone(brain.arithmetic(q),q)

    def test_followup(self):
        turns=[dict(role='user',content='Debug my Python function'),dict(role='assistant',content='Try research first')]
        self.assertEqual(A.ai_task_route(turns+[dict(role='user',content='abb contniue karo')]),'coding')
        self.assertEqual(A.ai_task_route(turns+[dict(role='user',content='New topic, write a poem')]),'writing')

    def test_second_pass(self):
        with patch.object(A,'stream_ai',side_effect=[['draft'],['FIX\ncorrected']]) as model:
            self.assertEqual(self.ask('Check my proof',thinking='deep',provider='primary'),'corrected')
            self.assertEqual(model.call_args.kwargs['space_provider'],'primary')
            self.assertEqual(model.call_count,2)

    def test_fallback(self):
        with patch.object(A,'stream_ai',side_effect=[['draft'],A.AIError('timeout')]):
            self.assertEqual(self.ask('Check my proof',thinking='deep',provider='primary'),'draft')
        for value in ('<think>notes</think>','FIX\n','FIX\n<think>abc</think>','raw result'):
            self.assertEqual(brain.adjudicate('draft',value)[0],'draft')

    def test_fast(self):
        with patch.object(A,'stream_ai',return_value=['first',' second']) as model:
            self.assertEqual(self.ask('Debug the issue',thinking='quick'),'first second')
            self.assertEqual(self.ask('Debug the issue',thinking='deep',dot_voice=True,mode='dot'),'first second')
            self.assertEqual(model.call_count,2)

    def test_long(self):
        with patch.object(A,'stream_ai',return_value=['a'*6100,'tail']) as model:
            self.assertEqual(self.ask('Check my proof',thinking='deep'),'a'*6100+'tail')
            self.assertEqual(model.call_count,1)

    def test_provider(self):
        self.assertEqual(brain.review_route(['primary','gemini'],'primary','primary','gemini'),'primary')
        self.assertEqual(brain.review_route(['primary','gemini'],None,'primary','gemini'),'gemini')
        self.assertEqual(brain.review_route(['primary'],None,'primary','unknown'),'primary')

    def test_local_audit(self):
        self.assertEqual(brain.equation_checks('12 × 14 = 160\n7+3 = 10'),
                         [dict(expression='12 × 14',expected='168')])
        self.assertFalse(brain.equation_checks('2025-01-05 = 9\n3/4 = 1\n2.4 + 3 = 5'))

    def test_partial(self):
        def interrupted():
            yield 'Partial output'
            raise A.AIError('connection lost')
        with patch.object(A,'stream_ai',return_value=interrupted()):
            answer=self.ask('Debug code',thinking='deep')
            self.assertEqual(answer.count('Partial output'),1)
            self.assertIn('cut off',answer)

    def test_planning_review(self):
        self.assertTrue(brain.needs_review('Design my study plan','planning','high','auto'))
        self.assertFalse(brain.needs_review('hello','general','low','auto'))

    def test_review_backoff(self):
        with patch.dict(A._review_after,primary=float('inf')),patch.object(A,'stream_ai',return_value=['original']) as model:
            self.assertEqual(self.ask('Check my proof',thinking='deep',provider='primary'),'original')
            self.assertEqual(model.call_count,1)

    def test_retry_after(self):
        self.assertEqual(brain.retry_delay('1.5'),1.5)
        self.assertEqual(brain.retry_delay('Thu, 01 Jan 1970 00:00:35 GMT',10),25)
        self.assertEqual(brain.retry_delay('garbage'),3)

    def test_cooldown_routing(self):
        names=['primary','gemini']
        self.assertEqual(brain.review_candidates(names,None,'primary','',{'primary':7},5),['gemini'])
        self.assertEqual(brain.review_candidates(names,'primary','primary','',{'primary':7},5),[])
        self.assertEqual(brain.review_candidates(names,None,'primary','',{'primary':7},8),names)

    def test_alternate_reviewer(self):
        def model(*args,**kw):
            if kw['trace_context']['request_kind']=='chat':
                kw['trace_context']['provider']='primary'
                return ['original']
            if kw['space_provider']=='primary':
                raise A.AIError('busy')
            return ['FIX\nrevised']
        with patch.object(A,'ai_provider_candidates',return_value=[dict(name='primary'),dict(name='gemini')]),patch.object(A,'stream_ai',side_effect=model):
            self.assertEqual(self.ask('Debug my code',thinking='deep'),'revised')
            self.assertEqual(self.ask('Debug my code',thinking='deep',provider='primary'),'original')

    def test_quantitative_context(self):
        from brain_live import acknowledges_missing
        for question in ('A rectangle has area 48. Find its perimeter.', 'A 60 km trip takes how long? Speed is unknown.'):
            self.assertEqual(A.ai_task_route([dict(role='user',content=question)]),'reasoning')
        self.assertTrue(acknowledges_missing('area alone doesn’t fix the dimensions.'))
        self.assertFalse(acknowledges_missing('the perimeter is 28 and no other side lengths are needed.'))
        self.assertFalse(acknowledges_missing('unknown'))
