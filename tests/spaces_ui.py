import os, tempfile, logging, threading, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from unittest.mock import patch
from werkzeug.serving import make_server
from playwright.sync_api import sync_playwright, expect

def run(folder):
    os.environ.update(ELEVENLABS_API_KEY='local-fixture',DB_PATH=folder+'/ui.db',TURSO_DATABASE_URL='',PASSWORD_LOGIN='1',GOOGLE_CLIENT_ID='',RESEND_API_KEY='',TURNSTILE_SECRET_KEY='',TURNSTILE_SITE_KEY='')
    import app as A
    logging.getLogger("werkzeug").disabled=True
    calls=[]
    def reply(messages,*args,**kwargs):
        calls.append(messages)
        yield 'Study costs fell [1].'
    with patch.object(A,'ai_provider_candidates',return_value=[{'name':'primary'}]),patch.object(A,'stream_ai',side_effect=reply),sync_playwright() as pw:
        server=make_server('127.0.0.1',0,A.app,threaded=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url=f'http://127.0.0.1:{server.server_port}'
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        t=b.new_page(viewport={'width':1440,'height':900})
        t.set_default_timeout(4200)
        errors=[]
        t.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
        t.on('pageerror',lambda e:errors.append(str(e)))
        t.on('response',lambda r: print(r.status,r.url) if r.status>=400 else None)
        t.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url+'/') else r.fulfill(status=200,body=''))
        assert t.request.post(url+'/api/signup',data={'email':'space@example.org','password':'Demo123456!'}).ok
        def click(text):
            t.get_by_role('button',name=text,exact=True).first.click()
        def new(kind,name):
            t.locator('.quick').get_by_text(kind,exact=True).click()
            t.fill('dialog input',name)
            t.click('dialog .primary')
            t.wait_for_selector('.editor')
        def saved():
            t.get_by_text('Saved',exact=True).first.wait_for()
        try:
            t.goto(url+'/spaces')
            t.wait_for_selector('.quick')
            t.screenshot(path=folder+'/home.png')
            with patch('space_integrations.requests.post') as transcribe:
                transcribe.return_value.status_code=200
                transcribe.return_value.json.return_value={'text':'Audio received'}
                click('Check connections')
                click('Record test')
                t.wait_for_selector('dialog [title="Finish recording"]')
                t.wait_for_timeout(700)
                click('Stop recording')
                t.wait_for_selector('dialog audio:visible')
                t.locator('dialog audio').evaluate('(a)=>a.play()')
                transcribe.assert_not_called()
                click('Transcribe with ElevenLabs')
                t.get_by_text('ElevenLabs heard “Audio received”').wait_for()
                click('Close')
                assert not t.input_value('main textarea')
                t.once('dialog',lambda d:d.accept())
                t.locator('main [aria-label="Voice input"]').click()
                t.wait_for_selector('main [title="Finish recording"]')
                t.wait_for_timeout(500)
                t.locator('main [title="Finish recording"]').click()
                expect(t.locator('main textarea')).to_have_value('Audio received')
                assert len(transcribe.call_args.kwargs['files']['file'][1])>100
                t.fill('main textarea','')
            def command(text):
                t.fill('main textarea',text)
                t.press('main textarea','Enter')
                t.wait_for_selector('dialog[open]')
            command('Create a new page named Launch brief')
            assert t.input_value('dialog input')=='Launch brief'
            click('Cancel')
            command('Create a weekly report on expenses')
            assert t.locator('dialog select').nth(1).input_value()=='Weekly'
            assert t.locator('dialog select').first.input_value()=='Report'
            click('Cancel')
            t.fill('main textarea','')
            new('Page','Science notes')
            t.fill('.paper','The original note')
            saved()
            t.fill('.paper','My private study costs fell')
            saved()
            click('Comments')
            t.fill('aside input','How much?')
            t.click('aside form button')
            t.get_by_text('How much?',exact=True).wait_for()
            click('Versions')
            t.get_by_text('The original note').wait_for()
            click('Back to files')
            new('Sheet','Sales')
            t.fill('[aria-label=A1]','6')
            t.fill('[aria-label=A2]','7')
            t.fill('[aria-label=B1]','=A1+A2')
            t.press('[aria-label=B1]','Tab')
            assert t.input_value('[aria-label=B1]')=='13'
            saved()
            click('Back to files')
            new('Slides','Lecture')
            click('Slide')
            t.fill('.slide input','Opening slide')
            saved()
            click('Back to files')
            new('Canvas','Map')
            t.once('dialog',lambda d:d.accept('Test'))
            click('Mind map')
            saved()
            click('Back to files')
            t.fill('main textarea','Summarize @Science notes')
            t.click('main .send')
            t.get_by_text('Study costs fell [1].',exact=True).wait_for()
            assert 'private study' in str(calls)
            t.reload()
            t.wait_for_selector('.quick')
            t.screenshot(path=folder+'/after.png')
            t.set_viewport_size({'width':375,'height':805})
            assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
            click('Toggle navigation')
            click('New space')
            t.fill('dialog input[placeholder="Space name"]','Second')
            t.click('dialog .primary')
            t.locator('h1').get_by_text('Second').wait_for()
            assert not t.locator('main').get_by_text('Science notes').count()
            t.screenshot(path=folder+'/mobile.png')
            # Two independent cookies. Exercise automatic update and membership revocation.
            sid=t.url.split('space=')[1]
            api=url+'/api/spaces/'+sid
            other=b.new_page()
            other.on('pageerror',lambda e:errors.append(str(e)))
            other.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url+'/') else r.fulfill(status=200,body=''))
            email='second@example.org'
            assert other.request.post(url+'/api/signup',data={'email':email,'password':'Demo123456!'}).ok
            assert other.request.get(api).status==404
            rev=t.request.get(api).json()['space']['rev']
            assert t.request.post(api,data=dict(op='settings',rev=rev,name='Second',privacy='Invite only')).ok
            assert t.request.post(api,data=dict(op='member',email=email,role='Editor')).ok
            other.goto(t.url)
            other.wait_for_selector('.quick')
            k=t.request.post(api,data=dict(op='create',kind='Page',name='Shared draft',body='Original')).json()['id']
            other.locator('main').get_by_text('Shared draft',exact=True).click(timeout=12000)
            other.fill('.paper','Collaborative text')
            other.get_by_text('Saved',exact=True).first.wait_for()
            assert 'Collaborative text' in t.request.get(api).json()['space']['items'][k]['body']
            other.fill('.paper','New collaborative text')
            assert t.request.post(api,data=dict(op='save',rev=2,id=k,body='Collaborative text!')).ok
            expect(other.locator('.paper')).to_have_text('New collaborative text!',timeout=6000)
            assert 'New collaborative text!' in t.request.get(api).json()['space']['items'][k]['body']
            uid=other.request.get(url+'/api/spaces').json()['me']
            assert t.request.post(api,data=dict(op='remove',id=uid)).ok
            assert other.request.get(api).status==404
            other.wait_for_url(url+'/spaces',timeout=12000)
            other.wait_for_selector('.quick')
            assert not other.locator('.paper').count()
            other.close()
            assert not errors,[e[:150] for e in errors]
            print('Space flow passed')
        except Exception:
            print([e[:150] for e in errors],t.locator('body').inner_text()[:750])
            t.screenshot(path=folder+'/error.png')
            raise
        finally:
            b.close()
            server.shutdown()

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
