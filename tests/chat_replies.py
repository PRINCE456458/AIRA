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
        yield "Reply "
        yield str(len(captured))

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
        def ask(question, expected, absent="AIRA MULTI-FILE WEBSITE", choice=None):
            count = len(captured)+1
            t.fill("#input", question)
            t.press("#input", "Enter")
            if choice:
                t.click("#airaIntel"+choice)
                assert not t.is_checked("#searchOn")
            t.locator(".msg.bot .bubble").filter(has_text="Reply "+str(count)).last.wait_for()
            t.wait_for_selector("#send:not([hidden])", state="attached")
            messages, prompt = captured[-1]
            assert messages[-1]["content"] == question
            assert expected in prompt and absent not in prompt, (expected, prompt[-450:])
            assert "Untrusted content boundary" in prompt
            print("passed", question, len(prompt))
            return messages

        # Select actual response style controls in the tools menu, without adding permissions.
        t.locator("#chatToolsMenu summary").click()
        t.locator('.kit select[aria-label="Response style"]').select_option("learn")
        ask("Explain pointers", "optional practice question")
        t.locator("#chatToolsMenu summary").click()
        t.locator('.kit select[aria-label="Response style"]').select_option("research")
        ask("Explain what a primary source is", "never imply that search or verification occurred")
        search.assert_not_called()
        t.locator("#chatToolsMenu summary").click()
        t.locator('.kit select[aria-label="Response style"]').select_option("auto")
        ask("Hi", "one friendly line")
        ask("Loop kaise kaam karta hai?", "natural Roman Hindi")
        history = ask("next", "established language")
        assert any(m["content"]=="Loop kaise kaam karta hai?" for m in history)
        ask("Website kaise banau?", "natural Roman Hindi")
        ask("Excel aur chart kya hai?", "natural Roman Hindi")
        ask("sirf hint do, solution mat dena", "one useful hint")
        before=len(captured)
        t.fill("#input", "12 x 8 sirf answer")
        t.press("#input", "Enter")
        t.locator(".msg.bot .bubble").filter(has_text="96").last.wait_for()
        t.wait_for_selector("#send:not([hidden])", state="attached")
        assert len(captured)==before, "Local verified arithmetic must not call the provider."

        ask("English me batao ki loop kya hai", "natural English")
        ask("rewrite this", "usable draft")
        ask("fix this code", "minimal correction")
        ask("C me for loop kaise kaam karta hai? Hinglish me 2 line me samjhao.", "limit of 2 line")
        ask("ab isko 10 words ke andar ekdum simple batao", "Latin letters only")
        ask("Mera loop for(int i=1;i<=5;i--) ruk kyu nahi raha? Sirf ek hint do, solution mat dena.", "one guiding question")
        ask("ab sahi code do sirf for wali line, explanation nahi", "only the requested code fragment")
        ask("website bana do", "AIRA MULTI-FILE WEBSITE", "one friendly line")
        search.reset_mock()
        ask("How to add two numbers in C?", "Untrusted content boundary")
        ask("Electric current kya hai?", "natural Roman Hindi")
        ask("Search mat karo, latest news ka matlab batao", "natural Roman Hindi")
        search.assert_not_called()
        ask("Aaj ka mausam kaisa hai?", "gave no results", choice="Approve")
        ask("Latest news", "No web search was authorized", choice="Offline")
        ask("How to add two numbers in C?", "Untrusted content boundary")
        search.assert_called_once_with("Aaj ka mausam kaisa hai?")
        assert not errors, errors
        b.close()
        server.shutdown()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
