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
            t.on("pageerror",lambda e:errors.append(str(e)))
            t.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
            t.route("**/*",lambda r:r.continue_() if r.request.url.startswith(url+"/") else r.fulfill(status=200,body=""))
            assert t.request.post(url+"/api/signup",data={"email":f"nav{width}@example.org","password":"Browser123!"}).ok
            with A.db() as c:
                c.execute("UPDATE users SET role_id=2")
            assert t.request.put(url+"/api/chats/"+str(width).zfill(16),
               data={"title":"Saved notes","messages":[{"role":"user","content":"Review the launch"}]}).ok
            assert t.request.post(url+"/api/projects",data={"name":"Launch"}).ok
            t.goto(url+"/chat")
            def sidebar():
                if width<900 and not t.locator("#shell.side-open").count():
                    t.click("#sideBtn")
            sidebar()
            t.wait_for_selector("#railHistory button")
            assert t.locator("#railMain a").all_text_contents()==["Dot","Space","Plugins","Business"]
            t.wait_for_selector("#railProjects a")
            t.click("#railSearch")
            t.fill("#railFilter","missing")
            t.get_by_text("No matching chats",exact=True).wait_for()
            t.fill("#railFilter","notes")
            t.click("#railHistory button")
            t.get_by_text("Review the launch",exact=True).first.wait_for()
            sidebar()
            t.click("#newChat")
            assert not t.evaluate("window.AiraApp.state.hasMessages")
            for view in ["dot","team","plugins","image","builder","reminders","maps","agents","research","codelab"]:
                sidebar()
                if view not in ("dot","team","plugins"):
                    t.click("#railMore")
                    box=t.locator("#railPopup").bounding_box()
                    assert box["x"]>=0 and box["x"]+box["width"]<=width
                    assert t.locator("#railExtra a").all_text_contents()==["Images","Sites","Scheduled","Maps","Agents","Deep research","Codex"]
                if view=="team":
                    assert t.locator('#railMain a[href="/spaces"]').count()==1
                    t.evaluate("location.hash='#/team'")
                else:
                    t.click(f'#sidebar a[href="#/{view}"]')
                t.wait_for_selector("#view-"+view)
                assert not t.locator(".aira-module-error:visible").count(),view
                if view=="codelab":
                    t.get_by_text("Preview ready",exact=True).first.wait_for()
                if view=="plugins":
                    t.get_by_text("Manage skills",exact=True).click()
                    t.wait_for_selector("dialog.kit[open]")
                    t.keyboard.press("Escape")
                print(width,view,flush=True)
            sidebar()
            t.click("#railMore")
            t.click("#railCustomize")
            t.locator("#railPrefs label").filter(has_text="Maps").click()
            t.keyboard.press("Escape")
            t.reload()
            sidebar()
            t.wait_for_selector('#railMain a[href="#/maps"]')
            t.click('#railMain a[href="/tracker"]')
            t.wait_for_selector("#org")
            print("errors",errors)
            assert not errors
            t.close()
        b.close()
    server.shutdown()

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
