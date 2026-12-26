"""Offline Spaces integration tests with isolated SQLite and stubbed generation."""
import io
import os
import tempfile
import time
import unittest
from unittest.mock import patch


class SpaceTests(unittest.TestCase):
    def setUp(self):
        import app as A
        self.app=A
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        cfg=patch.multiple(A.CFG,db_path=folder.name+'/spaces.db',turso_url='')
        cfg.start()
        self.addCleanup(cfg.stop)
        A.init_db()
        self.c=A.app.test_client()
        with A.db() as db:
            for uid in range(1,4):
                db.execute('INSERT INTO users(id,email) VALUES(?,?)',(uid,f"test+{uid}@example.org"))
                db.execute('INSERT INTO sessions VALUES(?,?,?)',(A.token_hash(str(uid)),uid,time.time()+120))
        self.path='/api/spaces'
        self.path+='/'+self.req(name='Research',privacy='Authorized link',memory=True)['id']

    def req(self,u=1,suffix='',code=200,**data):
        r=self.c.open(self.path+suffix,method='POST' if data else 'GET',
            headers={'Authorization':'Bearer '+str(u)},json=data or None)
        self.assertEqual(r.status_code,code,r.data[:200])
        return r.json

    def test_roles(self):
        self.req(2,code=404)
        for role in ['Viewer','Commenter','Editor','Admin']:
            self.req(op='member',email='test+2@example.org',role=role)
            self.req(2,op='create',kind='Page',name='Note',code=403 if role in ['Viewer','Commenter'] else 200)
            self.req(2,op='archive',code=403)
            self.req(2,op='member',role='Admin',email='test+3@example.org',code=403)
        self.req(op='remove',id=2)
        self.req(2,code=404)

    def test_links(self):
        token=self.req(op='link')['token']
        with patch('spaces.now',return_value=int(time.time())+86401):
            self.req(2,'/join',403,token=token)
        self.req(2,'/join',token=token)
        self.assertEqual(self.req(2)['space']['role'],'Viewer')
        self.req(op='revoke')
        self.req(3,'/join',403,token=token)

    def test_changes(self):
        folder=self.req(op='create',kind='Folder',name='Folder')['id']
        k=self.req(op='create',kind='Page',name='Note',parent=folder,body='draft')['id']
        self.req(op='move',id=folder,parent=k,code=400)
        self.req(op='save',id=k,rev=1,body='edit')
        self.req(op='save',id=k,rev=1,body='stale',code=409)
        self.req(op='restoreVersion',id=k,rev=2,index=0)
        self.req(op='member',email='test+2@example.org',role='Commenter')
        self.req(2,op='comment',id=k,text='Hello')
        self.req(op='trash',id=folder)
        self.assertTrue(self.req()['space']['items'][k]['trash'])
        self.req(op='trash',id=folder)
        x=self.req()['space']['items'][k]
        self.assertFalse(x['trash'])
        self.assertEqual(x['body'],'draft')
        self.assertEqual(x['comments'][0]['text'],'Hello')
        self.req(op='create',kind='Chat',name='Forged',code=403)
        for kind in ['Sheet','Slides','Canvas']:
            self.req(op='create',kind=kind,name='Broken',body='[null]',code=400)

    def test_files(self):
        headers={'Authorization':'Bearer 1'}
        r=self.c.post(self.path+'/upload',headers=headers,data={'file':(io.BytesIO(b'hello'),'hello.txt')})
        target=self.path+'/file/'+r.json['id']
        self.assertEqual(self.c.get(target,headers=headers).data,b'hello')
        self.assertEqual(self.c.get(target,headers={'Authorization':'Bearer 2'}).status_code,404)
        for kind in ['docx','pptx','xlsx']:
            r=self.c.post(self.path+'/office',headers=headers,json=dict(kind=kind,name='Test',
                body='## Slide\nhello',sheets=[dict(name='Data',rows=[['1','2']])]))
            self.assertEqual(r.data[:2],b'PK',r.data[:200])

    def test_ai_scope(self):
        k=self.req(op='create',kind='Document',name='Note',body='protected notes')['id']
        self.req(2,'/ask',404,prompt='Read',ids=[k])
        with patch.object(self.app,'stream_ai',return_value=['ok']) as ai:
            answer=self.req(suffix='/ask',prompt='Read',ids=[k])
            self.assertIn('protected notes',str(ai.call_args))
            self.assertEqual(answer['refs'][0]['id'],k)
            self.assertIn(answer['chat'],self.req()['space']['items'])
            self.path='/api/spaces'
            self.path+='/'+self.req(name='Other')['id']
            self.req(suffix='/ask',prompt='Read',ids=[k])
            self.assertNotIn('protected notes',str(ai.call_args))

    def test_reviewed_filing(self):
        import json
        k=self.req(op='create',kind='Page',name='Lecture notes')['id']
        steps=[dict(id=k,folder='Classes'),dict(id='unknown',folder='Bad')]
        with patch.object(self.app,'stream_ai',return_value=[json.dumps(steps)]):
            plan=self.req(suffix='/ask',prompt='file notes',output='Folder')['plan']
        self.assertEqual(len(plan),1)
        s=self.req()['space']
        self.assertFalse(s['items'][k]['parent'])
        self.req(op='organize',rev=0,plan=plan,code=409)
        files=self.req(op='organize',rev=s['rev'],plan=plan)['space']['items']
        self.assertEqual(files[files[k]['parent']]['name'],'Classes')

    def test_job(self):
        self.req(op='job',mode='Reminder',prompt='Report due',due=1,repeat='Once')
        with patch.dict(os.environ,CRON_SECRET='local'):
            self.assertEqual(self.c.get('/api/cron/spaces').status_code,403)
            for count in (1,0):
                r=self.c.get('/api/cron/spaces',headers={'Authorization':'Bearer local'})
                self.assertEqual(r.json['completed'],count)
        self.assertEqual(next(iter(self.req()['space']['items'].values()))['body'],'Report due')
