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
        if messages[-1]['content']=='Draw a diagram':
            yield '\n\n```diagram\nRead -> Think\nThink -> Write\nThink -> Test\n```'


    with patch.object(A, "ai_provider_candidates", return_value=[{"name":"primary"}]), \
         patch.object(A, "stream_ai", side_effect=provider), \
         patch.object(A, "search_available", return_value=True), patch.object(A, "web_search", return_value=[]) as search, \
         sync_playwright() as pw:
        server = make_server("127.0.0.1", 0, A.app, threaded=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}"
        import wave,math,struct
        wav_path=folder+"/test-mic.wav"
        with wave.open(wav_path,"wb") as w:
            w.setparams((1,2,44100,0,"NONE","NONE"))
            w.writeframes(b"".join(struct.pack("<h",int(12500*math.sin(i*0.05)) if i<44100 else 0) for i in range(132300)))
        b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--use-file-for-fake-audio-capture="+wav_path,"--disable-gpu","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
        t = b.new_page(viewport={"width":390, "height":820})
        t.set_default_timeout(6000)
        t.on("pageerror", lambda e: errors.append(str(e)))
        t.on("response",lambda r: print(r.url,r.status) if r.status>=400 else None)
        t.on("console", lambda m: errors.append(m.text) if m.type=="error" else None)
        t.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url+"/") else r.fulfill(status=200,body=""))
        t.add_init_script("""window.SpeechRecognition=class {
           start(){window.listening=this}
           abort(){window.listening=null}
        };
        Object.defineProperty(window,'speechSynthesis',{value:{
            speak(u){window.spoken=u},cancel(){window.spoken=null}
        }});
        window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
        """)
        t.goto(url+"/chat#/dot")
        def press(name):
            target=t.locator('#view-dot [data-do="'+name+'"]')
            if name in ("save","clear","workspace","sound","memory") and not target.is_visible():
                t.click('[data-do=more]')
            target.click()
        t.wait_for_selector(".dotVoice input[type=text]")
        assert not t.is_visible("[data-do=end]") and not t.is_visible("[data-do=jump]")
        assert not t.evaluate("!!window.listening")
        t.click("[data-do=more]")
        t.click(".dotSettings summary")
        press("testvoice")
        assert t.evaluate("!!window.spoken && !window.listening")
        assert "speaker test" in t.evaluate("window.spoken.text")
        t.evaluate("window.spoken.onend()")
        t.get_by_text("Speaker test finished.",exact=True).wait_for()
        assert not t.evaluate("!!window.listening")
        t.click("[data-do=more]")
        if not t.is_visible(".dotSettings [data-do=test]"): t.click(".dotSettings summary")
        press("test")
        t.wait_for_selector("audio.dotSample:visible",timeout=9000)
        duration=t.eval_on_selector("audio.dotSample","async a=>{await a.play();a.pause();return a.src}")
        assert duration.startswith("blob:")
        press("dictate")
        assert t.evaluate("!!window.listening")
        t.evaluate("window.listening.onresult({results:[Object.assign([{transcript:'How is'}],{isFinal:false})]})")
        assert "How is" in t.inner_text(".dotStatus") and not captured
        t.evaluate("window.listening.onresult({results:[[{transcript:'How is it going?'}]]})")
        t.get_by_text("Dot is speaking…",exact=True).wait_for()
        assert t.evaluate("!window.listening && !!window.spoken")
        assert "AIRA's voice assistant" in captured[0][1]
        t.screenshot(path="/tmp/dotduring.png")
        press("skip")
        assert t.evaluate("!!window.listening && !window.spoken")
        press("mic")
        assert not t.evaluate("!!window.listening")
        press("sound")
        t.fill(".dotVoice input[type=text]","Next question")
        t.press(".dotVoice input[type=text]","Enter")
        t.locator(".dotLog").get_by_text("Reply 2").wait_for()
        assert captured[1][0][0]['content']=='How is it going?'
        assert t.evaluate("document.querySelector('.dotVoice').scrollWidth<=document.querySelector('.dotVoice').clientWidth")
        with t.expect_download() as download:
            press("save")
        assert "Reply 2" in Path(download.value.path()).read_text()
        press("end")
        assert "Reply 2" in t.locator(".dotLog").inner_text()
        assert not t.evaluate("!!window.listening")
        t.fill(".dotVoice input[type=text]","Continue in text")
        t.press(".dotVoice input[type=text]","Enter")
        t.locator(".dotLog").get_by_text("Reply 3").wait_for()
        assert captured[2][0][-2]["content"]=="Reply 2"
        assert "No Markdown or tables" not in captured[2][1]
        t.once("dialog",lambda d:d.accept())
        press("clear")
        assert not t.locator(".dotLog").inner_text()
        press("start")
        t.evaluate("window.listening.onerror({error:'not-allowed'})")
        t.get_by_text("Microphone blocked.",exact=False).wait_for()
        press("mic")
        t.evaluate("location.hash='#/chat'")
        t.wait_for_selector("#view-dot",state="hidden")
        assert not t.evaluate("!!window.listening")
        assert not errors, errors
        assert t.request.post(url+"/api/signup",data={"email":"dotvoice@example.org","password":"Browser123!"}).ok
        with patch.object(A,"dot_voice_config",return_value=("test","ExampleVoice")):
            t.route("**/api/dot/speak",lambda r:r.fulfill(status=200,content_type="audio/mpeg",body="not an audio clip"))
            t.goto(url+"/chat")
            t.reload()
            t.evaluate("location.hash='#/dot'")
            t.click("[data-do=more]")
            t.click(".dotSettings summary")
            t.wait_for_selector(".dotProvider:visible")
            t.select_option(".dotProvider","cloud")
            press("start")
            t.evaluate("window.listening.onresult({results:[[{transcript:'Hello again'}]]})")
            t.get_by_text("ElevenLabs unavailable.",exact=False).wait_for()
            assert t.evaluate("!!window.spoken && !window.listening")
            t.evaluate("window.spoken.onend()")
            assert t.evaluate("!!window.listening")
            t.get_by_text("Last reply · Browser voice",exact=True).wait_for()
            press("end")
            assert not t.evaluate("!!window.listening")
            # Exercise actual Chromium audio decoding and completion with a local WAV fixture.
            import io, wave
            buf=io.BytesIO()
            with wave.open(buf,"wb") as audio:
                audio.setparams((1,2,8000,0,"NONE","NONE"))
                audio.writeframes(bytes(4000))
            t.unroute("**/api/dot/speak")
            t.route("**/api/dot/speak",lambda r:r.fulfill(status=200,content_type="audio/wav",body=buf.getvalue()))
            t.click("[data-do=more]")
            t.click(".dotSettings summary")
            t.select_option(".dotProvider","cloud")
            press("start")
            t.evaluate("window.listening.onresult({results:[[{transcript:'Test playback'}]]})")
            t.get_by_text("Last reply · ElevenLabs playback complete",exact=True).wait_for()
            assert t.evaluate("!!window.listening")
            press("end")
            assert not errors, errors
        t.click("[data-do=more]")
        t.click(".dotSettings summary")
        t.select_option(".dotProvider","browser")
        t.click(".dotSettings summary")
        before=len(captured)
        assert t.is_visible(".dotVoice input[type=text]")
        t.once("dialog",lambda d:d.accept())
        press("clear")
        def submit(value):
            t.fill(".dotVoice input[type=text]",value)
            t.press(".dotVoice input[type=text]","Enter")
        def close_memory():
            t.click(".dotMemory>button")
        submit("Remember this: I prefer short tutorials")
        t.click(".dotMemory section button")
        t.get_by_text("Note saved to your account.",exact=True).wait_for()
        close_memory()
        submit("What do you remember about me?")
        t.get_by_text("I prefer short tutorials",exact=True).wait_for()
        close_memory()
        submit("Forget this: I prefer short tutorials")
        t.once("dialog",lambda dialog:dialog.accept())
        t.click(".dotMemory section button")
        t.get_by_text("Removed 1 saved note(s).",exact=True).wait_for()
        close_memory()
        assert len(captured)==before
        assert "tutorials" not in t.inner_text(".dotLog")
        submit("Give me a comparison")
        t.locator(".dotLog").get_by_text("Reply "+str(before+1)).wait_for()
        assert "Your name is DOT" in captured[-1][1] and "No Markdown or tables" not in captured[-1][1]
        submit("Draw a diagram")
        t.wait_for_selector("svg.dotDiagram")
        assert t.locator("svg.dotDiagram rect").count()==4
        assert t.evaluate("document.querySelector('.dotVoice').scrollWidth<=document.querySelector('.dotVoice').clientWidth")
        press("start")
        t.evaluate("window.listening.onerror({error:'no-speech'})")
        t.get_by_text("Listening…",exact=True).wait_for()
        assert t.evaluate("!!window.listening")
        submit("Read this answer aloud")
        t.get_by_text("Dot is speaking…",exact=True).wait_for()
        assert t.evaluate("window.spoken.text.startsWith('Reply')")
        assert captured[-1][0][-3]["content"]=="Draw a diagram"
        assert "No Markdown or tables" in captured[-1][1]
        t.evaluate("window.spoken.onend()")
        t.get_by_text("Listening…",exact=True).wait_for()
        assert t.evaluate("!!window.listening")
        t.evaluate("window.listening.onresult({results:[[{transcript:'One more'}]]})")
        t.get_by_text("Dot is speaking…",exact=True).wait_for()
        assert captured[-1][0][-3]["content"]=="Read this answer aloud"
        assert t.evaluate("window.spoken.text")=="Reply "+str(len(captured))
        press("end")
        assert not t.evaluate("!!window.listening")
        press("sound")
        submit("Spoken text mode")
        t.get_by_text("Dot is speaking…",exact=True).wait_for()
        assert t.evaluate("window.spoken.text")=="Reply "+str(len(captured))
        assert not t.evaluate("!!window.listening")
        t.evaluate("window.spoken.onend()")
        press("workspace")
        t.wait_for_selector("#input")
        assert t.input_value("#mode")=="dot"
        t.fill("#input","Who are you?")
        t.press("#input","Enter")
        t.locator("#chat .msg.bot .bubble").last.wait_for()
        t.wait_for_selector("#send:not([hidden])",state="attached")
        assert "Your name is DOT" in captured[-1][1]
        assert not errors,errors
        # Check the full viewport, reply and reaction controls, scrolling and attachments.
        with patch.object(A.CFG,"vision_model","test-model"):
            t.set_viewport_size({"width":1488,"height":963})
            t.goto(url+"/chat#/dot")
            t.reload()
            t.wait_for_selector(".dotVoice form")
            t.route("**/api/chat",lambda r:r.fulfill(status=200,content_type="text/plain",body="Pehle dekhte hain ki screen kab black hoti hai.\n\n**F9** dabao aur Developer Console mein jo pehli red error line hai, uska screenshot bhejo. Phir hum us line se problem trace karenge."))
            def chat(question):
                t.fill(".dotVoice input[type=text]",question)
                with t.expect_request("**/api/chat") as sent:
                    t.press(".dotVoice input[type=text]","Enter")
                t.wait_for_selector(".dotReply:last-child .dotReplyTools")
                return sent.value.post_data_json
            chat("Join hone pe black screen ho ja rahi hai")
            t.click("[data-do=like]")
            assert t.get_attribute("[data-do=like]","aria-pressed")=="true"
            t.click("[data-do=reply]")
            assert "Regarding this earlier reply" in chat("Kaunsi line bheju?")["messages"][-1]["content"]
            t.locator(".dotVoice input[type=file]").set_input_files(dict(name="dot.png",mimeType="image/png",buffer=t.locator(".dotFace").screenshot()))
            t.wait_for_selector(".dotDraft img")
            assert chat("Ye raha screenshot")["image"].startswith("data:image/jpeg;base64,")
            t.screenshot(path="/tmp/dotwide.png")
            t.click("[data-do=more]")
            t.click("[data-do=theme]")
            t.wait_for_timeout(400)
            t.screenshot(path="/tmp/dotnight.png")
            t.set_viewport_size({"width":375,"height":760})
            t.wait_for_timeout(200)
            t.screenshot(path="/tmp/dotshort.png")
            assert t.locator(".dotLog").evaluate("el=>el.scrollHeight>el.clientHeight")
            t.locator(".dotLog").evaluate("el=>el.scrollTop=0")
            t.click("[data-do=jump]")
            assert t.locator(".dotLog").evaluate("el=>el.scrollHeight-el.clientHeight-el.scrollTop<3")
            t.click("[data-do=more]")
            t.click("[data-do=draft]")
            t.evaluate("window.listening.onresult({results:[[{transcript:'Check it'}]]})")
            assert t.input_value(".dotVoice input[type=text]")=="Check it"
            assert not errors,errors
        # Even a browser that only supplies an interim result must not require Send.
        t.fill(".dotVoice input[type=text]","")
        press("dictate")
        with t.expect_request("**/api/chat") as turn:
            t.evaluate("window.listening.onresult({results:[Object.assign([{transcript:'Bina type kiye'}],{isFinal:false})]})")
        assert turn.value.post_data_json["dot_voice"] is True
        assert turn.value.post_data_json["messages"][-1]["content"]=="Bina type kiye"
        t.get_by_text("Dot is speaking…",exact=True).wait_for()
        assert t.input_value(".dotVoice input[type=text]")==""
        t.evaluate("window.spoken.onerror()")
        press("replay")
        t.evaluate("window.spoken.onend()")
        assert t.evaluate("!!window.listening")
        press("end")
        # Drive the browser MediaRecorder and silence detector with a simulated audio device.
        with patch.dict(A.os.environ,ELEVENLABS_API_KEY="local-fixture"):
            t.reload()
            t.route("**/api/dot/listen",lambda r:r.fulfill(status=200,json={"text":"Voice test"}))
            press("dictate")
            t.evaluate("window.listening.onerror({error:'network'})")
            t.once("dialog",lambda d:d.accept())
            with t.expect_request("**/api/dot/listen",timeout=12000) as clip, t.expect_request("**/api/chat",timeout=13000) as turn:
                press("backup")
            assert len(clip.value.post_data_buffer)>500
            assert turn.value.post_data_json["messages"][-1]["content"]=="Voice test"
            t.get_by_text("Dot is speaking…",exact=True).wait_for()
            assert not t.input_value(".dotVoice input[type=text]")
            t.evaluate("window.spoken.onend()")
            t.get_by_text("Listening…",exact=True).wait_for()
            press("end")
            assert not errors,errors
        # Offline preview must never start microphone capture while answer generation is unavailable.
        with patch.object(A,"ai_provider_candidates",return_value=[]):
            t.reload()
            t.get_by_text("AI replies unavailable until the chat API is connected.",exact=True).wait_for()
            press("start")
            assert not t.evaluate("!!window.listening")
            t.get_by_text("AI replies unavailable. Connect the chat API; you can test your mic and speaker in Voice settings.",exact=True).wait_for()
        print("Dot call, memory, text mode, independent speaker test and offline guard passed")
        server.shutdown()
        b.close()

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(folder)
