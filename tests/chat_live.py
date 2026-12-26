"""Opt-in test. Calls the configured language model with synthetic data only."""
import io, os, re, secrets, sys, tempfile, time
from pathlib import Path

def run():
    with tempfile.TemporaryDirectory() as folder:
        os.environ.update(TURSO_DATABASE_URL='',TURSO_AUTH_TOKEN='',DB_PATH=folder+'/test.db',
                          RESEND_API_KEY='',ADMIN_EMAIL='')
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
        import app as A
        assert not A.CFG.turso_url and A.CFG.db_path==folder+'/test.db'
        A.ensure_db()
        c=A.app.test_client()
        token=secrets.token_hex(24)
        with A.db() as db:
            db.execute('INSERT INTO users(id,email) VALUES(1,?)',('test@example.invalid',))
            db.execute('INSERT INTO sessions VALUES(?,?,?)',(A.token_hash(token),1,time.time()+300))
        auth={'Authorization':'Bearer '+token}
        ids=[]
        for fruit,quantity in [('mango',37),('apple',46)]:
            r=c.post('/api/docs',headers=auth,data={'file':(io.BytesIO(f'In stock: {quantity} units'.encode()),fruit+'.txt')})
            assert r.status_code==201, 'Expected HTTP 201 for document creation'
            ids.append(r.json['doc']['id'])
        models=c.get('/api/chat-models').json['models']
        assert models, 'No configured chat model'
        print("CHAT_CHECK configured routes",len(models),flush=True)
        def ask(prompt,**options):
            r=c.post('/api/chat',headers=auth,json=dict(messages=[dict(role='user',content=prompt)],search=False,**options),buffered=False)
            assert r.status_code==200,'Chat unavailable'
            pieces=[s for s in r.response if s]
            text=b''.join(pieces).decode()
            print("CHAT_CHECK chunks",len(pieces),"bytes",len(text.encode()),flush=True)
            assert text and '⚠' not in text
            return text
        answer=ask('Using both files, how many units are in stock in total? Give the total, then a one-sentence breakdown of both quantities.',document_ids=ids)
        assert all(re.search(r'\b'+str(k)+r'\b',answer) for k in (37,46,83)), 'File comparison failed'
        print('CHAT_CHECK two-file arithmetic passed',flush=True)
        answer=ask('Use the calculator to multiply 129 by 7. Return just the result.',numeric_tools=True)
        assert '903' in answer and 'Tools used' in answer and 'calculator' in answer,'No verified calculator answer'
        print('CHAT_CHECK numeric tool passed',flush=True)

if __name__=='__main__' and sys.argv[1:]==['--live']:
    run()
