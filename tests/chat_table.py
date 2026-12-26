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
    captured = []
    errors = []

    def provider(messages, system, *args, **kwargs):
        captured.append((messages, system))
        yield "**7-day revision schedule – 3 focused hours each day**\n\n"
        yield "| Day | Time block (3 h) | Subject / Topic | Goal for the session | Quick break (5 min) |\n|---|---|---|---|---|\n"
        for day in range(1,8):
            yield f"| {day} | 3 x 60 min | Maths | Solve ten practice problems and check errors | Stretch |\n"

    with patch.object(A, "ai_provider_candidates", return_value=[{"name":"primary"}]), \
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
        t.fill("#input","Create a 7-day revision schedule for my exams with 3 focused hours per day")
        t.press("#input","Enter")
        t.wait_for_selector("#chat .bot .md-table")
        t.wait_for_selector("#chat .bot .kitActions")
        for width in (1440,1143,768,390,320):
            t.set_viewport_size({"width":width,"height":820})
            info=t.locator("#chat .bot").last.evaluate("""row=>{
                const box=e=>e.getBoundingClientRect(), table=row.querySelector("table"),
                    wrap=table.parentElement, bubble=row.querySelector(".bubble");
                return [row.clientWidth,bubble.clientWidth,wrap.clientWidth,table.clientWidth,
                  table.querySelector("th").clientWidth,row.scrollWidth,
                  [...row.children].map(e=>[e.className,e.clientWidth,e.clientHeight,Math.round(box(e).top-box(bubble).bottom)])]
            }""")
            row,bubble,wrap,table,day,scroll,children = info
            assert row == bubble and scroll <= row+1 and day >= 55, info
            assert all(item[3]>=0 for item in children[1:]), info
            assert next(item[1] for item in children if item[0]=="copyall") >= 75, info
            if width < 500:
                assert table > wrap, info
            print(width,info)
        assert not errors,errors
        b.close()
        server.shutdown()

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
