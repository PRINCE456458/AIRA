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
      <div class="dotBody"><h3>Talk to Dot</h3>
      <p>Talk hands-free or type. Your browser may process audio online. AIRA receives the transcript. Each turn uses one chat request.</p>
      <div class="dotButtons">
        <select aria-label="Voice language"><option value="en-IN">English · India</option><option value="hi-IN">हिन्दी</option><option value="en-US">English · US</option></select>
        <button type="button" data-do="start">Call Dot</button>
        <button type="button" data-do="type">Text chat</button>
      </div></div>
      <div class="dotRoom" hidden>
        <div class="dotStatus" role="status"></div>
        <div class="dotLog" role="log" aria-label="Dot conversation"></div>
        <form><input maxlength="1500" required placeholder="Message Dot…" aria-label="Message Dot"><button>Send</button></form>
        <div class="dotButtons">
          <button type="button" data-do="mic">Mute mic</button>
          <button type="button" data-do="sound">Voice on</button>
          <button type="button" data-do="skip">Interrupt</button>
          <button type="button" data-do="end">End call</button>
        </div>
        <small>Ending clears this conversation. Open Memory or Scheduled separately to manage saved items.</small>
      </div>`;
    root.append(panel);
    const q=s=>panel.querySelector(s),btn=name=>q('[data-do="'+name+'"]');
    const status=q(".dotStatus"),log=q(".dotLog"),room=q(".dotRoom"),form=q("form"),input=q("input"),lang=q("select");
    let open=false,mic=false,sound=false,recognizer,utterance,controller,timer,history=[];
    const owner=window.AiraApp.state.user;
    const current=()=>open && root.contains(panel) && !root.hidden && window.AiraApp.state.user===owner;
    function paint(text){
      panel.classList.toggle("active",!!(recognizer||utterance));
      status.textContent=text;
      btn("mic").textContent=mic?"Mute mic":"Enable mic";
      btn("sound").textContent=sound?"Voice on":"Voice off";
      btn("sound").setAttribute("aria-pressed",String(sound));
      btn("skip").disabled=!controller&&!utterance;
      form.querySelector("button").disabled=!!controller;
    }
    function stopMic(){
      const r=recognizer;recognizer=null;
      if(r)try{r.abort()}catch{}
    }
    function stopAudio(){
      if(utterance){utterance=null;voice.cancel()}
    }
    function stopTurn(){
      clearTimeout(timer);stopMic();stopAudio();
      const c=controller;controller=null;c?.abort();
    }
    function end(){
      open=mic=sound=false;stopTurn();history=[];
      room.hidden=true;input.value="";log.replaceChildren();
      btn("start").hidden=btn("type").hidden=lang.disabled=false;
      paint("");panel.classList.remove("active");
    }
    function listen(){
      if(!current()||controller||utterance||recognizer)return;
      if(!mic)return paint("Mic off · Type a message or enable your microphone.");
      try{
        const r=new Recognition();recognizer=r;
        r.lang=lang.value;r.continuous=false;r.interimResults=false;
        r.onresult=e=>{
          if(!current()||recognizer!==r)return;
          const text=e.results[e.resultIndex||0]?.[0]?.transcript?.trim();
          if(text)send(text);
        };
        r.onerror=e=>{
          if(recognizer!==r)return;
          mic=false;stopMic();
          paint(e.error==="not-allowed"?"Microphone blocked. Allow access in browser settings or type below.":"Could not hear you. Enable the mic to retry or type below.");
        };
        r.onend=()=>{
          if(recognizer!==r)return;
          recognizer=null;mic=false;paint("Listening paused. Enable the mic to continue.");
        };
        r.start();paint("Listening…");
      }catch{mic=false;stopMic();paint("Microphone unavailable. Type below.")}
    }
    function say(text){
      if(!sound)return listen();
      try{
        const u=new SpeechSynthesisUtterance(text.replace(/[*#_`]/g,""));
        utterance=u;u.lang=lang.value;
        u.onend=()=>{if(utterance===u){utterance=null;listen()}};
        u.onerror=()=>{if(utterance===u){utterance=null;sound=mic=false;paint("Voice unavailable. Read the reply below.")}};
        paint("Dot is speaking…");voice.speak(u);
      }catch{utterance=null;sound=mic=false;paint("Voice unavailable. Read the reply below.")}
    }
    function line(name,text){
      const p=document.createElement("p"),b=document.createElement("b");b.textContent=name;
      p.append(b,document.createTextNode(text));log.append(p);log.scrollTop=log.scrollHeight;
    }
    async function send(text){
      if(!current()||controller||!text)return;
      stopMic();stopAudio();input.value="";
      line("You",text);
      const c=new AbortController();controller=c;
      timer=setTimeout(()=>c.abort(),120000);
      paint("Dot is thinking…");
      const messages=[...history.slice(-16),{role:"user",content:text}];
      try{
        const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},
          signal:c.signal,body:JSON.stringify({messages,temporary:true,mode:"aira",search:false,
            dot_voice:true,voice_language:lang.value,answer_size:"short"})});
        if(!response.ok)throw Error((await response.json()).error||"Chat unavailable");
        const reply=(await response.text()).trim();
        if(!current()||controller!==c)return;
        if(!reply||reply.includes("⚠"))throw Error(reply||"No reply received.");
        clearTimeout(timer);controller=null;
        history=[...messages,{role:"assistant",content:reply}];
        line("Dot",reply);say(reply);
      }catch(e){
        if(controller!==c)return;
        clearTimeout(timer);controller=null;mic=false;
        input.value=text;paint(c.signal.aborted?"Timed out. Try again.":e.message);
      }
    }
    function start(talk){
      open=true;room.hidden=false;
      btn("start").hidden=btn("type").hidden=lang.disabled=true;
      sound=!!(talk&&voice);mic=!!(talk&&supported);
      listen();if(!mic)input.focus();
    }
    if(!supported){
      btn("start").disabled=btn("mic").disabled=true;
      q(".dotBody p").textContent="Voice input needs a compatible browser and HTTPS or localhost. Text chat is available.";
    }
    btn("sound").disabled=!voice;
    btn("start").onclick=()=>start(true);
    btn("type").onclick=()=>start(false);
    btn("mic").onclick=()=>{mic=!mic;if(!mic)stopMic();paint(controller?"Dot is thinking…":utterance?"Dot is speaking…":"Mic off");listen()};
    btn("sound").onclick=()=>{sound=!sound;if(!sound)stopAudio();paint(status.textContent);listen()};
    btn("skip").onclick=()=>{stopTurn();listen()};
    btn("end").onclick=end;
    form.onsubmit=e=>{e.preventDefault();send(input.value.trim())};
    const check=()=>{if(open&&!current())end()};
    const watch=new MutationObserver(check);watch.observe(root,{attributes:true,childList:true});
    const hide=()=>{if(document.hidden&&open){mic=false;stopTurn();paint("Paused while away. Enable the mic to resume.")}};
    window.addEventListener("hashchange",end);window.addEventListener("pagehide",end);
    document.addEventListener("visibilitychange",hide);document.addEventListener("aira:update",check);
    endPrevious=()=>{
      end();watch.disconnect();window.removeEventListener("hashchange",end);window.removeEventListener("pagehide",end);
      document.removeEventListener("visibilitychange",hide);document.removeEventListener("aira:update",check);
    };
  };
})();
