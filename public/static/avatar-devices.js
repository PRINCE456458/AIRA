// Resolve only explicit user commands. Never execute model output or arbitrary URLs.
(() => {
  const links = {
    youtube:["YouTube","https://www.youtube.com/"], google:["Google","https://www.google.com/"],
    whatsapp:["WhatsApp","https://web.whatsapp.com/"], gmail:["Gmail","https://mail.google.com/"],
    maps:["Maps","https://maps.google.com/"], calendar:["Calendar","/calendar"],
    chat:["AIRA Chat","/chat"], projects:["Projects","/projects"], reminders:["Reminders","/reminders"],
    calculator:["Calculator","calculator:"], wifi:["Wi-Fi settings","ms-settings:network-wifi"],
    bluetooth:["Bluetooth settings","ms-settings:bluetooth"], display:["Display settings","ms-settings:display"],
    sound:["Sound settings","ms-settings:sound"]
  };
  const labels = {camera:"Camera preview",torch:"Flashlight",stop:"Stop camera & torch",
    fullscreen:"Toggle full screen",awake:"Keep screen awake",sleep:"Release screen lock",
    share:"Share AIRA link",copy:"Copy AIRA link",mute:"Mute AIRA",unmute:"Unmute AIRA",
    files:"Preview local file",controls:"Device controls"};
  const windows = new Set(["calculator","wifi","bluetooth","display","sound"]);
  function resolve(raw) {
    let text = String(raw).trim().toLowerCase().replace(/^(?:hey |ok )?(?:aira|aaira|आयरा|ऐरा|एरा)[, ]+/u,"")
      .replace(/[.!?।]+$/u,"").trim().replace(/^please /,"");
    if(/^whatsapp (?:open karo|open|kholo|khol do|खोलो)$/u.test(text))text="whatsapp";
    const match = text.match(/^(call|dial|sms|message|whatsapp|कॉल|मैसेज)\s+(.+)$/u);
    if(match){
      const number=match[2].replace(/(?:\s+(?:ko|par|karo|kro|करो|पर))+$/u,"").replace(/[\s()-]/g,"");
      if(!/^\+?[0-9]{5,15}$/.test(number))return {error:"Enter a phone number with its country code. Contact names are not available."};
      const sms=/sms|message|मैसेज/u.test(match[1]);
      if(match[1]==="whatsapp")return {label:"Open WhatsApp chat "+number,url:"https://wa.me/"+number.replace(/^\+/,"")};
      return {label:(sms?"Text message to ":"Dial ")+number,url:(sms?"sms:":"tel:")+number};
    }
    const query=text.match(/^(?:search |find )?(youtube|maps|google)(?: par| pe| में| पर)? (?:search |for |directions to |खोजो )?(.+)$/u);
    if(query&&!/^(open|kholo|chalao|khol do|open karo|खोलो|चलाओ|खोल दो)$/u.test(query[2])){
      const term=query[2].replace(/\s+(?:search karo|dhundo|dikhao|खोजो)$/u,"");
      const base={youtube:"https://www.youtube.com/results?search_query=",maps:"https://www.google.com/maps/search/?api=1&query=",google:"https://www.google.com/search?q="};
      return {label:links[query[1]][0]+" · "+term,url:base[query[1]]+encodeURIComponent(term)};
    }
    text=text.replace(/^(?:open|launch|start|enable|turn on|show|switch on)\s+/,"")
      .replace(/\s+(?:open karo|kholo|khol do|chalao|on karo|chalu karo|on|खोलो|खोल दो|चलाओ|चालू करो)$/u,"").trim();
    const aliases={"stop flashlight":"stop","stop torch":"stop","stop camera & torch":"stop","torch chala do":"torch","camera chala do":"camera","mute":"mute","unmute":"unmute","camera off":"stop","stop camera":"stop","turn off camera":"stop","camera band karo":"stop","torch off":"stop","torch band karo":"stop","turn off flashlight":"stop","flashlight off":"stop","turn off torch":"stop","torch":"torch","flashlight":"torch","camera":"camera","camera preview":"camera","full screen":"fullscreen","exit full screen":"fullscreen","keep screen awake":"awake","screen awake":"awake","release screen lock":"sleep","share aira":"share","copy link":"copy","mute aira":"mute","unmute aira":"unmute","device controls":"controls","devices":"controls","file":"files","wi-fi":"wifi","wi fi":"wifi","wi-fi settings":"wifi","bluetooth settings":"bluetooth","sound settings":"sound","display settings":"display","you tube":"youtube","google maps":"maps","कैमरा":"camera","टॉर्च":"torch","कैमरा बंद करो":"stop","टॉर्च बंद करो":"stop","यूट्यूब":"youtube","व्हाट्सएप":"whatsapp","गूगल":"google","कैलकुलेटर":"calculator","ब्लूटूथ":"bluetooth","फुल स्क्रीन":"fullscreen"};
    const id=Object.hasOwn(aliases,text)?aliases[text]:text;
    if(Object.hasOwn(links,id))return {id,label:links[id][0],url:links[id][1]};
    if(Object.hasOwn(labels,id))return {id,label:labels[id]};
    return null;
  }
  function mount(page) {
    const dialog=document.createElement("dialog");
    dialog.className="deviceDock";
    dialog.setAttribute("aria-labelledby",page?"deviceTitle":"deviceChatTitle");
    dialog.innerHTML='<header><div><small>AIRA / AVATAR</small><h2 id="deviceTitle">Device controls</h2></div><button type="button" aria-label="Close device controls" data-close>×</button></header>'+
      '<form><input type="text" maxlength="250" placeholder="Try “YouTube kholo”" aria-label="Device command"><button type="button" data-talk hidden>Talk</button><button>Go</button></form>'+
      '<p role="status"></p><div class="deviceConfirm" hidden><b></b><button type="button">Continue</button></div>'+
      '<video autoplay muted playsinline hidden></video><input type="file" accept="image/jpeg,image/png,image/webp,text/plain" hidden><img alt="Selected local preview" hidden><pre hidden></pre>'+
      '<div class="deviceActions"></div><footer>Try “Maps Delhi”, “call +91…” or “camera kholo”. External apps need a tap. Close to stop the camera and release the screen lock.</footer>';
    if(!page)dialog.querySelector("h2").id="deviceChatTitle";
    document.body.append(dialog);
    const $=s=>dialog.querySelector(s), video=$("video"), confirmBox=$(".deviceConfirm"), file=$('[type="file"]');
    let voice=null,stream=null, lock=null, generation=0, pending=null, localUrl="", muted=false, disposed=false;
    const note=t=>{$('[role="status"]').textContent=t};
    const isWindows=/Windows/i.test(navigator.userAgentData?.platform||navigator.userAgent);
    function stopCamera(){
      generation++;
      stream?.getTracks().forEach(track=>track.stop());
      stream=null;video.srcObject=null;video.hidden=true;
    }
    function release(){
      const previous=lock;lock=null;
      if(previous)previous.release().catch(()=>{});
    }
    function clearFile(){
      if(localUrl)URL.revokeObjectURL(localUrl);
      localUrl="";file.value="";$("img").removeAttribute("src");$("img").hidden=true;$("pre").hidden=true;$("pre").textContent="";
    }
    function reset(){
      if(voice){voice.onresult=null;voice.onerror=null;voice.onend=null;try{voice.abort()}catch{}voice=null}
      $("[data-talk]").textContent="Talk";
      stopCamera();release();clearFile();pending=null;confirmBox.hidden=true;
      $("form").reset();confirmBox.querySelector("b").textContent="";note("");
    }
    function show(){
      if(disposed)return;
      if(!dialog.open)dialog.showModal();
    }
    function prepare(action){
      show();dialog.scrollTop=0;pending=null;confirmBox.hidden=true;
      if(action.error){note(action.error);return}
      if(action.id==="controls"){note("Choose an action below.");return}
      if(windows.has(action.id)&&!isWindows){note("This shortcut requires Windows.");return}
      if(action.id==="stop"||action.id==="sleep"||action.id==="mute"){run(action);return}
      pending=action;confirmBox.hidden=false;
      confirmBox.querySelector("b").textContent=action.label;
      note(action.url?"Review the destination before opening.":"Tap Continue to run this on your device.");
    }
    async function run(action){
      const {id,url,label}=action;
      pending=null;confirmBox.hidden=true;dialog.scrollTop=0;
      try{
        if(url){
          if(windows.has(id)&&!isWindows){note("Requires Windows.");return}
          if(url.startsWith("https://")){
            window.open(url,"_blank","noopener,noreferrer");
            note("Check the new tab or your browser’s pop-up settings.");
          }else{
            note("Opening "+label+". A compatible app is required.");
            if(url.startsWith("/"))reset();
            location.assign(url);
          }
          return;
        }
        if(id==="stop"){stopCamera();note("Camera and torch stopped.");return}
        if(id==="camera"||id==="torch"){
          if(!navigator.mediaDevices?.getUserMedia){note("Camera access is unavailable here.");return}
          stopCamera();clearFile();
          const token=generation;
          note("Waiting for camera access…");
          const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:id==="torch"?"environment":"user"}},audio:false});
          if(token!==generation||!dialog.open||document.hidden){media.getTracks().forEach(t=>t.stop());return}
          stream=media;
          const track=media.getVideoTracks()[0];
          if(id==="torch"){
            if(!track?.getCapabilities?.().torch){stopCamera();note("This camera or browser does not support flashlight control.");return}
            try{await track.applyConstraints({advanced:[{torch:true}]})}catch(e){if(token===generation)stopCamera();throw e}
            if(token===generation)note("Flashlight on. Tap Stop camera & torch to switch off.");
          }else{
            video.srcObject=media;video.hidden=false;
            note("Local camera preview. No video is sent to AIRA.");
          }
          return;
        }
        if(id==="awake"){
          if(!navigator.wakeLock){note("Screen wake lock is unavailable here.");return}
          if(lock&&!lock.released){note("Screen is already awake.");return}
          const token=generation, next=await navigator.wakeLock.request("screen");
          if(disposed||!dialog.open||token!==generation||lock){await next.release();return}
          lock=next;next.addEventListener("release",()=>{if(lock===next){lock=null;note("Screen wake lock released.")}});
          note("Screen stays awake while this panel is visible.");return;
        }
        if(id==="sleep"){release();note("Screen wake lock released.");return}
        if(id==="fullscreen"){
          reset();dialog.close();
          if(document.fullscreenElement)await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
          return;
        }
        if(id==="mute"||id==="unmute"){
          muted=id==="mute";if(muted)window.speechSynthesis?.cancel();
          note(muted?"Avatar voice muted.":"Avatar voice enabled.");return;
        }
        if(id==="files"){file.click();return}
        const link=location.origin+"/hologram";
        if(id==="share"&&navigator.share){await navigator.share({title:"AIRA Avatar",url:link});note("Share sheet closed.");return}
        if(id==="share"||id==="copy"){await navigator.clipboard.writeText(link);note("Avatar link copied.");}
      }catch(e){
        if(e.name==="AbortError")return;
        if(id==="fullscreen"&&!disposed)show();
        note(e.name==="NotAllowedError"?"Permission denied. Check your browser permissions.":"Action unavailable. Check device support and app permissions.");
      }
    }
    file.onchange=async()=>{
      const item=file.files[0];if(!item)return;
      stopCamera();clearFile();const token=generation;
      if(item.size>5*1024*1024){note("Choose an image or text file under 5 MB.");return}
      if(["image/jpeg","image/png","image/webp"].includes(item.type)){
        localUrl=URL.createObjectURL(item);$("img").src=localUrl;$("img").hidden=false;
      }else if(item.type==="text/plain"){
        try{
          const text=await item.slice(0,24000).text();
          if(token!==generation||!dialog.open)return;
          $("pre").textContent=text;$("pre").hidden=false;
        }catch{note("Could not read this file.");return}
      }else{note("Choose a JPG, PNG, WebP or TXT file.");return}
      note("Local preview only · "+item.name+(item.type==="text/plain"&&item.size>24000?" (first 24 KB)":""));
    };
    const groups=[
      ["This device",["camera","torch","stop","files","fullscreen","awake","sleep","share","copy","mute","unmute"]],
      ["Apps & sites",["youtube","maps","google","gmail","whatsapp"]],
      ["Workspace",["chat","projects","calendar","reminders"]]
    ];
    if(isWindows)groups.splice(1,0,["Windows shortcuts",[...windows]]);
    for(const [name,items] of groups){
      const title=document.createElement("h3");title.textContent=name;$(".deviceActions").append(title);
      for(const id of items){
        const button=document.createElement("button");button.type="button";
        const action=resolve(id);button.textContent=action.label;
        button.onclick=()=>run(action);$(".deviceActions").append(button);
      }
    }
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(Speech){
      const talk=$("[data-talk]");talk.hidden=false;
      talk.onclick=()=>{
        if(voice){voice.stop();return}
        try{
          pending=null;confirmBox.hidden=true;
          voice=new Speech();voice.lang=navigator.language||"en-IN";voice.continuous=false;voice.interimResults=false;
          voice.onresult=e=>{
            if(!dialog.open||document.hidden)return;
            const value=e.results[0][0].transcript;
            $("form input").value=value;
            prepare(resolve(value)||{error:"Unrecognized device command. Try a shortcut below."});
          };
          voice.onerror=()=>note("Microphone unavailable. Try typing a command.");
          voice.onend=()=>{voice=null;talk.textContent="Talk"};
          voice.start();talk.textContent="Stop";note("Listening for a device command…");
        }catch{voice=null;note("Voice input unavailable. Please type.");}
      };
    }
    $("form input").oninput=()=>{pending=null;confirmBox.hidden=true;note("")};
    $("form").onsubmit=e=>{e.preventDefault();prepare(resolve($("form input").value)||{error:"Try a command listed below."})};
    confirmBox.querySelector("button").onclick=()=>{if(pending)run(pending)};
    $("[data-close]").onclick=()=>dialog.close();
    dialog.addEventListener("close",()=>{if(!dialog.open)reset()});
    const onHidden=()=>{if(document.hidden){reset();if(dialog.open)note("Camera stopped and screen lock released.")}};
    document.addEventListener("visibilitychange",onHidden);
    if(page)page.querySelector("#holoDevice").onclick=()=>prepare({id:"controls"});
    return {
      get muted(){return muted},
      get open(){return dialog.open},
      command(text){const action=resolve(text);if(!action)return false;prepare(action);return true},
      destroy(){disposed=true;document.removeEventListener("visibilitychange",onHidden);reset();dialog.remove()}
    };
  }
  let chatPanel;
  window.AiraDeviceControls={mount,chat:()=>chatPanel ||= mount(null)};
  document.addEventListener("aira:route",()=>{if(chatPanel){chatPanel.destroy();chatPanel=null}});
  window.addEventListener("pagehide",()=>{if(chatPanel){chatPanel.destroy();chatPanel=null}});
})();
