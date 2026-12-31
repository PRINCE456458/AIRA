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
            with A.db() as c:
                c.execute("UPDATE users SET role_id=2")
            assert t.request.put(url+"/api/chats/"+str(width).zfill(16),
               data={"title":"Saved notes","messages":[{"role":"user","content":"Review the launch"}]}).ok
            assert t.request.post(url+"/api/projects",data={"name":"Launch"}).ok
            if width==375:
                old=dict(pinned=["image","library","apps"],hidden=["team","business","plugins","maps","builder","reminders"],recent=["dot"])
                assert t.request.put(url+"/api/more/rail",data={"value":old}).ok
            t.goto(url+"/chat")
            def sidebar():
                if width<900 and not t.locator("#shell.side-open").count():
                    t.click("#sideBtn")
            sidebar()
            t.wait_for_selector("#railHistory button")
            assert t.locator("#railMain a").all_text_contents()==["DOT","Spaces","Business","Agents","Plugins"]
            assert t.locator("#railMain a").evaluate_all("links=>links.map(a=>a.getAttribute('href'))")==["#/dot","/spaces","/tracker","#/agents","#/plugins"]
            for path in ("/spaces","/tracker"):
                assert t.request.get(url+path).ok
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
            sidebar()
            t.click("#railMore")
            t.keyboard.press("ArrowDown")
            assert t.evaluate("document.activeElement.hash")=="#/library"
            t.keyboard.press("Escape")
            assert not t.is_visible("#railPopup")
            for view in ["image","library","apps","research","codelab","gpts","tasks","canvas","study","shopping","agents","files","dot","personalization","settings"]:
                sidebar()
                if view not in ("dot","agents"):
                    t.click("#railMore")
                    box=t.locator("#railPopup").bounding_box()
                    assert box["x"]>=0 and box["x"]+box["width"]<=width+1
                    assert t.locator("#railExtra a").all_text_contents()==["Images","Library","Apps","Deep research","Codex","Explore GPTs","Tasks","Canvas","Study and learn","Shopping research","Files","Sites","Scheduled","Maps","Personalization","Settings"]
                    if view=="research":
                        t.wait_for_timeout(240)
                        t.screenshot(path=f"/tmp/nav{width}.png")
                t.click(f'#sidebar a[href="#/{view}"]')
                t.wait_for_selector("#view-"+view)
                assert not t.locator(".aira-module-error:visible").count(),view
                assert not t.is_visible("#railPopup")
                if view=="dot":
                    t.wait_for_selector(".dotVoice input[type=text]")
                    t.wait_for_timeout(300)
                    t.screenshot(path=f"/tmp/restored{width}.png")
                    bounds=t.locator("#view-dot").bounding_box()
                    assert bounds["width"]==width and bounds["height"]==820,bounds
                    assert t.locator(".dotVoice form").bounding_box()["y"]>700
                    t.click(".dotBack")
                    t.wait_for_selector("#view-chat")
                if view=="codelab":
                    t.get_by_text("Preview ready",exact=True).first.wait_for()
                if view=="personalization":
                    t.fill("#view-personalization input[placeholder=Nickname]","P & Q")
                    with t.expect_response(lambda r:r.url.endswith("/more/profile") and r.request.method=="PUT") as result:
                        t.get_by_text("Save preferences",exact=True).last.click()
                    assert result.value.ok
                if view=="canvas":
                    t.fill("#view-canvas .moreSplit textarea","**My draft**")
                    t.wait_for_selector(".morePreview strong")
                    with t.expect_response(lambda r:r.url.endswith("/more/canvas") and r.request.method=="PUT") as result:
                        t.locator("#view-canvas").get_by_text("Save draft",exact=True).click()
                    assert result.value.ok
                print(width,view,flush=True)
            t.go_back()
            t.wait_for_selector("#view-personalization input[placeholder=Nickname]")
            assert t.input_value("#view-personalization input[placeholder=Nickname]")=="P & Q"
            t.go_forward()
            t.wait_for_selector("#view-settings")
            sidebar()
            t.click("#railMore")
            t.click("#railCustomize")
            with t.expect_response(lambda r:r.url.endswith("/more/rail") and r.request.method=="PUT" and "maps" in r.request.post_data_json["value"]["pinned"]) as result:
                t.locator("#railPrefs label").filter(has_text="Maps").click()
            assert result.value.ok
            t.keyboard.press("Escape")
            t.reload()
            sidebar()
            t.wait_for_selector('#railMain a[href="#/maps"]')
            t.click('#railMain a[href="#/maps"]')
            t.wait_for_selector("#view-maps")
            if width==1280:
                t.click("#themeToggle")
                t.click("#railMore")
                t.wait_for_timeout(600)
                t.screenshot(path="/tmp/more-dark.png")
                print("Dark heading",t.locator("#viewTitle").evaluate("e=>getComputedStyle(e).color"),flush=True)
                t.click("#railMore")
                assert not t.is_visible("#railPopup")
                t.click("#collapseBtn")
                t.click("#railMore")
                t.mouse.click(820,55)
                assert not t.is_visible("#railPopup")
                t.click("#collapseBtn")
                t.drag_and_drop("#railMain a[href='/tracker']","#railMain a[href='#/dot']")
                assert t.locator("#railMain a").first.text_content()=="Business"
            print("errors",errors)
            assert not errors
            t.close()
        b.close()
    server.shutdown()

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
