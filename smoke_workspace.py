"""Run with Playwright Chromium and a disposable local database."""

import os, tempfile, threading, logging
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server


def run(folder):
    os.environ.update(
        DB_PATH=folder + "/smoke.db",
        TURSO_DATABASE_URL="",
        RESEND_API_KEY="",
        STRIPE_SECRET_KEY="",
        PASSWORD_LOGIN="1",
        GOOGLE_CLIENT_ID="",
        TURNSTILE_SITE_KEY="",
        TURNSTILE_SECRET_KEY="",
    )
    import app as A

    assert not A.CFG.turso_url and A.CFG.db_path == folder + "/smoke.db"
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    srv = make_server("127.0.0.1", 0, A.app, threaded=True)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = "http://127.0.0.1:" + str(srv.server_port)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--disable-gpu"])
        t = browser.new_page()
        t.set_default_timeout(4000)
        errors = []
        t.on(
            "console",
            lambda m: errors.append((m.text, m.location.get("url"))) if m.type == "error" else None,
        )
        t.on("pageerror", lambda e: errors.append(str(e)))
        t.on("response", lambda r: print("HTTP", r.status, r.url) if r.status >= 400 else None)
        t.on("dialog", lambda d: d.accept())
        t.route(
            "**/*",
            lambda r: (
                r.continue_() if r.request.url.startswith(url + "/") else r.fulfill(status=200, body="")
            ),
        )
        click, fill = t.click, t.fill
        email = "prince+test@example.org"
        password = "TestPassword123!"
        try:
            t.goto(url + "/login")
            click("#passwordForm button[type=submit]")
            t.wait_for_selector("#passwordEmailError")
            fill("#passwordEmail", "user@bad")
            click("#passwordForm button[type=submit]")
            t.wait_for_selector("#passwordEmailError")
            click("#signupTab")
            fill("#signupEmail", email)
            fill("#signupPassword", password)
            fill("#signupConfirm", password)
            click("#signupForm button[type=submit]")
            click('#railMain a[href="/tracker"]')
            t.wait_for_selector("#org")
            fill("#org", "Studio")
            fill("#size", "4")
            click("#next")
            click("#back")
            assert t.input_value("#org") == "Studio"
            click("#next")
            click("#next")
            fill("#use", "Product launches")
            click("#next")
            t.wait_for_selector("dialog", state="hidden")
            assert t.locator("#new").count() == 0
            click('nav a[href="#settings"]')
            name = "Zoë O’Neil & <李>"
            fill("#display", name)
            click("#saveName")
            t.get_by_text("Profile saved").wait_for()
            click("#logout")
            t.wait_for_url("**/login")
            with A.db() as c:
                assert c.execute("SELECT name,email,role_id FROM users").fetchone() == (name, email, 1)
                c.execute("UPDATE users SET role_id=2")
            fill("#passwordEmail", email)
            fill("#password", password)
            click("#passwordForm button[type=submit]")
            click('#railMain a[href="/tracker"]')
            click("#new")
            fill("#name", "Release plan")
            click("#saveProject")
            click("#first")
            fill("#taskTitle", "Check invoices")
            click("#createTask")
            click("[data-task]")
            fill("#comment", "Ready for QA")
            click("#send")
            t.get_by_text("Ready for QA").wait_for()
            click("#return")
            click("#close")
            assert t.locator("#metrics strong").all_text_contents() == ["1", "1", "1", "0"]
            click("#design")
            fill("#designName", "Launch")
            click('[data-new="Header"]')
            fill(".block textarea", "Welcome")
            click('[data-new="Text block"]')
            t.locator(".block textarea").last.fill("Launch notes")
            t.locator(".block").last.drag_to(t.locator(".block").first)
            assert t.locator(".block textarea").first.input_value() == "Launch notes"
            click("#mobile")
            assert t.locator("iframe").bounding_box()["width"] <= 360
            click("#desktop")
            assert t.locator("iframe").bounding_box()["width"] > 360
            click("#store")
            t.get_by_text("Template saved").wait_for()
            click("#advanced")
            fill("#raw", "<h1>HTML preview</h1>")
            t.frame_locator("iframe").get_by_text("HTML preview").wait_for()
            click("#close")
            click("#posts")
            click("#draft")
            fill("#title", "Release notes")
            fill("#body", "New UI")
            click("#submit")
            t.get_by_text("pending review").wait_for()
            click("#close")
            click('nav a[href="#reports"]')
            with t.expect_download() as event:
                click("#export")
            assert "Release plan" in event.value.path().read_text()
            t.set_viewport_size({"width": 360, "height": 740})
            click('nav a[href="#projects"]')
            click("[data-project]")
            assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
            click("#delete")
            t.get_by_text("No projects to show.").wait_for()
            with A.db() as c:
                for table in ("projects", "team_tasks", "task_comments"):
                    assert not c.execute("SELECT count(*) FROM " + table).fetchone()[0]
            print("Flow passed")
        finally:
            print(t.url, t.locator("body").inner_text()[-500:], errors)
            browser.close()
            srv.shutdown()
        assert not errors


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
