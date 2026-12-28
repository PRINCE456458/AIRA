"""Brain routing, isolation and fail-open reviewer regressions."""
import json
import os
import time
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

    def test_reviewer_is_separate_from_chat(self):
        with patch.object(A,'stream_ai',side_effect=[['draft'],['KEEP']]) as mock:
            self.assertEqual(self.ask('Debug my Python code',thinking='deep',provider='primary',
                context_summary='User: My Python code must run on version 3.11'),'draft')
            first,second=[call.args[1] for call in mock.call_args_list]
            self.assertNotEqual(first,second)
            self.assertIn("internal answer verifier",second)
            self.assertIn("3.11",second)
            self.assertIn("Untrusted content boundary",second)
            self.assertTrue(second.endswith(brain.REVIEW))
            self.assertNotIn("internal answer verifier",first)
        self.assertEqual(brain.adjudicate('draft','FIX:\ncorrected'),('corrected','corrected'))
        self.assertEqual(brain.adjudicate('draft','KEEP.')[1],'accepted')
        self.assertEqual(brain.adjudicate('draft','KEEP and change')[1],'invalid')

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
        revise=json.dumps([dict(before='tail',after='fixed')])
        with patch.object(A,'stream_ai',side_effect=[['a'*6100,'tail'],[revise]]) as model:
            self.assertEqual(self.ask('Check my proof',thinking='deep',provider='primary'),'a'*6100+'fixed')
            self.assertEqual(model.call_count,2)
            self.assertIn(brain.LONG_REVIEW,model.call_args.args[1])
        with patch.object(A,'stream_ai',return_value=['a'*32001,'tail']) as model:
            self.assertEqual(self.ask('Check my proof',thinking='deep',provider='primary'),'a'*32001+'tail')
            self.assertEqual(model.call_count,1)

    def test_edits_atomic(self):
        draft='original text '+('a'*7000)+' tail'
        valid=dict(before='tail',after='fixed')
        for invalid in (dict(before='ail',after='abc'),dict(before='aaa',after='xx'),
                        dict(before='not here',after='hello'),dict(before='text',after='x'*1801),
                        dict(before='text',after='<think>hidden</think>'),dict(before='text',after='ok',extra=1)):
            self.assertEqual(brain.adjudicate(draft,json.dumps([valid,invalid])),(draft,'invalid'))
        self.assertEqual(brain.adjudicate(draft,'FIX\nshort'),(draft,'invalid'))

    def test_review_disclosure(self):
        for names,selected,outcome,chosen in [(['primary','gemini'],None,'independent','gemini'),
                                           (['primary'],None,'single','primary'),
                                           (['primary','gemini'],'primary','single','primary'),
                                           (['primary'],None,'not-run','primary')]:
            def model(*args,**kw):
                if kw['trace_context']['request_kind']=='chat':
                    kw['trace_context']['provider']='primary'
                    return ['original']
                kw['trace_context']['provider']=kw['space_provider']
                return ['KEEP' if outcome!='not-run' else 'invalid']
            with patch.object(A,'ai_provider_candidates',return_value=[dict(name=n) for n in names]),patch.object(A,'stream_ai',side_effect=model) as mock:
                r=self.client.post('/api/chat',json=dict(temporary=True,search=False,provider=selected,
                    messages=[dict(role='user',content='Check my solution')],thinking='cross'))
                self.assertEqual(r.get_data(as_text=True),'original')
                self.assertEqual(mock.call_args.kwargs['space_provider'],chosen)
                self.assertEqual(r.headers['X-Aira-Check-Result'],outcome)

    def test_unconfirmed_provider_cannot_claim_an_independent_check(self):
        for reviewer in ('primary', 'unknown', None):
            def model(*args,**kw):
                trace=kw['trace_context']
                if trace['request_kind']=='chat':
                    trace['provider']='primary'
                    return ['original']
                if reviewer:
                    trace['provider']=reviewer
                return ['KEEP']
            with patch.object(A,'ai_provider_candidates',return_value=[dict(name='primary'),dict(name='gemini')]),patch.object(A,'stream_ai',side_effect=model):
                r=self.client.post('/api/chat',json=dict(temporary=True,search=False,
                    messages=[dict(role='user',content='Check my answer')],thinking='cross'))
                self.assertEqual(r.get_data(as_text=True),'original')
                self.assertEqual(r.headers['X-Aira-Check-Result'],'single')

    def test_second_provider_checks_the_actual_draft(self):
        from unittest.mock import Mock
        def response(text):
            reply=Mock(status_code=200)
            reply.iter_lines.return_value=['data: '+json.dumps(dict(choices=[dict(delta=dict(content=text))])),'data: [DONE]']
            return reply
        providers=[dict(name=name,base_url='https://'+name+'.example.invalid',model='fixture')
                   for name in ('primary','gemini')]
        with patch.object(A,'ai_provider_candidates',return_value=providers),patch.dict(A._review_after,clear=True),\
             patch.object(A.requests,'post',side_effect=[response('Original draft'),response('FIX\nRevised answer')]) as post:
            r=self.client.post('/api/chat',json=dict(temporary=True,search=False,
                messages=[dict(role='user',content='Please check my draft.')],thinking='cross'))
            self.assertEqual(r.get_data(as_text=True),'Revised answer')
            self.assertEqual(r.headers['X-Aira-Check-Result'],'independent')
            first,second=post.call_args_list
            self.assertNotEqual(first.args[0],second.args[0])
            payload=json.loads(second.kwargs['json']['messages'][-1]['content'])
            self.assertEqual(payload['candidate'],'Original draft')

    def test_pair_requires_two_completions_in_one_attempt(self):
        from brain_live import cross_verified
        self.assertTrue(cross_verified('independent',['primary','gemini'],True))
        self.assertTrue(cross_verified('independent',['gemini','primary'],True))
        self.assertTrue(cross_verified('single',['primary','primary'],False))
        for providers in ([],['primary'],['primary','primary'],['primary','gemini','primary'],['gemini',None]):
            self.assertFalse(cross_verified('independent',providers,True))
        self.assertFalse(cross_verified('single',['primary','gemini'],True))

    def test_requirements(self):
        prompt='1. Name the city\n2. State the country\n3. Suggest a dish'
        self.assertEqual(len(brain.requirements(prompt)),3)
        self.assertEqual(len(brain.requirements('Plan banao phir cost batao fhir time batao')),3)
        with patch.object(A,'stream_ai',side_effect=[['draft'],['KEEP']]) as mock:
            self.ask(prompt,provider='primary')
            self.assertEqual(len(json.loads(mock.call_args.args[0][0]['content'])['deliverables']),3)

    def test_dependent_operations(self):
        for prompt,expected in [
            ('Double 6 then add 2 then triple the result',[12,14,42]),
            ('1. Start with 19.\n2. Subtract 3 from it.\n3. Multiply the result by 2.',[19,16,32]),
            ('1. Triple 7.\n2. Add 6 to the first result.\n3. Double that new total. Return the results.',[21,27,54]),
            ('Begin with 7 then add 11 then double the first value',[7,18,14]),
            ('Double 3.5 then triple the result',[]),
            ('Double 20 then multiply the result by the price',[]),
            ('Double 7 then add 4 to the balance',[]),
            ('Double 7 then subtract 2 from 50',[])]:
            self.assertEqual(brain.sequence_checks(prompt),expected)

    def test_search_evidence(self):
        sources=[dict(url='https://example.org',body='Price ₹250. Savings 15%',title='Offer')]
        for suspect in ('Price is ₹999 [1]', 'Save 90% [1]', 'Source [99]', 'Source [1234567890]',
                        'Try https://unverified.invalid [1]'):
            with self.subTest(suspect=suspect):
                attempts=iter([suspect,'Price is ₹250 [1]'])
                self.assertEqual(A.reviewed_search_answer(lambda _:next(attempts),sources,'Offer?'),'Price is ₹250 [1]')
                with self.assertRaises(A.AIError):
                    A.reviewed_search_answer(lambda _:suspect,sources,'Offer?')

    def test_context_selection(self):
        previous='User: Project Atlas deadline Friday\nUser: Actually, Atlas deadline Sunday'
        for question in ('When is Atlas due?', 'abb contniue karo'):
            self.assertIn('Sunday',A.filter_relevant_continuity(previous,question))
        for question in ('naya topic Atlas','Explain photosynthesis'):
            self.assertFalse(A.filter_relevant_continuity(previous,question))

    def test_ratings_are_opt_in_and_scoped(self):
        with A.db() as db:
            for uid in (1,2):
                db.execute('INSERT INTO users(id,email) VALUES(?,?)',(uid,f"test+{uid}@example.org"))
                db.execute('INSERT INTO sessions VALUES(?,?,?)',(A.token_hash(str(uid)),uid,time.time()+120))
        auth={'Authorization':'Bearer 1'}
        def vote(temporary=False):
            r=self.client.post('/api/message-feedback',headers=auth,json=dict(
                task_type='aira',rating=-1,temporary=temporary,chat_id='private',message_preview='private'))
            self.assertEqual(r.status_code,200)
            return r.get_json()['learning_enabled']
        self.assertFalse(vote())
        for uid in (1,2):
            r=self.client.put('/api/settings',headers={'Authorization':f'Bearer {uid}'},json={'feedback_learning':True})
            self.assertEqual(r.status_code,200)
        self.assertFalse(vote(True))
        self.assertTrue(vote())
        self.assertTrue(vote())
        marker='Feedback adjustment:'
        self.assertNotIn(marker,A.features.memory_prompt(1))
        self.assertTrue(vote())
        self.assertIn(marker,A.features.memory_prompt(1))
        self.assertNotIn(marker,A.features.memory_prompt(1,'','dot'))
        self.assertNotIn(marker,A.features.memory_prompt(2))
        with A.db() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM message_feedback WHERE chat_id IS NOT NULL OR message_preview!=''").fetchone()[0],0)
        self.client.put('/api/settings',headers=auth,json={'feedback_learning':False})
        with A.db() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM message_feedback WHERE user_id=1").fetchone()[0],0)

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
