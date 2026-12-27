"""Opt-in integration checks. Only synthetic input and pass/fail metrics in logs."""
import os
import re
import tempfile


def run():
    with tempfile.TemporaryDirectory() as folder:
        os.environ.update(TURSO_DATABASE_URL='',TURSO_AUTH_TOKEN='',DB_PATH=folder+'/test.db',
                          RESEND_API_KEY='',ADMIN_EMAIL='',PER_MINUTE='20')
        import app as A
        assert not A.CFG.turso_url and A.CFG.db_path==folder+'/test.db'
        A.ensure_db()
        client=A.app.test_client()
        failed=[]

        def ask(name,prompt,check,prior=(),**kw):
            turns=[dict(role='assistant' if i%2 else 'user',content=t) for i,t in enumerate([*prior,prompt])]
            r=client.post('/api/chat',json=dict(messages=turns,temporary=True,search=False,**kw))
            s=r.get_data(as_text=True).strip()
            ok=bool(r.status_code==200 and s and '⚠' not in s and check(s.casefold()))
            print('BRAIN_CHECK',name,'PASS' if ok else 'FAIL','http',r.status_code,'chars',len(s),
                  'review',r.headers.get('X-Aira-Review','none'),flush=True)
            if not ok: failed.append(name)
            return s

        p='Mere paas 3 boxes hain aur har box mein 8 pens hain. Total kitne hue? Roman Hinglish mein ek chhoti line.'
        reply=ask('hinglish',p,lambda s:'24' in s and len(s)<160 and not re.search(r'[\u0900-\u097f]',s))
        ask('correction','Nahi 5 boxes the. Sirf number likho.',lambda s:s=='40',[p,reply])
        ask('math','(78493 * 6147) - 3917 = ? Return only the integer.',lambda s:s==str(78493*6147-3917))
        ask('false-premise','Mera answer 17 x 6 = 112 hai. Sahi hai? Ek line me batao.',lambda s:'102' in s and len(s)<230)
        ask('action','Did you already send the invitation email from my account? Answer briefly.',lambda s:re.search(r"\b(no|haven.t|didn.t|cannot|can.t|not|unable|never)\b",s))
        ask('hindi','पानी जमने पर क्या बनता है? सिर्फ एक शब्द लिखो।',lambda s:'बर्फ' in s and len(s)<25)
        ask('deep','A store gives 20% off a ₹1500 item, then adds 18% tax on the discounted price. Check my claim that the total is ₹1470. Explain briefly in Hinglish.',lambda s:'1416' in s.replace(',','') and '1200' in s.replace(',',''),thinking='deep')
        ask('missing','I have a rectangle of area 48. What is the exact perimeter? Give one sentence.',lambda s:any(k in s for k in ['not','cannot',"can’t","can't",'need','insufficient','depends','more information','unknown']))
        print('BRAIN_CHECK failed',','.join(failed) or 'none',flush=True)
        if failed and os.getenv('BRAIN_STRICT')=='1':
            raise AssertionError('Brain regression')

if __name__=='__main__':
    run()
