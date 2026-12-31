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
    from unittest.mock import patch
    captured=[]
    def provider(messages,system,*args,**kw):
        captured.append(system)
        yield "Question | Answer"
    with patch.object(A,"ai_provider_candidates",return_value=[{"name":"primary","model":"local"}]), patch.object(A,"stream_ai",side_effect=provider), sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--disable-gpu"])
        t=b.new_page(viewport=dict(width=820,height=860))
        errors=[]
        t.on("pageerror",lambda e:errors.append(str(e)))
        t.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
        t.set_default_timeout(7000)
        t.route("**/*",lambda r:r.continue_() if r.request.url.startswith(url+"/") else r.fulfill(status=200,body=""))
        assert t.request.post(url+"/api/signup",data={"email":"more+test@example.org","password":"Browser123!"}).ok
        assert t.request.put(url+"/api/more/profile",data={"value":{"language":"Hinglish"}}).ok
        t.goto(url+"/chat#/gpts")
        t.locator(".explore-saved-manager summary").click()
        t.get_by_text("Create GPT",exact=True).click()
        t.fill('#view-gpts input[placeholder="Name"]',"Studio")
        t.fill("#view-gpts textarea","Review as a watercolor artist")
        t.fill('#view-gpts input[placeholder="Starter message"]',"Paint sky")
        t.get_by_text("Save assistant",exact=True).click()
        t.locator("#view-gpts .moreCards>.card").filter(has_text="Studio").get_by_text("Start chat").click()
        assert t.input_value("#input")=="Paint sky"
        t.press("#input","Enter")
        t.wait_for_selector(".msg.bot .bubble:not(:empty)")
        t.wait_for_function("!AiraApp.state.busy")
        assert "watercolor artist" in captured[-1] and "Hinglish" in captured[-1]
        print("Custom instructions reached chat",flush=True)
        def goto(name):
            t.evaluate("name=>location.hash='#/'+name",name)
            t.wait_for_selector("#view-"+name)
        goto("canvas")
        t.fill("#view-canvas textarea","Draft")
        t.fill("#view-canvas input[placeholder^='How']","Improve")
        t.get_by_text("Suggest edit",exact=True).click()
        t.locator("#view-canvas").get_by_text("Accept",exact=True).click()
        assert t.input_value("#view-canvas textarea")=="Question | Answer"
        t.get_by_text("Undo edit",exact=True).click()
        assert t.input_value("#view-canvas textarea")=="Draft"
        assert "watercolor artist" not in captured[-1]
        print("Canvas proposal and undo passed",flush=True)
        goto("study")
        t.fill("#view-study input[placeholder^='Topic']","Sunlight")
        t.locator("#view-study select").last.select_option("Flashcards")
        t.get_by_text("Start learning",exact=True).click()
        t.click("#view-study summary")
        assert t.is_visible("#view-study details p")
        print("Study flashcards passed",flush=True)
        goto("library")
        t.click("#view-library summary")
        t.fill("#view-library input[placeholder='Note title']","Note A")
        t.fill("#view-library textarea","My content")
        t.get_by_text("Save note",exact=True).click()
        t.click("#view-library .libitem")
        t.once("dialog",lambda d:d.accept("Renamed note"))
        t.locator("#view-library").get_by_text("Rename",exact=True).click()
        t.wait_for_selector('#view-library .libitem:has-text("Renamed note")')
        with t.expect_response(lambda r:r.url.endswith("/favorites") and r.request.method=="PUT") as r:
            t.get_by_text("Toggle favorite",exact=True).click()
        assert r.value.ok
        t.locator("#view-library").get_by_text("Favorites",exact=True).click()
        t.wait_for_selector("#view-library .libitem")
        print("Library save, rename, favorite passed",flush=True)
        source={"title":"Demo source","url":"https://example.org/demo","body":"Sample for a local test."}
        with patch.object(A,"search_available",return_value=True),patch.object(A,"web_search",return_value=[source]),patch.object(A.features,"ai_text",return_value=("Demo [1]",None)):
            goto("research")
            t.fill("#view-research textarea","Compare two products")
            t.fill("#view-research input[placeholder^='Optional domain']","example.org")
            t.click("#view-research button.primary")
            t.wait_for_selector("#view-research .sources a")
            with t.expect_download() as d:
                t.get_by_text("Download Markdown",exact=True).click()
            assert source["url"] in d.value.path().read_text()
            goto("shopping")
            t.fill("#view-shopping input[placeholder^='Product']","Camera")
            t.get_by_text("Compare products",exact=True).click()
            t.get_by_text("Save link",exact=True).click()
            t.wait_for_selector("#view-shopping button:has-text('Remove')")
            assert t.request.get(url+"/api/more/wishlist").json()["value"][0]["url"]==source["url"]
        print("Report export and wishlist passed",flush=True)
        assert not errors,errors
        b.close()
    server.shutdown()

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
