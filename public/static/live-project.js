(() => {
  const panel=document.createElement("aside");
  panel.id="liveProject";panel.hidden=true;
  panel.setAttribute("aria-label","Project preview");
  panel.innerHTML='<div class="lpBar"><b>Project</b><button data-view aria-pressed="true">Preview</button><button data-code aria-pressed="false">Code</button><button data-expand aria-label="Expand preview" title="Expand">⛶</button><button data-close aria-label="Close preview">×</button></div>'+
    '<div class="lpBar"><select aria-label="Project page or file"></select><button data-size>Phone</button><button data-run>Run</button><button data-stop>Stop</button><button data-save title="Download selected source file">Save file</button></div>'+
    '<div class="lpStage"></div><textarea hidden spellcheck="false" aria-label="Edit selected file"></textarea>'+
    '<div class="lpBar"><span role="status"></span><button data-fix>Ask AIRA to fix</button></div>'+
    '<label><input type="checkbox" checked> Include current code in the next build request</label><small class="lp-storage-note">Preview storage is temporary for this open project. Download the source to keep your work.</small>';
  document.body.appendChild(panel);
  const $=s=>panel.querySelector(s),stage=$(".lpStage"),selector=$("select"),editor=$("textarea"),status=$('[role=status]');
  let active=null,frame=null,port=null,timeout=0,error="",page="index.html",file=0,code=false;
  // Keep preview data only for this open project. Do not expose the host's storage,
  // persist data to disk, send it to the server, or share it with another project.
  let activeOwner=null;
  const viewer=()=>JSON.stringify([window.AiraApp?.state?.accountId,window.AiraApp?.state?.user,window.AiraApp?.state?.temporary,window.AiraApp?.state?.currentChatId]);
  let previewStorage={localStorage:[],sessionStorage:[]};
  function validEntries(entries){
    return Array.isArray(entries)&&entries.length<=256&&entries.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(v=>typeof v==="string"))&&new Set(entries.map(pair=>pair[0])).size===entries.length&&entries.reduce((sum,[k,v])=>sum+k.length+v.length,0)<=65536;
  }
  function stop(){
    clearTimeout(timeout);port?.close();port=null;frame=null;
    stage.replaceChildren();status.textContent="Stopped";
  }
  function close(){
    stop();previewStorage={localStorage:[],sessionStorage:[]};panel.hidden=true;active=null;activeOwner=null;panel.classList.remove("lpWide");
    document.body.classList.remove("lpOpen","lpMax");
  }
  function showFiles(){
    selector.replaceChildren();
    active.files.forEach((f,i)=>{
      if(!code&&!/\.html?$/i.test(f.path))return;
      const opt=new Option(f.path,String(i));selector.add(opt);
      if(code?file===i:f.path===page)opt.selected=true;
    });
    if(code)editor.value=active.files[file].content;
  }
  function run(){
    stop();error="";status.textContent="Starting sandbox…";
    frame=document.createElement("iframe");frame.title="Generated project";
    frame.setAttribute("sandbox","allow-scripts");
    frame.setAttribute("allow","camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'");
    frame.referrerPolicy="no-referrer";frame.src="/aira-stage";stage.append(frame);
    timeout=setTimeout(()=>{status.textContent="Preview is taking longer than expected. Stop or retry."},15000);
  }
  window.addEventListener("message",e=>{
    if(!frame||port||e.source!==frame.contentWindow||e.origin!=="null"||e.data!=="aira:stage-ready"||!e.ports[0])return;
    port=e.ports[0];
    const currentPort=port;
    port.onmessage=({data})=>{
      if(!active||!data||port!==currentPort)return;
      if(["localStorage","sessionStorage"].includes(data.storage)){
        if(validEntries(data.entries))previewStorage[data.storage]=data.entries;
        return;
      }
      if(typeof data.error==="string"){clearTimeout(timeout);error=data.error.slice(0,240);status.textContent=error}
      if(data.ready){clearTimeout(timeout);if(!error)status.textContent="Running · "+page}
      if(typeof data.page==="string"&&active.files.some(f=>f.path===data.page&&/\.html?$/i.test(f.path))){
        page=data.page;showFiles();run();
      }
    };
    port.postMessage({files:active.files,page,storage:previewStorage});
  });
  function switchView(next){
    code=next;editor.hidden=!code;stage.hidden=code;
    $("[data-code]").setAttribute("aria-pressed",String(code));
    $("[data-view]").setAttribute("aria-pressed",String(!code));
    $("[data-size]").hidden=code;
    showFiles();
    if(code){stop();status.textContent="Edit files, then Run"}
    else run();
  }
  function open(project){
    stop();previewStorage={localStorage:[],sessionStorage:[]};activeOwner=viewer();active=project;file=0;page=active.files.find(f=>f.path.toLowerCase()==="index.html").path;
    panel.hidden=false;document.body.classList.add("lpOpen");switchView(false);
  }
  selector.onchange=()=>{
    const i=Number(selector.value);
    if(code){file=i;editor.value=active.files[i].content}
    else{page=active.files[i].path;run()}
  };
  editor.oninput=()=>{active.files[file].content=editor.value;active.sync?.()};
  $("[data-code]").onclick=()=>switchView(true);
  $("[data-view]").onclick=$("[data-run]").onclick=()=>switchView(false);
  $("[data-stop]").onclick=stop;
  $("[data-close]").onclick=close;
  $("[data-expand]").onclick=()=>{
    const wide=panel.classList.toggle("lpWide");
    document.body.classList.toggle("lpMax",wide);
    $("[data-expand]").setAttribute("aria-label",wide?"Restore split preview":"Expand preview");
  };
  $("[data-size]").onclick=()=>{
    const small=stage.classList.toggle("lpPhone");
    $("[data-size]").textContent=small?"Fit":"Phone";
  };
  $("[data-save]").onclick=()=>{
    const f=active.files[Number(selector.value)], a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([f.content],{type:"text/plain"}));a.download=f.path.split("/").pop();a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
  $("[data-fix]").onclick=()=>{
    const input=document.getElementById("input");
    if(input.value.trim()){status.textContent="Finish your current draft first.";return}
    panel.classList.remove("lpWide");document.body.classList.remove("lpMax");
    input.value="Fix the current browser project. "+(error?"Preview error: "+error:"Check controls, layout and linked files.")+" Return the full working project.";
    input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();
  };
  document.addEventListener("aira:update",()=>{if(active&&activeOwner!==viewer())close()});
  document.addEventListener("aira:route",e=>{if(e.detail?.view!=="chat")close()});
  window.addEventListener("pagehide",close);
  window.AiraLive={
    open,close,
    source(){
      if(!active||!$("input").checked)return "";
      const text=JSON.stringify(active.files);
      if(text.length>48000){status.textContent="Over 48k characters. Current edits were not included.";return ""}
      return text;
    }
  };
})();