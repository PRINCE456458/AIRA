(() => {
  "use strict";
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const voice = window.speechSynthesis;
  const supported = !!(Recognition && window.isSecureContext);
  let endPrevious;
  window.mountDotCall = root => {
    endPrevious?.();
    const panel=document.createElement("section");
    panel.className="dotVoice";
    panel.innerHTML=`
      <div class="dotFace" aria-hidden="true"><i></i></div>
      <div class="dotBody">
        <h3>Chat with DOT</h3>
        <p>Type a message or start a call. DOT replies here and speaks during calls.</p>
        <div class="dotButtons">
          <button type="button" data-do="start">Call DOT</button>
          <button type="button" data-do="end" hidden>End call</button>
          <time hidden>00:00</time>
          <button type="button" data-do="sound">Voice off</button>
          <button type="button" data-do="mic" hidden>Mute mic</button>
        </div>
        <details class="dotSettings"><summary>Voice settings &amp; mic test</summary>
          <div class="dotButtons">
            <select aria-label="Voice language"><option value="en-IN">English · India</option><option value="hi-IN">हिन्दी</option><option value="en-US">English · US</option></select>
            <select aria-label="Voice provider" class="dotProvider"><option value="browser">Browser voice</option><option value="cloud">ElevenLabs</option></select>
            <select aria-label="Playback speed" class="dotSpeed"><option value="0.85">0.85×</option><option value="1" selected>1×</option><option value="1.2">1.2×</option></select>
            <button type="button" data-do="test">Test mic</button>
          </div>
          <audio hidden controls class="dotSample"></audio>
        </details>
        <small class="dotHint" role="status"></small>
        <small class="dotPlayback" role="status" hidden></small>
      </div>
      <div class="dotRoom">
        <div class="dotLog" role="log" aria-label="Dot conversation"></div>
        <div class="dotStatus" role="status"></div>
        <form><input maxlength="1500" required autocomplete="off" placeholder="Message DOT…" aria-label="Message DOT"><button>Send</button></form>
        <div class="dotButtons">
          <button type="button" data-do="skip">Interrupt</button>
          <button type="button" data-do="save">Save transcript</button>
          <button type="button" data-do="clear">Clear chat</button>
          <button type="button" data-do="workspace">DOT workspace ↗</button>
          <button type="button" data-do="memory">Private memory</button>
        </div>
        <small>Temporary chat · Leaving DOT clears this conversation. Save a transcript to keep it. Saved memories are separate.</small>
      </div>`;
    root.append(panel);
    const q=s=>panel.querySelector(s),btn=name=>q('[data-do="'+name+'"]');
    const status=q(".dotStatus"),log=q(".dotLog"),form=q("form"),input=q("input"),lang=q("select");
    let talking=false,open=true,mic=false,sound=false,recognizer,utterance,controller,timer,history=[];
    const owner=window.AiraApp.state.user;
    const current=()=>open && root.contains(panel) && !root.hidden && window.AiraApp.state.user===owner;
    const provider=q(".dotProvider"),speed=q(".dotSpeed"),hint=q(".dotHint"),sample=q(".dotSample");
    let clock,started,cloud,player,stream,recorder,recordTimer,recordVersion=0;
    let restartTimer,idle=0;
    const tip="Your browser may process speech online. AIRA receives the transcript.";
    const settings=q(".dotSettings");
    function updateProvider(){
      provider.hidden=!(owner && window.AiraApp.state.features.dotVoice);
      if(provider.hidden)provider.value="browser";
      btn("sound").disabled=!voice&&provider.value!=="cloud";
      if(btn("test").textContent==="Cancel test"||!sample.hidden)return;
      hint.textContent=provider.value==="cloud"?"Dot replies will be sent to ElevenLabs to generate speech. API usage applies.":tip;
    }
    updateProvider();
    document.addEventListener("aira:update",updateProvider);
    provider.onchange=updateProvider;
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
      link.href=URL.createObjectURL(new Blob([[...log.children].map(p=>p.firstChild.textContent+" — "+p.dataset.text).join("\n\n")],{type:"text/plain;charset=utf-8"}));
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
      btn("start").disabled=!supported||!!controller;
      btn("test").disabled=!!controller||!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
      form.querySelector("button").disabled=!!controller;
    }
    function stopMic(){
      clearTimeout(restartTimer);
      const r=recognizer;recognizer=null;
      if(r)try{r.abort()}catch{}
    }
    function stopAudio(){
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
      btn("end").hidden=btn("mic").hidden=q("time").hidden=!active;
      btn("workspace").hidden=btn("memory").hidden=btn("test").hidden=active;
      lang.disabled=provider.disabled=active;
      if(supported)q(".dotBody p").textContent=active?
        "Speak or type. Interrupt a reply to take your turn.":"Type a message or start a call. DOT replies here and speaks during calls.";
      q("h3").textContent=active?"On a call with DOT":"Chat with DOT";
    }
    function hangUp(){
      clearInterval(clock);stopTurn();
      mic=sound=false;callMode(false);
      paint("Call ended. Continue typing below.");
    }
    function end(){
      open=false;hangUp();clearTest();history=[];
      input.value="";log.replaceChildren();paint("");
    }
    function resumeAfterSilence(){
      stopMic();
      if(!current()||!talking||!mic||document.hidden)return;
      if(++idle>3){mic=false;paint("Listening paused. Enable the mic to continue.");return}
      paint("Waiting for you…");
      restartTimer=setTimeout(listen,450);
    }
    function listen(){
      if(!current()||!talking||document.hidden||controller||utterance||cloud||player||recognizer)return;
      if(!mic)return paint("Mic off · Type a message or enable your microphone.");
      try{
        const r=new Recognition();recognizer=r;
        r.lang=lang.value;r.continuous=false;r.interimResults=true;
        r.onresult=e=>{
          if(!current()||recognizer!==r)return;
          const text=e.results[e.resultIndex||0]?.[0]?.transcript?.trim();
          if(e.results[e.resultIndex||0].isFinal===false){
            status.textContent="Listening… "+(text||"");return;
          }
          if(text)send(text,true);
        };
        r.onerror=e=>{
          if(recognizer!==r)return;
          if(e.error==="no-speech")return resumeAfterSilence();
          mic=false;stopMic();
          paint(e.error==="not-allowed"?"Microphone blocked. Allow access in browser settings or type below.":"Could not hear you. Enable the mic to retry or type below.");
        };
        r.onend=()=>{
          if(recognizer!==r)return;
          recognizer=null;resumeAfterSilence();
        };
        r.start();paint("Listening…");
      }catch{mic=false;stopMic();paint("Microphone unavailable. Type below.")}
    }
    function ready(){
      if(!current())return;
      if(talking)listen();else paint("");
    }
    const playback=q(".dotPlayback");
    function audioStatus(label){
      playback.hidden=!label;
      playback.textContent=label;
    }
    async function say(text){
      if(!sound)return ready();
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
      provider.value="browser";hint.textContent="ElevenLabs unavailable. Using browser voice for this call.";
      browserSay(text);
    }
    function browserSay(text){
      if(!sound)return ready();
      try{
        const u=new SpeechSynthesisUtterance(text.replace(/[*#_`]/g,""));
        utterance=u;u.lang=lang.value;u.rate=Number(speed.value);
        u.onend=()=>{if(utterance===u){utterance=null;audioStatus("Last reply · Browser voice");ready()}};
        u.onerror=()=>{if(utterance===u){utterance=null;sound=mic=false;paint("Voice unavailable. Read the reply below.")}};
        paint("Dot is speaking…");voice.speak(u);
      }catch{utterance=null;sound=mic=false;paint("Voice unavailable. Read the reply below.")}
    }
    function line(name,text){
      const p=document.createElement("div"),b=document.createElement("b"),body=document.createElement("div");
      b.textContent=name;p.className="dotTurn";p.dataset.text=text;body.textContent=text;
      p.classList.add(name==="You"?"dotUser":"dotReply");
      p.append(b,body);log.append(p);log.scrollTop=log.scrollHeight;
      return body;
    }
    async function send(text,spoken=false){
      if(!current()||controller||!text)return;
      audioStatus("");idle=0;stopMic();stopAudio();
      if(!sample.hidden||recorder||btn("test").textContent==="Cancel test"){clearTest();updateProvider()}
      if(!spoken)input.value="";
      if(window.DotMemory.matches(text)){
        mic=false;paint("Private controls · Microphone paused");
        await window.DotMemory.open(text,history.filter(m=>m.role==="user").at(-1)?.content||"");
        return;
      }
      const search=!!(AiraApp.state.features.search && window.airaSuggestSearch?.(text)
        && confirm("Send this question to web search? Cancel to answer without live sources."));
      line("You",text);
      const c=new AbortController();controller=c;
      timer=setTimeout(()=>c.abort(),120000);
      const messages=[...history.slice(-16),{role:"user",content:text}];
      let body,reply="";
      try{
        paint(search?"Web search requested…":"Dot is thinking…");
        const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},
          signal:c.signal,body:JSON.stringify({messages,temporary:true,mode:"dot",search,
            dot_voice:talking,voice_language:lang.value,answer_size:talking?"short":"auto"})});
        if(!response.ok)throw Error((await response.json()).error||"Chat unavailable");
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
        if(!reply||reply.startsWith("⚠"))throw Error(reply||"No reply received.");
        clearTimeout(timer);controller=null;
        history=[...messages,{role:"assistant",content:reply}];
        body ||= line("DOT",reply);
        if(!talking || search){
          body.innerHTML=AiraApp.formatReply(reply);body.querySelectorAll(".prev").forEach(b=>b.remove());window.dotDiagrams?.(body);window.AiraRich?.(body);
        }
        if(log.scrollHeight-log.scrollTop-log.clientHeight<120)log.scrollTop=log.scrollHeight;
        say(reply.split("\n\nSources:")[0]);
      }catch(e){
        if(controller!==c)return;
        clearTimeout(timer);controller=null;mic=false;
        if(!input.value)input.value=text;
        paint(c.signal.aborted?"Timed out. Try again.":e.message);
      }
    }
    function start(){
      if(!current()||talking||controller||!supported)return;
      stopAudio();clearTest();updateProvider();settings.open=false;
      audioStatus("");idle=0;callMode(true);
      started=Date.now();q("time").textContent="00:00";
      clock=setInterval(()=>{
        const seconds=Math.floor((Date.now()-started)/1000);
        q("time").textContent=[Math.floor(seconds/60),seconds%60].map(x=>String(x).padStart(2,"0")).join(":");
      },1000);
      sound=!!(voice||provider.value==="cloud");mic=true;
      listen();
    }
    if(!supported)q(".dotBody p").textContent="Voice input needs a compatible browser and HTTPS or localhost. Text chat is available.";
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
    btn("start").onclick=start;
    btn("clear").onclick=()=>{
      if(!confirm("Clear this temporary conversation?"))return;
      hangUp();audioStatus("");history=[];log.replaceChildren();input.value="";paint("");input.focus();
    };
    btn("mic").onclick=()=>{idle=0;mic=!mic;if(!mic)stopMic();paint(controller?"Dot is thinking…":utterance?"Dot is speaking…":"Mic off");listen()};
    btn("sound").onclick=()=>{sound=!sound;if(!sound)stopAudio();paint(controller?status.textContent:"");if(!controller&&!recognizer)ready()};
    btn("skip").onclick=()=>{stopTurn();ready()};
    btn("end").onclick=hangUp;
    form.onsubmit=e=>{e.preventDefault();send(input.value.trim())};
    const check=()=>{if(open&&!current())end()};
    const watch=new MutationObserver(check);watch.observe(root,{attributes:true,childList:true});
    const hide=()=>{
      if(!document.hidden)return;
      clearTest();
      if(!open)return;
      mic=sound=false;stopAudio();stopMic();
      paint(controller?status.textContent:talking?"Paused while away. Enable mic and voice to resume.":"");
    };
    const resumePage=()=>{if(root.contains(panel)&&!root.hidden&&window.AiraApp.state.user===owner)open=true};
    window.addEventListener("pageshow",resumePage);
    window.addEventListener("hashchange",check);window.addEventListener("pagehide",end);
    document.addEventListener("visibilitychange",hide);document.addEventListener("aira:update",check);
    endPrevious=()=>{
      window.removeEventListener("pageshow",resumePage);
      end();document.removeEventListener("aira:update",updateProvider);watch.disconnect();window.removeEventListener("hashchange",check);window.removeEventListener("pagehide",end);
      document.removeEventListener("visibilitychange",hide);document.removeEventListener("aira:update",check);
    };
  };
})();
