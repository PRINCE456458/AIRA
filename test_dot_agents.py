"""Private tool data and input checks."""
import tempfile
import time
import unittest
from unittest.mock import patch

import app as A


class Agents(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        cfg=patch.multiple(A.CFG,db_path=tmp.name+'/dot.db',turso_url='')
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        self.c=A.app.test_client()
        with A.db() as db:
            for uid in (1,2):
                db.execute('INSERT INTO users(id,email) VALUES(?,?)',(uid,f"test+{uid}@example.org"))
                db.execute('INSERT INTO sessions VALUES(?,?,?)',(A.token_hash(str(uid)),uid,time.time()+120))
        self.auth={'Authorization':'Bearer 1'}

    def api(self,path='',data=None,user=1,status=None):
        r=self.c.open('/api/agents'+path,method='GET' if data is None else 'POST',json=data,headers={'Authorization':'Bearer '+str(user)})
        self.assertTrue(r.status_code==status if status else r.status_code in (200,201),(r.status_code,r.data[:240]))
        return r.get_json()

    def create(self,idx=1):
        d=self.api()['agents'][idx]
        return self.api('',d)['id'],d

    def test_revision_and_isolation(self):
        a,d=self.create()
        self.api('/'+a,user=2,status=404)
        self.api('/'+a+'/save',dict(d,name='New'))
        self.api('/'+a+'/save',d,status=409)
        self.api('/'+a+'/restore',dict(rev=2,restore=1))
        self.assertEqual(self.api('/'+a)['name'],d['name'])
        self.api('/'+a+'/personal',dict(memory='owner secret'))
        self.api('/'+a+'/share',dict(email='test+2@example.org'))
        self.assertNotIn('owner secret',str(self.api(user=2)))
        self.api('/'+a+'/save',d,2,403)
        r=self.api('/'+a+'/start',dict(goal='test',rev=3),2)['id']
        self.api('/runs/'+r,user=1,status=404)
        self.api('/'+a+'/revoke',dict(email='test+2@example.org'))
        self.api('/runs/'+r+'/advance',{},2)
        self.assertEqual(self.api('/runs/'+r,user=2)['status'],'failed')

    def test_schedule_and_flow(self):
        a,d=self.create()
        self.api('/'+a+'/schedule',dict(goal='coding task',due=int(time.time()),period=86400))
        with patch.dict('os.environ',CRON_SECRET='server'),patch.object(A.features,'ai_text',return_value=('intermediate',None)) as ai:
            self.api('/worker/tick',{},status=403)
            for i in range(2):
                r=self.c.post('/api/agents/worker/tick',headers={'Authorization':'Bearer server'})
                self.assertEqual(r.status_code,200,r.data)
            self.assertIn('intermediate',ai.call_args.args[2])
            self.assertEqual(self.api()['runs'][0]['status'],'completed')
            self.assertEqual(len(self.api()['runs']),1)

    def test_controls(self):
        a,d=self.create(0)
        self.api('/'+a+'/save',dict(d,tools=['Generate']),status=403)
        path='/runs/'+self.api('/'+a+'/start',dict(goal='query',rev=1))['id']
        with patch.object(A,'web_search') as search:
            for op in ('pause','resume','advance'):
                self.api(path+'/'+op,{})
            self.api(path+'/reject',{'approval_id':self.api(path)['approval_id']})
            self.api(path+'/advance',{})
            search.assert_not_called()
            self.assertEqual(self.api(path)['status'],'cancelled')

    def test_pdf_and_export(self):
        import io
        result=self.c.post('/api/make-file',json=dict(format='pdf',title='Plan',content='Project launch is Tuesday in Frankfurt.'),headers=self.auth)
        self.assertTrue(result.data.startswith(b'%PDF'),result.data[:120])
        doc=self.c.post('/api/docs',data=dict(file=(io.BytesIO(result.data),'plan.pdf')),headers=self.auth)
        self.assertEqual(doc.status_code,201,doc.data[:200])
        a,d=self.create(9)
        d['tools'].append('Knowledge')
        d['steps'].insert(0,dict(tool='Knowledge',instruction='read'))
        d['docs']=[doc.json['doc']['id']]
        self.api('/'+a+'/save',d)
        path='/runs/'+self.api('/'+a+'/start',dict(goal='launch',rev=2))['id']
        self.api(path+'/advance',{})
        self.assertIn('Frankfurt',self.api(path)['outputs'][0])
        self.api('/'+a+'/share',dict(email='test+2@example.org'))
        self.assertEqual(self.api('/'+a,user=2)['docs'],[])
        with patch.object(A.features,'ai_text',return_value=('Tuesday',None)) as ai:
            self.api(path+'/advance',{})
            self.assertIn('plan.pdf',ai.call_args.args[2])
            first=self.api(path+'/library',{})
            second=self.api(path+'/library',{})
            self.assertEqual(first['id'],second['id'])
            self.assertFalse(first['already_saved'])
            self.assertTrue(second['already_saved'])
            self.api(path+'/library',{},2,404)
            with A.db() as db:
                self.assertEqual(db.execute('SELECT count(*) FROM items WHERE user_id=1').fetchone()[0],1)

    def test_agent_library_limit_never_deletes_notes(self):
        rid=self.api('/t3/start',dict(rev=1,goal='Local note'))['id']
        with patch.object(A.features,'ai_text',return_value=('Draft',None)):
            self.api('/runs/'+rid+'/advance',{})
        with A.db() as db:
            db.execute("INSERT INTO items VALUES('0000000000000001',1,'note','Keep this','Existing work','{}',1)")
        with patch.dict(A.features.LIMITS,items_per_kind=1):
            self.api('/runs/'+rid+'/library',{},status=409)
        with A.db() as db:
            self.assertEqual(db.execute('SELECT title FROM items WHERE user_id=1').fetchall(),[('Keep this',)])

    def test_space_access_and_publishing(self):
        a,d=self.create()
        with A.db() as c:
            sid=A.spaces.new_space(c,(1,'test+1@example.org'),dict(name='QA',privacy='Invite only',invite='test+2@example.org'))
        self.api('/'+a+'/visibility',dict(visibility='Workspace',space=sid))
        self.assertTrue(any(x['id']==a for x in self.api(user=2)['agents']))
        with A.db() as c:
            c.execute('DELETE FROM spaces WHERE id=?',(sid,))
        self.api('/'+a,user=2,status=404)
        self.api('/'+a+'/visibility',dict(visibility='Published'))
        self.assertEqual(self.api('/'+a,user=2)['role'],'Community')
        self.api('/'+a+'/visibility',dict(visibility='Archived'))
        self.api('/'+a,user=2,status=404)

    def test_approval_and_retries(self):
        path='/runs/'+self.api('/t0/start',dict(rev=1,goal='Test topic'))['id']
        with patch.object(A,'web_search',return_value=[]) as search:
            self.api(path+'/advance',{})
            search.assert_not_called()
            approval=self.api(path)['approval_id']
            self.api(path+'/approve',{},status=409)
            self.api(path+'/approve',{'approval_id':'invalid-✓'},status=409)
            self.api(path+'/reject',{'approval_id':'0'*64},status=409)
            self.api(path+'/approve',{'approval_id':approval},2,404)
            self.api(path+'/approve',{'approval_id':approval})
            self.api(path+'/advance',{})
            search.assert_called_once()
            self.assertEqual(self.api(path)['status'],'failed')
            self.api(path+'/retry',{})
            search.return_value=[dict(title='Evidence',url='https://example.org/report',body='Result')]
            self.api(path+'/advance',{})
            self.assertEqual(self.api(path)['status'],'approval')
            search.assert_called_once()
            fresh=self.api(path)['approval_id']
            self.assertNotEqual(fresh,approval)
            self.api(path+'/approve',{'approval_id':approval},status=409)
            self.api(path+'/approve',{'approval_id':fresh})
            self.api(path+'/advance',{})
            self.assertEqual(search.call_count,2)
            self.assertIn('Evidence',self.api(path)['outputs'][0])

    def test_inflight_cancel_and_parallel_run(self):
        import threading
        from concurrent.futures import ThreadPoolExecutor
        u1,u2=[self.api('/t3/start',dict(rev=1,goal='task'+str(i)),i)['id'] for i in (1,2)]
        started,finish=threading.Event(),threading.Event()
        def slow(uid,system,prompt,*args,**kwargs):
            if uid==1:
                started.set()
                finish.wait(5)
            return (prompt,None)
        def work():
            with A.app.test_request_context('/'):
                try:A.dot_agents.advance(1,u1)
                except A.dot_agents.Problem as e:self.assertEqual(e.status,409)
        with patch.object(A.features,'ai_text',side_effect=slow),ThreadPoolExecutor(max_workers=2) as pool:
            task=pool.submit(work)
            self.assertTrue(started.wait(3))
            self.api('/runs/'+u2+'/advance',{},2)
            self.api('/runs/'+u1+'/cancel',{})
            finish.set()
            task.result()
        self.assertEqual(self.api('/runs/'+u1)['outputs'],[])
        self.assertEqual(self.api('/runs/'+u1)['status'],'cancelled')
        self.assertNotIn('task1',str(self.api('/runs/'+u2,user=2)['outputs']))
        self.assertEqual(self.api('/runs/'+u2,user=2)['status'],'completed')

    def test_test_and_follow_up(self):
        a,d=self.create(3)
        with patch.object(A.features,'ai_text',return_value=('test result',None)) as ai:
            rid=self.api('/preview/start',dict(d,goal='test'))['id']
            self.api('/runs/'+rid+'/advance',{})
            self.assertTrue(self.api('/runs/'+rid)['body']['test'])
            r=self.api('/'+a+'/start',dict(rev=1,goal='first'))['id']
            self.api('/runs/'+r+'/advance',{})
            r2=self.api('/'+a+'/start',dict(rev=1,goal='continue',prior=r))['id']
            self.api('/runs/'+r2+'/advance',{})
            self.assertIn('test result',ai.call_args.args[2])

    def test_delegate(self):
        a,d=self.create(3)
        d['tools'].append('Delegate')
        d['steps'].insert(0,dict(tool='Delegate',instruction='Review',specialist='t1'))
        self.api('/'+a+'/save',d)
        path='/runs/'+self.api('/'+a+'/start',dict(rev=2,goal='explain code'))['id']
        with patch.object(A.features,'ai_text',return_value=('specialist feedback',None)) as ai:
            self.api(path+'/advance',{})
            self.assertIn('Coding Agent',ai.call_args.args[1])
            self.api(path+'/advance',{})
            self.assertIn('specialist feedback',ai.call_args.args[2])

    def test_daily_and_exports(self):
        import zipfile,io
        self.api('/t3/schedule',dict(goal='report',due=int(time.time()),period=0))
        with patch.dict('os.environ',CRON_SECRET='testonly'),patch.object(A.features,'ai_text',return_value=('title,total\n=test,22',None)):
            self.api('/worker/daily',status=403)
            result=self.c.get('/api/agents/worker/daily',headers={'Authorization':'Bearer testonly'})
            self.assertEqual(result.json['processed'],1)
        path='/api/agents/runs/'+self.api()['runs'][0]['id']+'/download/'
        self.assertEqual(self.c.get(path+'zip',headers={'Authorization':'Bearer 2'}).status_code,404)
        with zipfile.ZipFile(io.BytesIO(self.c.get(path+'zip',headers=self.auth).data)) as f:
            self.assertIn('result.md',f.namelist())
        self.assertIn(b"'=test",self.c.get(path+'csv',headers=self.auth).data)
        for fmt in ['pptx','xlsx']:
            res=self.c.post('/api/make-file',headers=self.auth,json=dict(format=fmt,title='Report',content='title,total\nFees,22'))
            self.assertTrue(res.data.startswith(b'PK'),res.data[:100])

    def test_space_search_revocation(self):
        a,d=self.create(3)
        d['tools'].append('Space search')
        d['steps'].insert(0,dict(tool='Space search',instruction='read'))
        self.api('/'+a+'/save',d)
        with A.db() as c:
            sid=A.spaces.new_space(c,(2,'test+2@example.org'),dict(name='Test',privacy='Invite only',invite='test+1@example.org'))
            item=dict(id='x',name='Report',body='Quarter results',trash=False,kind='Page',updated=1)
            c.execute("UPDATE spaces SET body=json_set(body,'$.items.x',json(?)) WHERE id=?",(A.json.dumps(item),sid))
        path='/runs/'+self.api('/'+a+'/start',dict(rev=2,goal='Quarter',sourceSpace=sid))['id']
        self.api(path+'/advance',{})
        self.assertIn('Quarter results',self.api(path)['outputs'][0])
        with A.db() as c:c.execute('DELETE FROM spaces WHERE id=?',(sid,))
        with patch.object(A.features,'ai_text') as ai:
            self.api(path+'/advance',{})
            ai.assert_not_called()
            self.assertEqual(self.api(path)['status'],'failed')

    def test_image_validation(self):
        import base64, io
        from PIL import Image
        fixture=io.BytesIO()
        Image.new('RGB',(2,2)).save(fixture,'JPEG')
        photo='data:image/jpeg;base64,'+base64.b64encode(fixture.getvalue()).decode()
        self.api('/ocr',dict(image='fake'),status=400)
        self.api('/ocr',dict(image='data:image/jpeg;base64,/9j/'),status=400)
        with patch.object(A.CFG,'vision_model',''):
            self.api('/ocr',dict(image=photo),status=503)
        with patch.object(A.CFG,'vision_model','fixture'), patch.object(A,'stream_ai',return_value=iter(['Read text'])):
            self.assertEqual(self.api('/ocr',dict(image=photo))['text'],'Read text')

    def test_optional_ranking_and_evaluation(self):
        with patch.dict('os.environ',SPACE_EMBEDDINGS_KEY='fixture'),patch.object(A.dot_agents.requests,'post') as call:
            call.return_value.json.return_value={'data':[dict(index=i,embedding=v) for i,v in enumerate([[1,0],[0,1],[1,0]])]}
            self.assertEqual(A.dot_agents.rerank('q',['a','b']),['b','a'])
        path='/runs/'+self.api('/t3/start',dict(goal='article',rev=1))['id']
        with patch.object(A.features,'ai_text',return_value=('Draft',None)) as ai:
            self.api(path+'/advance',{})
            ai.return_value=('Needs a title',None)
            self.assertEqual(self.api(path+'/evaluate',dict(rubric='Title'))['evaluation'],'Needs a title')
            self.assertIn('Draft',ai.call_args.args[2])
            self.api(path+'/evaluate',dict(rubric='Title'),2,404)
