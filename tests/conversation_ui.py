"""Exercise actual chat UI, router and streamed responses with a local provider double."""
import logging
import os
from pathlib import Path
import sys
import tempfile
import threading
from unittest.mock import patch

from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def run(folder):
    os.environ.update(DB_PATH=folder+"/chat.db", TURSO_DATABASE_URL="", RESEND_API_KEY="",
                      PASSWORD_LOGIN="1", PER_MINUTE="30", GOOGLE_CLIENT_ID="", TURNSTILE_SITE_KEY="", TURNSTILE_SECRET_KEY="")
    import app as A
    assert not A.CFG.turso_url and A.CFG.db_path == folder+"/chat.db"
    logging.getLogger("werkzeug").disabled = True
    release=threading.Event()
    captured = []
    errors = []

    def provider(messages, system, *args, **kwargs):
        captured.append((messages, system))
        yield "Answer "+str(len(captured))+" ready."
        if messages[-1]["content"]=="wait for queue":
            release.wait(4)
        yield " More text. $x^2$\n\n```python\nprint(42)\n```"
    with patch.object(A, "ai_provider_candidates", return_value=[{"name":"primary","model":"local"}]), \
         patch.object(A, "stream_ai", side_effect=provider), \
         patch.object(A, "search_available", return_value=True), patch.object(A, "web_search", return_value=[]) as search, \
         sync_playwright() as pw:
        server = make_server("127.0.0.1", 0, A.app, threaded=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}"
        b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--disable-gpu"])
        t = b.new_page(viewport={"width":390, "height":820})
        t.set_default_timeout(6000)
        t.on("pageerror", lambda e: errors.append(str(e)))
        t.on("console", lambda m: errors.append(m.text) if m.type=="error" else None)
        t.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url+"/") else r.fulfill(status=200,body=""))
        assert t.request.post(url+"/api/signup", data={"email":"replies@example.org","password":"Browser123!"}).ok
        t.goto(url+"/chat")
        t.wait_for_selector("#input")

        t.locator("#chatProvider option").nth(1).wait_for(state="attached")
        t.wait_for_selector("#chatLibrary",state="attached")
        t.select_option('#chatProvider','primary')
        t.set_input_files('#docFileInput',[dict(name=k+'.txt', mimeType="text/plain", buffer=k.encode()) for k in ('mangoes','cherries')])
        def ask(q,expected):
            t.fill('#input',q)
            cid=t.evaluate('AiraApp.state.currentChatId')
            with t.expect_response(lambda r:r.url.endswith('/api/chats/'+cid) and r.request.method=='PUT') as saved:
                t.press('#input','Enter')
            assert saved.value.ok
            assert len(captured)==expected
            assert all(k in captured[-1][1] for k in ('mangoes','cherries'))
        ask("Compare both files",1)
        ask("Which do you prefer?",2)
        t.locator(".msg.bot math").first.wait_for(state="attached")
        t.locator(".msg.bot .hljs-number").first.wait_for()
        t.click(".regenerate-message:visible")
        t.locator(".turnVersions").first.click()
        t.locator(".turnVersions").last.click()
        assert "Answer 3" in t.locator(".msg.bot .bubble").last.inner_text()
        t.locator(".turnVersions").first.click()
        assert 'Answer 2' in t.locator('.msg.bot .bubble').last.inner_text()
        t.click('#talkMenu')
        t.get_by_text('Chat library',exact=True).last.click()
        d=t.locator('#conversationDialog')
        d.get_by_text('Favorite',exact=True).click()
        d.get_by_text("Unfavorite",exact=True).wait_for()
        d.get_by_text("Archive",exact=True).last.click()
        t.wait_for_selector("#welcome")
        t.click('#talkMenu')
        d.get_by_text("Chat library",exact=True).click()
        d.get_by_text("Archive",exact=True).first.click()
        d.get_by_text("Restore",exact=True).click()
        d.get_by_text("Active",exact=True).click()
        t.on("dialog",lambda x:x.accept())
        d.get_by_text("Share",exact=True).click()
        d.locator(".reviewTurn input").first.uncheck()
        d.get_by_text("Create 7-day link").click()
        share_url=t.locator("#conversationDialog input[readonly]").input_value()
        public=t.request.get(share_url).text()
        assert "Answer 2" in public and "mangoes.txt" not in public
        d.get_by_text("Revoke link",exact=True).click()
        t.wait_for_selector("#conversationDialog",state="hidden")
        assert t.request.get(share_url).status==404
        for w in (375,1280):
            t.set_viewport_size({"width":w,"height":820})
            assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
            t.press("#input","/")
            d.get_by_text("Brainstorm",exact=True).click()
            assert "Brainstorm" in t.input_value("#input")
            t.fill("#input","")
        t.press("#input","@")
        d.get_by_text("mangoes.txt",exact=True).click()
        t.wait_for_selector("#docAttachLabel")
        t.fill("#input","wait for queue")
        t.press("#input","Enter")
        t.wait_for_selector(".talkElapsed")
        t.fill("#input","next question")
        t.press("#input","Enter")
        t.wait_for_selector("#queuedTurn",timeout=2500)
        release.set()
        t.locator(".msg.bot .bubble").get_by_text("Answer 5",exact=False).first.wait_for()
        assert captured[-1][0][-1]["content"]=="next question"
        assert "mangoes" in captured[-1][1] and "cherries" not in captured[-1][1]
        t.wait_for_selector("#queuedTurn",state="hidden")
        t.wait_for_selector(".talkElapsed",state="hidden")
        with t.expect_download() as event:
            t.locator(".msg.bot .dl").last.click()
        assert event.value.suggested_filename=="aira-code.py"
        t.click("#talkMenu")
        d.get_by_text("Stop referencing files").click()
        t.fill("#input","a draft saved locally")
        t.reload()
        t.wait_for_selector("#input")
        assert t.input_value("#input")=="a draft saved locally"
        assert not errors,errors
        print("Conversation UI passed")
        b.close()
        server.shutdown()

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
