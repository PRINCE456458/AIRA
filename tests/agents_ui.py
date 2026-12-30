"""Run with Playwright and Chromium against a disposable local AIRA workspace."""
import os
import sys
import tempfile
import logging
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

def run(folder):
    os.environ.update(DB_PATH=folder+"/sidebar.db", TURSO_DATABASE_URL="", RESEND_API_KEY="",
                      PASSWORD_LOGIN="1", GOOGLE_CLIENT_ID="", TURNSTILE_SITE_KEY="", TURNSTILE_SECRET_KEY="")
    import app as A
    assert not A.CFG.turso_url and A.CFG.db_path == folder+"/sidebar.db"
    logging.getLogger("werkzeug").disabled=True
    server=make_server("127.0.0.1",0,A.app,threaded=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        for width in (1280,375):
            t=b.new_page(viewport=dict(width=width,height=820))
            t.set_default_timeout(4500)
            errors=[]
            t.on("pageerror",lambda e:(print("JS error",e,flush=True),errors.append(str(e))))
            t.on("console",lambda m:(print(m.location,flush=True),errors.append(m.text)) if m.type=="error" else None)
            t.route("**/*",lambda r:r.continue_() if r.request.url.startswith(url+"/") else r.fulfill(status=200,body=""))
            assert t.request.post(url+"/api/signup",data={"email":f"nav{width}@example.org","password":"Browser123!"}).ok
            A.features.ai_text=lambda *args,**kwargs:('Browser test deliverable',None)
            t.goto(url+'/agents')
            h=t.locator('.daHub')
            h.get_by_text('Research Agent',exact=True).first.wait_for()
            t.screenshot(path=f'/tmp/da{width}.png')
            print(width,h.evaluate('e=>[e.scrollWidth,e.clientWidth]'),flush=True)
            def click(label):
                h.get_by_role('button',name=label,exact=True).first.click()
            click('+ Create agent')
            h.get_by_placeholder('Agent name').fill('My editor')
            h.get_by_placeholder('Instructions',exact=True).fill('Write a memo')
            t.reload()
            click('Recover draft')
            assert h.get_by_placeholder('Agent name').input_value()=='My editor'
            click('Save agent')
            h.get_by_text('My editor',exact=True).wait_for()
            t.reload()
            h.get_by_placeholder('Give this agent a task…').fill('Review the project')
            click('Run agent')
            h.get_by_text('Browser test deliverable',exact=True).first.wait_for(timeout=8500)
            with t.expect_download() as dl:
                click('PDF')
            assert dl.value.path().read_bytes().startswith(b'%PDF')
            click('Activity')
            click('completed ›')
            h.get_by_text('Browser test deliverable',exact=True).first.wait_for()
            t.go_back()
            h.get_by_text('completed ›',exact=True).wait_for()
            assert not errors,errors
            # Use the real UI and server approval endpoint with a synthetic web response.
            # No public request is sent. The worker must wait for a scoped approval.
            web_calls = []
            A.web_search = lambda query: (web_calls.append(query) or [dict(title='Test evidence',url='https://example.org/report',body='Fixture source')])
            A.features.ai_text = lambda *args,**kwargs: ('Browser test deliverable',None)
            result = t.request.post(url+'/api/agents/t0/start',data={'rev':1,'goal':'Local approval test'})
            assert result.ok, result.text()
            rid=result.json()['id']
            t.goto(url+'/agents/runs/'+rid+'#/agents')
            h.get_by_text('Approval needed',exact=True).wait_for()
            assert not web_calls, web_calls
            click('Approve')
            h.get_by_text('Browser test deliverable',exact=True).first.wait_for(timeout=10000)
            assert web_calls == ['Local approval test'], web_calls
            assert not errors,errors
            t.close()
        b.close()
with tempfile.TemporaryDirectory() as folder:run(folder)
