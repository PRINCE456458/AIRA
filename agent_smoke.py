"""Opt-in live provider verification. Run from the project root in a separate process."""
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time


def verify():
    with tempfile.TemporaryDirectory() as folder:
        path = folder + '/check.db'
        os.environ.update(DB_PATH=path, TURSO_DATABASE_URL='', TURSO_AUTH_TOKEN='',
                          RESEND_API_KEY='', PASSWORD_LOGIN='1')
        import app as A
        if A.CFG.turso_url or A.CFG.db_path != path:
            raise RuntimeError('Test database isolation failed')
        A.init_db()
        if not A.ai_provider_candidates(allow_fallback=True):
            raise RuntimeError('No model configured')
        token = secrets.token_hex(24)
        with A.db() as c:
            c.execute("INSERT INTO users(id,email) VALUES(1,'agent-check@example.invalid')")
            c.execute('INSERT INTO sessions VALUES(?,?,?)',(A.token_hash(token),1,time.time()+180))
        client = A.app.test_client()
        headers = {'Authorization':'Bearer '+token}
        number = secrets.randbelow(40)+13
        goal = f'A warehouse has {number} boxes with 7 books each and donates 9 books. How many books remain? Reply with just the final integer.'
        result = client.post('/api/agents/t2/schedule',headers=headers,json={
            'goal':goal,'due':int(time.time()),'period':0})
        if result.status_code != 201:
            raise RuntimeError('Schedule failed '+str(result.status_code))
        print('DOT_CHECK scheduled',flush=True)
        worker = subprocess.Popen([sys.executable,'agent_worker.py'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(180):
                if worker.poll() is not None:
                    raise RuntimeError('Worker exited early')
                with A.db() as c:
                    row = c.execute('SELECT status,outputs,events FROM da_runs').fetchone()
                if row and row[0]=='failed':
                    error = json.loads(row[2])[-1]['message'].lower()
                    reason=next((k for k in ('quota','rate limit','429','401','403','404','timeout','key','model','provider','connection','limit') if k in error),'step')
                    raise RuntimeError('Worker failure '+reason)
                if row and row[0]=='completed':
                    outputs=json.loads(row[1])
                    if len(outputs)!=2 or not all(str(number*7-9) in x for x in outputs):
                        raise RuntimeError('Unexpected model output')
                    print('DOT_CHECK PASS scheduled worker Generate Review verified',flush=True)
                    return
                time.sleep(0.5)
            raise RuntimeError('Worker timeout')
        finally:
            worker.terminate()
            worker.wait(timeout=5)


if __name__=='__main__':
    verify()
