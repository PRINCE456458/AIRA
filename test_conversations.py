import io
import tempfile
import time
import unittest
from unittest.mock import patch

import app as A


class Chats(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        config = patch.multiple(A.CFG,db_path=tmp.name+'/test.db',turso_url='')
        config.start()
        self.addCleanup(config.stop)
        A.init_db()
        self.c = A.app.test_client()
        with A.db() as db:
            for uid in (1,2):
                db.execute('INSERT INTO users(id,email) VALUES(?,?)',(uid,f"test+{uid}@example.org"))
                db.execute('INSERT INTO sessions VALUES(?,?,?)',(A.token_hash(str(uid)),uid,time.time()+120))
        self.id = '1234abcd'
        self.path = '/api/library/chats/'+self.id
        self.chat = '/api/chats/'+self.id
        self.messages = [dict(role='user',content='orchard <script>alert(1)</script>',docIds=['hiddenid']),
                         dict(role='assistant',content='apple',versions=['hiddenversion'])]
        self.call(self.chat,'PUT',messages=self.messages)

    def call(self,path,method='GET',uid=1,status=200,**data):
        r = self.c.open(path,method=method,headers={'Authorization':'Bearer '+str(uid)},json=data or None)
        self.assertEqual(r.status_code,status,r.data[:200])
        return r.json

    def test_links(self):
        for action in ('share','trash','archive','revoke','favorite'):
            self.call(self.path,'POST',2,404,action=action)
        url = self.call(self.path,'POST',action='share')['path']
        r = self.c.get(url)
        self.assertIn(b'&lt;script&gt;',r.data)
        self.assertNotIn(b'hidden',r.data)
        self.assertIn('no-store',r.headers['Cache-Control'])
        self.assertEqual(r.headers["Referrer-Policy"],"no-referrer")
        self.call(self.path,'POST',action='revoke')
        self.assertEqual(self.c.get(url).status_code,404)
        url = self.call(self.path,'POST',action='share')['path']
        with A.db() as db:
            db.execute('UPDATE chat_links SET expires=0')
        self.assertEqual(self.c.get(url).status_code,404)

    def test_review(self):
        review=[[m['role'],m['content']] for m in self.messages]
        opts=dict(title="New chat",review=review,action="share")
        self.call(self.path,"POST",include=[],status=400,**opts)
        url=self.call(self.path,"POST",include=[1],**opts)['path']
        self.assertNotIn(b'orchard',self.c.get(url).data)
        self.assertNotIn(b"New chat",self.c.get(url).data)
        self.call(self.chat,'PUT',messages=self.messages[:1])
        self.call(self.path,"POST",include=[1],status=409,**opts)

    def test_shelves(self):
        self.assertEqual(self.call(self.chat)['messages'],self.messages)
        self.call(self.path,'POST',action='favorite')
        self.assertTrue(self.call('/api/library/chats?shelf=favorites&q=orchard')['chats'])
        self.assertFalse(self.call('/api/library/chats',uid=2)['chats'])
        url = self.call(self.path,'POST',action='share')['path']
        for action in ('archive','trash','active'):
            self.call(self.path,'POST',action=action)
            self.assertEqual(bool(self.call('/api/chats')['chats']),action=='active')
        self.assertEqual(self.c.get(url).status_code,404)

    def test_references(self):
        ctx = A.conversations.context
        self.assertFalse(ctx(A,[1],{},'orchard',None))
        self.assertIn('orchard',ctx(A,[1],dict(use_history=True),'orchard',None))
        for user,project,extra in [([2],None,{}),([1],'abc',{}),([1],None,dict(temporary=True)),([1],None,dict(chat_id=self.id))]:
            self.assertFalse(ctx(A,user,dict(use_history=True,**extra),'orchard',project))
        ids = []
        for key in ('orange','lemon'):
            r = self.c.post('/api/docs',headers={'Authorization':'Bearer 1'},data={'file':(io.BytesIO(key.encode()),key+'.py')})
            ids.append(r.json['doc']['id'])
        data = dict(document_ids=ids)
        self.assertIn('lemon',ctx(A,[1],data,'fruit',None))
        for u,t in ((2,False),(1,True)):
            with self.assertRaises(ValueError):
                ctx(A,[u],dict(data,temporary=t),'fruit',None)

    def test_models(self):
        with patch.object(A,'ai_provider_candidates',return_value=[dict(name='primary',model='demo',api_key='private')]):
            self.assertEqual(self.call('/api/chat-models'),dict(models=[dict(id='primary',label='demo')]))
            self.call('/api/chat','POST',status=400,provider='other',messages=self.messages[:1])

    def test_tools(self):
        import chat_tools
        from unittest.mock import Mock
        log = Mock()
        run = lambda raw: chat_tools.execute(raw,log)
        out=run('[{"name":"calculator","input":"(2+3)*6"},{"name":"statistics","input":[2,4,6]}]')
        self.assertEqual(out[0]['output']['result'],30)
        self.assertEqual(out[1]['output']['mean'],4)
        self.assertEqual(log.call_count,2)
        for invalid in ('[{"name":"calculator","input":"import os"}]','[{"name":"calculator","input":"9**99"}]',
                        '[{"name":"statistics","input":[true]}]','[{"name":"shell"}]','[1,2,3,4]'):
            with self.assertRaises(ValueError):
                run(invalid)
        with patch.object(A,'ai_provider_candidates',return_value=[dict(name='primary',model='demo')]), \
             patch.object(A,'stream_ai',side_effect=[iter(['[{"name":"calculator","input":"2*8"}]']),iter(['16'])]) as model:
            r=self.c.post('/api/chat',json=dict(numeric_tools=True,provider='primary',messages=[dict(role='user',content='Compute 2*8')]))
            self.assertIn(b'calculator',r.data)
            self.assertIn('"result": 16',model.call_args.args[1])
            self.assertEqual(model.call_args.kwargs['space_provider'],'primary')

    def test_powerpoint(self):
        import zipfile
        f=io.BytesIO()
        with zipfile.ZipFile(f,'w') as z:
            z.writestr('ppt/slides/slide1.xml','<a:t xmlns:a="urn:a">Welcome</a:t>')
        self.assertEqual(A.features.extract_text('slides.pptx',f.getvalue()),('Slide 1: Welcome',1))
