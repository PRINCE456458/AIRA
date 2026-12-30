(() => {
  "use strict";
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const voice = window.speechSynthesis;
  const supported = !!(Recognition && window.isSecureContext);
  const paths={
    back:"M20 12H4m7-7-7 7 7 7",right:"m9 6 6 6-6 6",plus:"M12 3v18M3 12h18",close:"m6 6 12 12M18 6 6 18",
    call:"M3 5l3-2q1-1 2 1l2 4q.5 1-1 2l-1 1q2 4 5 5l2-2q1-1 2 0l4 2q1 1 0 2l-2 3q-1 1-4 0Q5 17 3 8q-1-2 0-3Z",
    hang:"M2 14Q2 9 12 9t10 5v2h-5l-1-3q-4-1-8 0l-1 3H2Z",
    list:"M11 6h10M11 12h10m-10 6h10M3 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m0 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0m0 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
    dots:"M5 12h.1m6.9 0h.1m6.9 0h.1",mic:"M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 11v1a7 7 0 1 0 14 0v-1m-7 8v3",
    send:"M12 21V3m-8 8 8-8 8 8",down:"M12 3v18m-8-8 8 8 8-8",reply:"M20 6v5q0 3-3 3H4m5-5-5 5 5 5",
    smile:"M21 12a9 9 0 1 1-9-9M8 14q4 5 8 0M9 9v1m6-1v1m4-8v6m-3-3h6"
  };
  const glyph=id=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(id==="dots"?3.5:1.75)+'"><path d="'+paths[id]+'"/></svg>';
  const tool=(id,label,symbol,hidden=false)=>'<button type="button" data-do="'+id+'" title="'+label+'" aria-label="'+label+'" '+(hidden?"hidden":"")+'>'+glyph(symbol)+'</button>';
  let endPrevious;
  window.mountDotCall = root => {
    endPrevious?.();
    const panel=document.createElement("section");
    panel.className="dotVoice";
    panel.innerHTML=`
      <header class="dotHead">
        <a href="#/chat" title="Back to AIRA" aria-label="Back to AIRA" class="dotBack">${glyph("back")}</a>
        <button class="dotIdentity" data-do="identity" aria-label="DOT options">
          <span class="dotFace" aria-hidden="true"><i></i></span><span>Dot ${glyph("right")}</span>
        </button>
        <div class="dotTools">
          ${tool("more","More options","dots")}
          ${tool("start","Call DOT","call")}
          ${tool("end","End call","hang",true)}
          ${tool("plans","Schedule and chats","list")}
        </div>
        <div class="dotMenu" hidden>
          <button data-do="workspace">DOT workspace ↗</button>
          <button data-do="memory">Private memory</button>
          <button data-do="save" hidden>Save transcript</button>
          <button data-do="clear" hidden>Clear chat</button>
          <button data-do="theme">Switch theme</button>
          <button data-do="account">Log in</button>
          <button data-do="sound">Voice off</button>
          <button data-do="draft">Dictate a draft</button>
          <details class="dotSettings"><summary>Voice settings &amp; mic test</summary>
            <select aria-label="Voice language"><option value="en-IN">English · India</option><option value="hi-IN">हिन्दी</option><option value="en-US">English · US</option></select>
            <label class="dotCloudOption" hidden><input type="checkbox" class="dotCloudInput"> Send spoken turns to ElevenLabs for transcription. Uses API credits.</label>
            <select aria-label="Voice provider" class="dotProvider"><option value="browser">Browser voice</option><option value="cloud">ElevenLabs</option></select>
            <select aria-label="Playback speed" class="dotSpeed"><option value="0.85">0.85×</option><option value="1" selected>1×</option><option value="1.2">1.2×</option></select>
            <button data-do="test">Test mic</button>
            <button data-do="testvoice">Test speaker</button>
            <audio hidden controls class="dotSample"></audio>
            <small class="dotHint" role="status"></small>
          </details>
          <small>Temporary chat · Leaving DOT clears this conversation. Saved memories are separate.</small>
        </div>
        <div class="dotPlans" hidden></div>
      </header>
      <div class="dotFeed">
        <div class="dotWelcome">
          <h2>Hi, I’m Dot.</h2>
          <p>Send a message or tap the mic to talk.</p>
          <div><button>Plan my day</button><button>Help me study</button><button>Brainstorm ideas</button></div>
        </div>
        <div class="dotLog" role="log" aria-label="DOT conversation"></div>
      </div>
      <div class="dotFoot">
        ${tool("jump","Jump to latest","down",true)}
        <div class="dotInfo">
          <time hidden>00:00</time><span class="dotStatus" role="status"></span>
          <button data-do="speaker" hidden>Voice on</button>
          <button data-do="mic" hidden>Mute mic</button><button data-do="skip" hidden>Interrupt</button>
        </div>
        <button data-do="backup" hidden>Use ElevenLabs microphone</button>
        <button data-do="cloudRetry" hidden>Play via ElevenLabs</button>
        <button data-do="replay" hidden>Play reply</button>
        <small class="dotPlayback" role="status" hidden></small>
        <form>
          <div class="dotDraft" hidden><img hidden alt="Attached photo"><span></span>${tool("remove","Remove attachment or reply","close")}</div>
          ${tool("add","Attach a photo","plus")}
          <input type="text" maxlength="1500" autocomplete="off" placeholder="Send a message" aria-label="Message DOT">
          ${tool("dictate","Start hands-free call","mic")}
          <button type="submit" aria-label="Send" title="Send">${glyph("send")}</button>
        </form>
        <input type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Choose photo">
      </div>`;
    root.append(panel);
    const q=s=>panel.querySelector(s),btn=name=>q('[data-do="'+name+'"]');
    const status=q(".dotStatus"),log=q(".dotLog"),form=q("form"),input=q("input[type=text]"),lang=q("select");
    let talking=false,open=true,mic=false,sound=false,recognizer,utterance,controller,timer,history=[],chatMode=null,speakerTest=false;
    const owner=window.AiraApp.state.user;
    const current=()=>open && root.contains(panel) && !root.hidden && window.AiraApp.state.user===owner;
    const cloudInput=q(".dotCloudInput");
    const canCapture=()=>!!(owner&&window.dotCapture&&AiraApp.state.features.dotListen);
    let capture,partialTimer,voiceTimer,lastSpeech="",suspended=false,mutedByUser=false;
    const provider=q(".dotProvider"),speed=q(".dotSpeed"),hint=q(".dotHint"),sample=q(".dotSample");
    let clock,started,cloud,player,stream,recorder,recordTimer,recordVersion=0;
    let restartTimer,idle=0;
    const tip="Your browser may process speech online. AIRA receives the transcript.";
    const settings=q(".dotSettings");
    const menu=q(".dotMenu"),plans=q(".dotPlans"),feed=q(".dotFeed"),draft=q(".dotDraft"),file=q("input[type=file]");
    const submit=q('[type="submit"]');
    let image="",quote="",imageVersion=0,dictation;
    function showMenu(target){
      menu.hidden=target!==menu;plans.hidden=target!==plans;
      for(const id of ["identity","more","plans"])btn(id).setAttribute("aria-expanded",String(target===(id==="plans"?plans:menu)));
    }
    btn("identity").onclick=btn("more").onclick=()=>showMenu(menu.hidden?menu:null);
    btn("plans").onclick=()=>showMenu(plans.hidden?plans:null);
    btn("account").textContent=owner?"Account":"Log in";
    btn("account").onclick=()=>document.getElementById("accountBtn").click();
    btn("theme").onclick=()=>document.getElementById("themeToggle").click();
    panel.addEventListener("pointerdown",e=>{if(!e.target.closest(".dotHead"))showMenu(null)});
    panel.addEventListener("keydown",e=>{if(e.key==="Escape"){showMenu(null);input.focus()}});
    menu.addEventListener("click",e=>{if(e.target.closest("button:not([data-do=test])"))showMenu(null)});
    function updateDraft(){
      draft.hidden=!image&&!quote;
      const img=draft.querySelector("img");
      img.hidden=!image;if(image)img.src=image;else img.removeAttribute("src");
      draft.querySelector("span").textContent=quote?"Replying to DOT · "+quote:"Photo attached";
      submit.disabled=!!controller||(!image&&!input.value.trim());
    }
    function resetDraft(){
      imageVersion++;image=quote="";file.value="";updateDraft();
    }
    btn("remove").onclick=resetDraft;
    input.oninput=updateDraft;
    btn("add").onclick=()=>{
      if(!AiraApp.state.features.image){paint("Image analysis is not configured for this workspace.");return}
      file.click();
    };
    async function attach(blob){
      if(!blob||!current())return;
      if(!AiraApp.state.features.image)return paint("Image analysis is not configured for this workspace.");
      if(!/^image\/(jpeg|png|webp)$/.test(blob.type)||blob.size>12000000)return paint("Choose a JPG, PNG or WebP under 12 MB.");
      const version=++imageVersion;
      try{
        const bitmap=await createImageBitmap(blob);
        if(!current()||imageVersion!==version){bitmap.close();return}
        const canvas=document.createElement("canvas"),scale=Math.min(1,1440/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
        image=canvas.toDataURL("image/jpeg",.78);updateDraft();input.focus();
      }catch{if(imageVersion===version)paint("Could not read this image. Try another photo.")}
    }
    file.onchange=()=>attach(file.files[0]);
    input.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();attach(e.clipboardData.files[0])}};
    for(const b of panel.querySelectorAll(".dotWelcome button"))b.onclick=()=>{
      input.value=b.textContent+" ";updateDraft();input.focus();
    };
    const scrollDown=()=>{log.scrollTop=log.scrollHeight;btn("jump").hidden=true};
    let following=true;
    function trackPosition(){
      following=log.scrollHeight-log.scrollTop-log.clientHeight<90;
      btn("jump").hidden=following;
    }
    log.onscroll=trackPosition;
    const resize=new ResizeObserver(()=>{if(current()&&following)scrollDown();trackPosition()});
    resize.observe(log);
    function fitKeyboard(){
      const screen=window.visualViewport;
      if(!screen||!current()||screen.scale!==1)return;
      root.style.setProperty("--dot-height",screen.height+"px");
      root.style.setProperty("--dot-offset",screen.offsetTop+"px");
    }
    window.visualViewport?.addEventListener("resize",fitKeyboard);
    window.visualViewport?.addEventListener("scroll",fitKeyboard);
    requestAnimationFrame(fitKeyboard);
    btn("jump").onclick=scrollDown;
    function stopDictation(){
      const r=dictation;dictation=null;if(r)try{r.abort()}catch{}
      btn("draft").setAttribute("aria-pressed","false");
    }
    btn("draft").onclick=()=>{
      if(dictation){stopDictation();paint("");return}
      if(!supported)return paint("Dictation requires a browser with speech recognition.");
      stopAudio();clearTest();
      try{
        const r=dictation=new Recognition();r.lang=lang.value;
        r.onresult=e=>{
          if(!current()||dictation!==r)return;
          input.value=(input.value+" "+e.results[0][0].transcript).trim().slice(0,1500);
          stopDictation();updateDraft();paint("");input.focus();
        };
        r.onerror=()=>{if(dictation===r){stopDictation();paint("Dictation unavailable. Check microphone permission.")}};
        r.onend=()=>{if(dictation===r){stopDictation();paint("")}};
        r.start();btn("draft").setAttribute("aria-pressed","true");paint("Listening for your message…");
      }catch{stopDictation();paint("Microphone unavailable.")}
    };
    function updateProvider(){
      q(".dotCloudOption").hidden=!canCapture();
      btn("start").disabled=(!supported&&!canCapture())||!!controller;
      provider.hidden=!(owner && window.AiraApp.state.features.dotVoice);
      if(provider.hidden)provider.value="browser";
      btn("sound").disabled=!voice&&provider.value!=="cloud";
      btn("account").hidden=!!talking;
      if(btn("test").textContent==="Cancel test"||!sample.hidden)return;
      hint.textContent=provider.value==="cloud"?"Dot replies will be sent to ElevenLabs to generate speech. API usage applies.":tip;
    }
    updateProvider();
    document.addEventListener("aira:update",updateProvider);
    provider.onchange=updateProvider;
    window.AiraApp.config.then(result=>{
      if(!current())return;
      chatMode=result?.ok?result.data.chatMode||"configured":"unknown";
      if(chatMode==="offline") {
        q(".dotWelcome p").textContent="Chat API setup pending. Test your microphone and speaker in Voice settings.";
        paint("AI replies unavailable until the chat API is connected.");
      }
    }).catch(()=>{chatMode="unknown";});
    btn("testvoice").onclick=()=>{
      if(talking||controller)return;
      if(provider.value==="cloud"&&!confirm("Play a short synthetic ElevenLabs audio test? This uses API credits."))return;
      stopDictation();clearTest();stopMic();stopAudio();mic=false;sound=true;speakerTest=true;
      audioStatus("Speaker test · No AI answer generated");
      say(lang.value==="hi-IN"?"नमस्ते, यह डॉट का स्पीकर टेस्ट है।":"Hello, this is a DOT speaker test.");
    };
    function release(audio){
      if(!audio)return;
      audio.pause();
      if(audio.src.startsWith("blob:"))URL.revokeObjectURL(audio.src);
      audio.removeAttribute("src");
    }
    function clearTest(){
      recordVersion++;clearTimeout(recordTimer);
      if(recorder?.state==="recording")recorder.stop();
      stream?.getTracks().forEach(track=>track.stop());
      stream=recorder=null;release(sample);sample.hidden=true;
      btn("test").textContent="Test mic";
    }
    btn("test").onclick=async()=>{
      if(talking||controller)return;
      stopDictation();stopAudio();
      if(btn("test").textContent==="Cancel test"){clearTest();updateProvider();return}
      clearTest();
      const version=recordVersion;
      btn("test").textContent="Cancel test";
      hint.textContent="Allow microphone access for four seconds of local playback.";
      try{
        const inputStream=await navigator.mediaDevices.getUserMedia({audio:true});
        if(version!==recordVersion){inputStream.getTracks().forEach(track=>track.stop());return}
        stream=inputStream;
        const r=recorder=new MediaRecorder(stream),parts=[];
        r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
        r.onerror=()=>{if(version===recordVersion){clearTest();hint.textContent="Recording failed. Check your microphone."}};
        r.onstop=()=>{
          if(version!==recordVersion)return;
          stream.getTracks().forEach(track=>track.stop());stream=recorder=null;
          btn("test").textContent="Test mic";
          if(!parts.length){hint.textContent="No audio received. Try again.";return}
          sample.src=URL.createObjectURL(new Blob(parts,{type:r.mimeType}));
          sample.hidden=false;hint.textContent="Press play to hear your microphone test.";
        };
        r.start();hint.textContent="Speak now · Recording for 4 seconds…";
        recordTimer=setTimeout(()=>{if(r.state==="recording")r.stop()},4000);
      }catch(e){
        if(version!==recordVersion)return;
        clearTest();hint.textContent=e.name==="NotAllowedError"?"Mic access blocked. Allow it in your browser settings.":"No microphone available. Check your input device.";
      }
    };
    btn("test").disabled=!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    btn("save").onclick=()=>{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([[...log.querySelectorAll(".dotTurn")].map(p=>p.firstChild.textContent+" — "+p.dataset.text).join("\n\n")],{type:"text/plain;charset=utf-8"}));
      link.download="Dot-conversation.txt";link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
    speed.onchange=()=>{if(player)player.playbackRate=Number(speed.value)};
    function paint(text){
      panel.classList.toggle("active",!!(recognizer||utterance||player));
      status.textContent=text;
      btn("mic").textContent=mic?"Mute mic":"Enable mic";
      btn("sound").textContent=sound?"Voice on":"Voice off";
      btn("sound").title=sound?"Stop reading replies aloud":"Read each new reply aloud";
      btn("sound").setAttribute("aria-pressed",String(sound));
      btn("skip").disabled=!controller&&!utterance&&!cloud&&!player;
      btn("skip").hidden=btn("skip").disabled;
      btn("save").hidden=btn("clear").hidden=!log.childElementCount;
      btn("start").disabled=(!supported&&!canCapture())||!!controller;
      btn("speaker").textContent=sound?"Voice on":"Voice off";
      btn("speaker").setAttribute("aria-pressed",String(sound));
      btn("draft").disabled=!!controller||talking;
      btn("backup").hidden=!talking||!canCapture()||cloudInput.checked||mic||!!controller;
      btn("test").disabled=!!controller||!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
      btn("testvoice").disabled=!!controller||talking||(!voice&&provider.value!=="cloud");
      btn("dictate").disabled=!!controller;
      updateDraft();
    }
    function stopMic(){
      clearTimeout(restartTimer);clearTimeout(partialTimer);
      const active=capture;capture=null;active?.abort();
      const r=recognizer;recognizer=null;
      if(r)try{r.abort()}catch{}
    }
    function stopAudio(){
      clearTimeout(voiceTimer);
      const c=cloud;cloud=null;c?.abort();
      const a=player;player=null;release(a);
      if(utterance){utterance=null;voice.cancel()}
    }
    function stopTurn(){
      clearTimeout(timer);stopMic();stopAudio();
      const c=controller;controller=null;c?.abort();
    }
    function callMode(active){
      talking=active;
      btn("start").hidden=active;
      btn("end").hidden=btn("mic").hidden=q(".dotInfo time").hidden=!active;
      btn("workspace").hidden=btn("memory").hidden=btn("account").hidden=btn("test").hidden=active;
      lang.disabled=provider.disabled=cloudInput.disabled=active;
      btn("speaker").hidden=!active;
      q(".dotWelcome h2").textContent=active?"I’m listening":"Hi, I’m Dot.";
      q(".dotWelcome p").textContent=active?"Speak, then pause. I’ll answer aloud.":"Send a message or tap the mic to talk." ;
      if(active)input.blur();
      btn("dictate").hidden=active;
      panel.classList.toggle("calling",active);
    }
    function hangUp(){
      clearInterval(clock);stopTurn();
      suspended=false;mic=sound=false;callMode(false);
      cloudInput.checked=false;
      btn("replay").hidden=btn("cloudRetry").hidden=true;
      paint("Call ended. Continue typing below.");
    }
    function end(){
      open=false;stopDictation();hangUp();clearTest();history=[];resetDraft();showMenu(null);
      input.value="";log.replaceChildren();paint("");
    }
    function resumeAfterSilence(){
      stopMic();
      if(!current()||!talking||!mic||document.hidden)return;
      if(++idle>3){mic=false;paint("Listening paused. Enable the mic to continue.");return}
      paint("Waiting for you…");
      restartTimer=setTimeout(listen,450);
    }
    function chooseCloud(){
      if(!canCapture())return false;
      if(!confirm("Send your spoken turns to ElevenLabs for transcription during this call? This uses API credits."))return false;
      cloudInput.checked=true;
      return true;
    }
    btn("backup").onclick=()=>{if(chooseCloud()){mic=true;idle=0;listen()}};
    async function cloudListen(){
      const turn=capture=new AbortController();
      const timeout=setTimeout(()=>turn.abort(),60000);
      try{
        const text=await window.dotCapture({signal:turn.signal,status:msg=>{if(capture===turn)paint(msg)}});
        if(capture!==turn||!current()||document.hidden||!mic)return;
        capture=null;
        if(text)send(text,true);else resumeAfterSilence();
      }catch(e){
        if(capture!==turn)return;
        capture=null;mic=false;
        cloudInput.checked=false;
        paint(e.name==="NotAllowedError"?"Microphone blocked. Allow access in browser settings.":turn.signal.aborted?"Microphone timed out. Enable the mic to retry.":e.message);
      }finally{clearTimeout(timeout)}
    }
    function listen(){
      if(!current()||!talking||document.hidden||controller||utterance||cloud||player||recognizer||capture)return;
      if(!mic)return paint("Mic off · Type a message or enable your microphone.");
      if(cloudInput.checked&&canCapture())return cloudListen();
      if(!supported){mic=false;return paint("Enable ElevenLabs microphone to continue.")}
      try{
        const r=new Recognition();recognizer=r;
        let partial="";
        function finish(){
          if(recognizer===r&&current()&&mic&&partial&&!document.hidden)send(partial,true);
        }
        r.lang=lang.value;r.continuous=false;r.interimResults=true;
        r.onresult=e=>{
          if(!current()||recognizer!==r)return;
          clearTimeout(partialTimer);
          const parts=Array.from(e.results);
          partial=parts.map(item=>item[0]?.transcript||"").join(" ").trim();
          if(!partial)return;
          if(parts.some(item=>item.isFinal===false)){
            status.textContent="Listening… "+partial;
            partialTimer=setTimeout(finish,1600);
          }else finish();
        };
        r.onerror=e=>{
          if(recognizer!==r)return;
          if(e.error==="no-speech")return resumeAfterSilence();
          mic=false;stopMic();
          paint(e.error==="not-allowed"?"Microphone blocked. Allow access in browser settings or type below.":"Could not hear you. Enable the mic to retry or type below.");
        };
        r.onend=()=>{
          if(recognizer!==r)return;
          if(partial)return finish();
          recognizer=null;resumeAfterSilence();
        };
        r.start();paint("Listening…");
      }catch{mic=false;stopMic();paint("Microphone unavailable. Type below.")}
    }
    function ready(){
      if(!current())return;
      if(speakerTest){speakerTest=false;sound=false;paint("Speaker test finished.");return;}
      if(talking)listen();else paint("");
    }
    const playback=q(".dotPlayback");
    function audioStatus(label){
      playback.hidden=!label;
      playback.textContent=label;
    }
    function speechFailed(){
      clearTimeout(voiceTimer);
      speakerTest=false;sound=mic=false;
      btn("replay").hidden=!lastSpeech;
      btn("cloudRetry").hidden=!lastSpeech||provider.hidden||provider.value==="cloud";
      paint("Audio could not start. Tap Play reply to retry.");
    }
    btn("cloudRetry").onclick=()=>{
      if(provider.hidden||!confirm("Send DOT’s reply and subsequent replies in this call to ElevenLabs for speech? API usage applies."))return;
      provider.value="cloud";updateProvider();btn("replay").click();
    };
    btn("replay").onclick=()=>{
      if(!lastSpeech||controller)return;
      stopMic();stopAudio();sound=true;mic=talking;mutedByUser=false;
      say(lastSpeech);
    };
    async function say(text){
      lastSpeech=text;
      btn("replay").hidden=btn("cloudRetry").hidden=true;
      if(!sound||document.hidden)return ready();
      if(provider.value!=="cloud")return browserSay(text);
      if(text.length>700){
        hint.textContent="This reply exceeds 700 characters. Using browser voice.";
        return browserSay(text);
      }
      const c=new AbortController();cloud=c;paint("Preparing voice…");
      const deadline=setTimeout(()=>c.abort(),28000);
      try{
        const response=await fetch("/api/dot/speak",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({text}),signal:c.signal});
        if(!response.ok)throw Error();
        const data=await response.blob();
        if(!current()||cloud!==c)return;
        const a=player=new Audio(URL.createObjectURL(data));a.playbackRate=Number(speed.value);
        a.onended=()=>{if(player===a){stopAudio();audioStatus("Last reply · ElevenLabs playback complete");ready()}};
        a.onerror=()=>{if(player===a){stopAudio();fallback(text)}};
        await a.play();
        if(player===a)paint("Dot is speaking · ElevenLabs");
      }catch{if(current()&&cloud===c){stopAudio();fallback(text)}}
      finally{clearTimeout(deadline)}
    }
    function fallback(text){
      provider.value="browser";audioStatus("ElevenLabs unavailable. Using browser voice for this call.");
      browserSay(text);
    }
    function browserSay(text){
      if(!sound)return ready();
      try{
        if(!voice)throw Error();
        voice.resume?.();
        const u=new SpeechSynthesisUtterance(text.replace(/[*#_`]/g,""));
        utterance=u;u.lang=/[\u0900-\u097f]/.test(text)?"hi-IN":lang.value;u.rate=Number(speed.value);
        const voices=voice.getVoices?.()||[];
        const match=voices.find(v=>v.lang===u.lang)||voices.find(v=>v.lang?.split("-")[0]===u.lang.split("-")[0]);
        if(match)u.voice=match;
        u.onstart=()=>{if(utterance===u)clearTimeout(voiceTimer)};
        voiceTimer=setTimeout(()=>{
          if(utterance===u&&!voice.speaking){stopAudio();speechFailed()}
        },5000);
        u.onend=()=>{if(utterance===u){clearTimeout(voiceTimer);utterance=null;audioStatus("Last reply · Browser voice");ready()}};
        u.onerror=()=>{if(utterance===u){utterance=null;speechFailed()}};
        paint("Dot is speaking…");voice.speak(u);
      }catch{utterance=null;speechFailed()}
    }
    function line(name,text,photo){
      if(!log.childElementCount){
        const date=document.createElement("time");
        date.className="dotDate";date.textContent=new Date().toLocaleString(undefined,{weekday:"short",hour:"numeric",minute:"2-digit"});log.append(date);
      }
      const p=document.createElement("div"),b=document.createElement("b"),body=document.createElement("div");
      b.textContent=name;p.className="dotTurn";p.dataset.text=text;body.textContent=text;
      p.classList.add(name==="You"?"dotUser":"dotReply");
      p.append(b);
      if(photo){
        const img=document.createElement("img");img.src=photo;img.alt="Photo sent to DOT";p.append(img);
        img.onload=scrollDown;
      }
      p.append(body);log.append(p);scrollDown();
      return body;
    }
    function replyTools(body){
      const turn=body.parentElement,actions=document.createElement("aside");
      actions.className="dotReplyTools";
      actions.innerHTML=tool("like","React with a smile","smile")+tool("reply","Reply to DOT","reply");
      const like=actions.querySelector("[data-do=like]");
      like.onclick=()=>{
        const on=like.getAttribute("aria-pressed")!=="true";
        like.setAttribute("aria-pressed",String(on));like.innerHTML=on?"😊":glyph("smile");
      };
      actions.querySelector("[data-do=reply]").onclick=()=>{
        quote=turn.dataset.text.slice(0,320);updateDraft();input.focus();
      };
      turn.append(actions);
    }
    async function send(text,spoken=false){
      const photo=spoken?"":image,reference=spoken?"":quote;
      if(!text&&photo)text="Describe this image.";
      if(!current()||controller||!text)return;
      if(AiraApp.state.chatRequiresSignIn&&!AiraApp.state.user)return paint("Sign in to AIRA free to send DOT messages. Your draft is intact.");
      const requestOwner=AiraApp.state.user?String(AiraApp.state.accountId):"guest";
      if(speakerTest){speakerTest=false;sound=false;}
      stopDictation();audioStatus("");idle=0;stopMic();stopAudio();
      if(!sample.hidden||recorder||btn("test").textContent==="Cancel test"){clearTest();updateProvider()}
      lastSpeech="";btn("replay").hidden=btn("cloudRetry").hidden=true;
      if(!spoken){input.value="";resetDraft();if(!talking)input.focus({preventScroll:true})}
      if(!photo&&!reference&&window.DotMemory.matches(text)){
        mic=false;paint("Private controls · Microphone paused");
        await window.DotMemory.open(text,history.filter(m=>m.role==="user").at(-1)?.content||"");
        return;
      }
      const search=!!(AiraApp.state.features.search && window.airaSuggestSearch?.(text)
        && confirm("Send this question to web search? Cancel to answer without live sources."));
      line("You",text,photo);
      const c=new AbortController();controller=c;
      timer=setTimeout(()=>c.abort(),120000);
      const content=reference?"Regarding this earlier reply: "+reference+"\n\n"+text:text;
      const messages=[...history.slice(-16),{role:"user",content}];
      let body,reply="";
      try{
        paint(search?"Web search requested…":"Dot is thinking…");
        const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json","X-Aira-Owner":requestOwner},
          signal:c.signal,body:JSON.stringify({messages,image:photo||undefined,temporary:true,mode:"dot",search,
            dot_voice:talking,voice_language:lang.value,answer_size:talking?"short":"auto"})});
        if(!response.ok){if(response.status===401||response.status===409){mic=false;stopMic();void AiraApp.sessionIssue?.();}throw Error((await response.json()).error||"Chat unavailable");}
        const reader=response.body.getReader(),decoder=new TextDecoder();
        while(true){
          const {value,done}=await reader.read();
          if(!current()||controller!==c)return;
          reply+=decoder.decode(value,{stream:!done});
          if(done)break;
          if(!body){body=line("DOT","");paint("Receiving reply…")}
          const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<60;
          body.textContent=reply;body.parentNode.dataset.text=reply;
          if(bottom)log.scrollTop=log.scrollHeight;
        }
        reply=reply.trim();
        if(!reply||reply.startsWith("⚠")||reply.includes("⚠ The answer was cut off:"))throw Error(reply.startsWith("⚠")?reply:"No complete AI reply received. Please retry.");
        clearTimeout(timer);controller=null;
        history=[...messages,{role:"assistant",content:reply}];
        body ||= line("DOT",reply);
        const follow=log.scrollHeight-log.scrollTop-log.clientHeight<120;
        if(!talking || search){
          body.innerHTML=AiraApp.formatReply(reply);body.querySelectorAll(".prev").forEach(b=>b.remove());window.dotDiagrams?.(body);window.AiraRich?.(body);
        }
        replyTools(body);if(follow)scrollDown();
        say(reply.split("\n\nSources:")[0]);
      }catch(e){
        if(controller!==c)return;
        clearTimeout(timer);controller=null;mic=false;
        if(!spoken&&!input.value)input.value=text;
        if(!spoken&&!image&&!quote){image=photo;quote=reference}
        paint(c.signal.aborted?"Timed out. Try again.":e.message);
      }
    }
    function start(){
      if(!current()||talking||controller)return;
      if(AiraApp.state.chatRequiresSignIn&&!AiraApp.state.user)return paint("Sign in to AIRA free before starting a DOT call.");
      speakerTest=false;
      if(chatMode==="offline")return paint("AI replies unavailable. Connect the chat API; you can test your mic and speaker in Voice settings.");
      if(!supported&&!canCapture())return paint("Voice input unavailable. Sign in to check ElevenLabs or use a browser with speech recognition.");
      if(!supported&&!cloudInput.checked&&!chooseCloud())return;
      if(!voice&&provider.value!=="cloud")return paint("Enable a voice provider in DOT settings to call.");
      voice?.resume?.();suspended=mutedByUser=false;
      stopDictation();stopAudio();clearTest();updateProvider();settings.open=false;showMenu(null);
      audioStatus("");idle=0;callMode(true);
      started=Date.now();q(".dotInfo time").textContent="00:00";
      clock=setInterval(()=>{
        const seconds=Math.floor((Date.now()-started)/1000);
        q(".dotInfo time").textContent=[Math.floor(seconds/60),seconds%60].map(x=>String(x).padStart(2,"0")).join(":");
      },1000);
      sound=!!(voice||provider.value==="cloud");mic=true;
      listen();
    }
    if(!supported)q(".dotWelcome p").textContent="Voice input needs a compatible browser and HTTPS or localhost. Text chat is available.";
    paint("");
    btn("memory").onclick=()=>window.DotMemory.open("Show my memories");
    btn("workspace").onclick=()=>{
      if(AiraApp.state.busy)return alert("Stop the current answer first.");
      AiraApp.setMode("dot");location.hash="#/chat";AiraApp.showChat();
    };
    log.addEventListener("click",async e=>{
      const button=e.target.closest(".cbtn button");if(!button)return;
      const code=button.closest(".codeblock").querySelector("code").textContent;
      if(button.classList.contains("copy")){
        try{await navigator.clipboard.writeText(code);button.textContent="Copied"}catch{button.textContent="Copy unavailable"}
      }else if(button.classList.contains("dl")){
        const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([code],{type:"text/plain"}));a.download="dot-code.txt";a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),2000);
      }
    });
    btn("dictate").onclick=btn("start").onclick=start;
    showMenu(null);
    btn("clear").onclick=()=>{
      if(!confirm("Clear this temporary conversation?"))return;
      lastSpeech="";btn("replay").hidden=btn("cloudRetry").hidden=true;stopDictation();hangUp();audioStatus("");history=[];log.replaceChildren();input.value="";resetDraft();scrollDown();paint("");input.focus();
    };
    btn("mic").onclick=()=>{idle=0;mic=!mic;if(mic&&suspended){sound=!mutedByUser;suspended=false;voice?.resume?.()}if(!mic)stopMic();paint(controller?"Dot is thinking…":utterance?"Dot is speaking…":"Mic off");listen()};
    btn("speaker").onclick=btn("sound").onclick=()=>{sound=!sound;mutedByUser=!sound;if(!sound)stopAudio();paint(controller?status.textContent:"");if(!controller&&!recognizer)ready()};
    btn("skip").onclick=()=>{stopTurn();ready()};
    btn("end").onclick=hangUp;
    form.onsubmit=e=>{e.preventDefault();send(input.value.trim())};
    const check=()=>{if(open&&!current())end()};
    const watch=new MutationObserver(check);watch.observe(root,{attributes:true,childList:true});
    const hide=()=>{
      if(!document.hidden)return;
      clearTest();stopDictation();
      if(!open)return;
      suspended=talking;mic=sound=false;stopAudio();stopMic();
      paint(controller?status.textContent:talking?"Paused while away. Enable mic to resume.":"");
    };
    const resumePage=()=>{if(root.contains(panel)&&!root.hidden&&window.AiraApp.state.user===owner)open=true};
    window.addEventListener("pageshow",resumePage);
    window.addEventListener("hashchange",check);window.addEventListener("pagehide",end);
    document.addEventListener("visibilitychange",hide);document.addEventListener("aira:update",check);
    endPrevious=()=>{
      resize.disconnect();
      window.visualViewport?.removeEventListener("resize",fitKeyboard);
      window.visualViewport?.removeEventListener("scroll",fitKeyboard);
      window.removeEventListener("pageshow",resumePage);
      end();document.removeEventListener("aira:update",updateProvider);watch.disconnect();window.removeEventListener("hashchange",check);window.removeEventListener("pagehide",end);
      document.removeEventListener("visibilitychange",hide);document.removeEventListener("aira:update",check);
    };
  };
})();
