"""Custom API routing and retained local helper regressions."""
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
        cfg=patch.multiple(A.CFG,db_path=tmp.name+'/brain.db',turso_url='',model='fixture')
        cfg.start()
        self.addCleanup(cfg.stop)
        ready=patch.object(A,'custom_api_ready',return_value=True)
        ready.start()
        self.addCleanup(ready.stop)
        A.init_db()
        self.client=A.app.test_client()

    def ask(self,q,**kw):
        r=self.client.post('/api/chat',json=dict(temporary=True,search=False,
            messages=[dict(role='user',content=q)],**kw))
        self.assertEqual(r.status_code,200)
        return r.get_data(as_text=True)

    def test_integer(self):
        self.assertEqual(brain.arithmetic('(123 + 4) × 10 = ? Return only the integer.'),('1270',True))
        for q in ['2/0','2**999','2.5+3','write 2+3 in Python','2020-12-31','2**-1','2//3','2+3%','__import__("os")']:
            self.assertIsNone(brain.arithmetic(q),q)

    def test_followup(self):
        turns=[dict(role='user',content='Debug my Python function'),dict(role='assistant',content='Try research first')]
        self.assertEqual(A.ai_task_route(turns+[dict(role='user',content='abb contniue karo')]),'coding')
        self.assertEqual(A.ai_task_route(turns+[dict(role='user',content='New topic, write a poem')]),'writing')

    def test_fast(self):
        with patch.object(A,'stream_ai',return_value=['first',' second']) as model:
            self.assertEqual(self.ask('Debug the issue',thinking='quick'),'first second')
            self.assertEqual(self.ask('Debug the issue',thinking='deep',dot_voice=True,mode='dot'),'first second')
            self.assertEqual(model.call_count,2)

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

    def test_partial(self):
        def interrupted():
            yield 'Partial output'
            raise A.AIError('connection lost')
        with patch.object(A,'stream_ai',return_value=interrupted()):
            answer=self.ask('Debug code',thinking='deep')
            self.assertEqual(answer.count('Partial output'),1)
            self.assertIn('cut off',answer)

    def test_retry_after(self):
        self.assertEqual(brain.retry_delay('1.5'),1.5)
        self.assertEqual(brain.retry_delay('Thu, 01 Jan 1970 00:00:35 GMT',10),25)
        self.assertEqual(brain.retry_delay('garbage'),3)

    def test_quantitative_context(self):
        from brain_live import acknowledges_missing
        for question in ('A rectangle has area 48. Find its perimeter.', 'A 60 km trip takes how long? Speed is unknown.'):
            self.assertEqual(A.ai_task_route([dict(role='user',content=question)]),'reasoning')
        self.assertTrue(acknowledges_missing('area alone doesn’t fix the dimensions.'))
        self.assertFalse(acknowledges_missing('the perimeter is 28 and no other side lengths are needed.'))
        self.assertFalse(acknowledges_missing('unknown'))

    def test_no_second_pass(self):
        for prompt in ('Debug this Python error','Compare three study schedules','Check this proof'):
            with patch.object(A,'stream_ai',return_value=['owner reply']) as api:
                self.assertEqual(self.ask(prompt,thinking='deep'),'owner reply')
                api.assert_called_once()
                self.assertNotIn('space_provider',api.call_args.kwargs)

    def test_long_stream_unchanged(self):
        parts=['x'*18000,'y'*18000,'done']
        with patch.object(A,'stream_ai',return_value=iter(parts)) as api:
            self.assertEqual(self.ask('Debug this program',thinking='deep'),''.join(parts))
            api.assert_called_once()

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

    def test_local_guidance(self):
        with patch.object(A,'stream_ai',return_value=['answer']) as model:
            self.ask('Double 6 then add 2 then triple the result')
            self.assertIn('[12, 14, 42]',model.call_args.args[1])
            self.assertEqual(self.ask('12 * 8 = ? Return only the integer.'),'96')
            model.assert_called_once()
