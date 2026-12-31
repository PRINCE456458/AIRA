"""Private tool data and input checks."""
import tempfile
import time
import unittest
from unittest.mock import patch

import app as A


class MoreTools(unittest.TestCase):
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

    def test_isolation_and_persistence(self):
        examples = {
            'rail': {'pinned':['image'],'hidden':['maps'],'recent':['dot']},
            'profile': {'nickname':'P & Q+', 'language':'Hinglish'},
            'canvas': {'title':'draft','body':'# Notes','mode':'Markdown'},
            'assistants': [{'id':'a'*36,'name':'Private','instructions':'Talk gently'}],
            'wishlist': [{'title':'One','url':'https://example.org'}]
        }
        for section, value in examples.items():
            path = '/api/more/' + section
            self.assertEqual(self.c.get(path).status_code,401)
            self.assertEqual(self.c.put(path,headers=self.auth,json={'value':value}).status_code,200)
            self.assertEqual(self.c.get(path,headers=self.auth).json['value'],value)
            self.assertIsNone(self.c.get(path,headers={'Authorization':'Bearer 2'}).json['value'])
        self.assertIn('Talk gently', A.more_tools.context(A,1,'a'*36))
        self.assertIn('Hinglish', A.more_tools.context(A,1,None))
        self.assertEqual('', A.more_tools.context(A,2,'a'*36))

    def test_additive_sidebar_layout_version_is_private(self):
        path='/api/more/rail'
        value={'layout':4,'pinned':['dot','team','business','agents','plugins'],'hidden':[],'recent':[]}
        self.assertEqual(self.c.put(path,headers=self.auth,json={'value':value}).status_code,200)
        self.assertEqual(self.c.get(path,headers=self.auth).json['value'],value)
        self.assertIsNone(self.c.get(path,headers={'Authorization':'Bearer 2'}).json['value'])
        value['layout']=5
        self.assertEqual(self.c.put(path,headers=self.auth,json={'value':value}).status_code,400)

    def test_invalid_data(self):
        for section, value in [('wishlist',[{'title':'test','url':'javascript:alert()'}]),
                               ('profile', {'admin':True}),('profile',{'nickname':'x'*81}),
                               ('assistants',[None]),('canvas',{'body':[]}),
                               ('rail',{'pinned':['dot'],'hidden':['dot'],'recent':[]})]:
            r=self.c.put('/api/more/'+section,headers=self.auth,json={'value':value})
            self.assertEqual(r.status_code,400)
