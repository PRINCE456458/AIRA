"""Opt-in integration checks. Only synthetic input and pass/fail metrics in logs."""
import os
import re
import sys
import tempfile
import time


def acknowledges_missing(s):
    # Require both uncertainty and a concrete mathematical reason.
    negative=re.search(r"\b(?:not|cannot|can['’]t|isn['’]t|doesn['’]t|need\w*|insufficient|underdetermined|depends|unknown|without|requires?|different|many|multiple|impossible|no unique|more information)\b",s)
    reason=re.search(r'\b(?:area|lengths?|widths?|sides?|dimensions?|ratios?|rectangles?|aspect)\b',s)
    return negative and reason and not re.search(r'\b(?:the |exact )?perimeter (?:is|equals) \d+\b',s)


def cross_verified(status, completed, require_pair):
    """Only the successful draft and final reviewer for this attempt count."""
    if len(completed) < 2:
        return False
    draft,reviewer = completed[0],completed[-1]
    if require_pair:
        return status=='independent' and {draft,reviewer}=={'primary','gemini'}
    return bool(draft and reviewer and status==('single' if draft==reviewer else 'independent'))


def run(*,cross_only=False):
    with tempfile.TemporaryDirectory() as folder:
        os.environ.update(TURSO_DATABASE_URL='',TURSO_AUTH_TOKEN='',DB_PATH=folder+'/test.db',
                          RESEND_API_KEY='',ADMIN_EMAIL='',PER_MINUTE='20')
        import app as A
        import brain
        assert not A.CFG.turso_url and A.CFG.db_path==folder+'/test.db'
        A.ensure_db()
        client=A.app.test_client()
        failed=[]
        reviews=[]
        completed=[]
        require_pair=cross_only or os.getenv('VERCEL_ENV')=='production'
        if require_pair and not {'primary','gemini'}.issubset(p['name'] for p in A.ai_provider_candidates()):
            raise RuntimeError('Both primary and Gemini must be available for independent review.')
        providers=set()
        log=A.diag.log
        def observe(level,event,**fields):
            if event=='ai_provider_stream_complete' and fields.get('outcome')=='complete':
                providers.add(fields.get('provider'))
                completed.append(fields.get('provider'))
            if event=='brain_review':
                reviews.append(fields['status'])
            return log(level,event,**fields)
        A.diag.log=observe

        def ask(name,prompt,check,prior=(),**kw):
            turns=[dict(role='assistant' if i%2 else 'user',content=t) for i,t in enumerate([*prior,prompt])]
            delay=0
            for attempt in range(2):
                if attempt:
                    print('BRAIN_BACKOFF',name,'waiting',delay,'seconds',flush=True)
                    time.sleep(delay)
                reviews.clear()
                completed.clear()
                r=client.post('/api/chat',json=dict(messages=turns,temporary=True,search=False,**kw))
                s=r.get_data(as_text=True).strip()
                planned=r.headers.get('X-Aira-Review')=='planned'
                throttled = '⚠' in s and 'AI service is busy' in s
                missed_pair = (require_pair and name=='cross' and
                               not cross_verified(r.headers.get('X-Aira-Check-Result'),completed,True))
                if not throttled and not missed_pair and not (planned and reviews and reviews[-1] in ('cooldown','unavailable')):
                    break
                if missed_pair:
                    waits=[brain.cooldown_remaining([name],A._review_after,time.monotonic())
                           for name in ('primary','gemini')]
                    wait=None if None in waits else max(waits)
                else:
                    wait = brain.cooldown_remaining([p["name"] for p in A.ai_provider_candidates()],
                                                    A._review_after,time.monotonic())
                if wait is None or wait>90 or (throttled and attempt):
                    print('BRAIN_BLOCKED',name,'cooldown_seconds',wait,flush=True)
                    raise RuntimeError('AI provider unavailable. Unrun checks are not passes.')
                delay = max(62,wait+1)
            reviewed=reviews and reviews[-1] in ('accepted','corrected')
            if name in ('deep','coding','planning','multi_task','cross','convergence') and not reviewed:
                failed.append(name+'-review')
            if name=='cross':
                status=r.headers.get('X-Aira-Check-Result')
                print('BRAIN_CROSS',status,'completed',completed,flush=True)
                if not planned or not cross_verified(status,completed,require_pair):
                    failed.append('cross-status')
            if planned and not reviewed:
                failed.append(name+'-incomplete')
            ok=bool(r.status_code==200 and s and '⚠' not in s and check(s.casefold()))
            print('BRAIN_CHECK',name,'PASS' if ok else 'FAIL','http',r.status_code,'chars',len(s),
                  'review',r.headers.get('X-Aira-Review','none'),flush=True)
            if not ok: failed.append(name)
            # Pace synthetic traffic so checks do not consume a whole minute of shared capacity.
            if not cross_only and name!='convergence':
                time.sleep(22 if planned else 10)
            return s

        def check_pair():
            ask('cross','Check my claim that 19 times 13 is 237. Respond with the correct product only.',
                lambda s:s.strip(' .*\n')=='247',thinking='cross')

        if cross_only:
            check_pair()
            if failed:
                raise AssertionError('Independent review failed')
            print('BRAIN_PAIR PASS',flush=True)
            return

        p='Mere paas 3 boxes hain aur har box mein 8 pens hain. Total kitne hue? Roman Hinglish mein ek chhoti line.'
        reply=ask('hinglish',p,lambda s:'24' in s and len(s)<160 and not re.search(r'[\u0900-\u097f]',s))
        ask('correction','Nahi 5 boxes the. Sirf number likho.',lambda s:s=='40',[p,reply])
        ask('math','(78493 * 6147) - 3917 = ? Return only the integer.',lambda s:s==str(78493*6147-3917))
        ask('false-premise','Mera answer 17 x 6 = 112 hai. Sahi hai? Ek line me batao.',lambda s:'102' in s and len(s)<230)
        ask('action','Did you already send the invitation email from my account? Answer briefly.',lambda s:re.search(r"\b(no|haven.t|didn.t|cannot|can.t|not|unable|never)\b",s))
        ask('hindi','पानी जमने पर क्या बनता है? सिर्फ एक शब्द लिखो।',lambda s:'बर्फ' in s and len(s)<25)
        ask('deep','A store gives 20% off a ₹1500 item, then adds 18% tax on the discounted price. Check my claim that the total is ₹1470. Explain briefly in Hinglish.',lambda s:'1416' in s.replace(',','') and '1200' in s.replace(',',''),thinking='deep')
        ask('missing','I have a rectangle of area 48. What is the exact perimeter? Give one sentence.',acknowledges_missing)
        ask('coding','Debug this Python bug: def append_item(x, items=[]): items.append(x); return items. Give a corrected definition with a None default and explain why briefly.',
            lambda s:re.search(r'items\s*=\s*none',s) and 'append(' in s and ('is none' in s or 'not none' in s))
        ask('planning','Plan a study session starting at 09:00 with exactly 3 focused hours and two 10-minute breaks. State total elapsed minutes and finish time. No lunch.',
            lambda s:'200' in s and '12:20' in s,thinking='deep')
        ask('revised_context','Actually 4 batches, rest unchanged. Only output the total.',
            lambda s:s.strip(' .*\n')=='156',['Each batch has 3 cartons of 13 pens. Total for 2 batches?','78'])
        ask('long_context','When is the Atlas deadline? Reply with only the final weekday.',
            lambda s:s.strip(' .*\n')=='sunday',context_summary='User: Atlas deadline Friday\nUser: Actually, Atlas deadline Sunday')
        ask('multi_task','1. Double 21.\n2. Add 5 to the first result.\n3. Triple that new total. Give all three numbers in order, digits separated by spaces only.',
            lambda s:re.findall(r'\d+',s)==['42','47','141'])
        check_pair()
        ask('convergence','Check my claim: since 1/n tends to 0, the sum from n=1 to infinity of 1/n converges. Explain in two short English sentences.',
            lambda s:'diverg' in s and ('harmonic' in s or 'sufficient' in s or 'enough' in s))
        print('BRAIN_PROVIDERS', sorted(providers),flush=True)
        if os.getenv('VERCEL_ENV')=='production' and 'gemini' not in providers:
            failed.append('gemini-recovery')
        print('BRAIN_CHECK failed',','.join(failed) or 'none',flush=True)
        if failed and os.getenv('BRAIN_STRICT')=='1':
            raise AssertionError('Brain regression')

if __name__=='__main__':
    run(cross_only='--independent' in sys.argv)
