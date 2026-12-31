(() => {
  "use strict";
  const K=window.AiraKit, {el,input,textarea,select,field,button,status,say}=K;
  const app=()=>window.AiraApp, state=()=>app()?.state||{};
  const identity=()=>state().user&&state().accountId!=null&&!state().temporary?JSON.stringify([state().accountId,state().user]):null;
  let current=null;
  const row=(...children)=>{const n=el("div","v3-library-row");n.append(...children);return n};
  const control=(label,fn,cls="ghost")=>button(label,cls,fn);
  const text=(value)=>value==null?"Not measured":String(value);
  const ratio=(r)=>r?.percent==null?"Not measured (0 scored/eligible)":r.percent+"% ("+r.numerator+"/"+r.denominator+")";
  function unavailable(){K.toast("Use a signed-in regular chat. Templates, feedback and quality history are unavailable in Temporary Chat.",true)}
  function openDialog(title,description){
    const owner=identity();if(!owner){unavailable();return null}
    current?.dismiss();
    const d=el("dialog","v3-library-dialog");
    const h=el("h2","",title);h.id="v3LibraryHeading";d.setAttribute("aria-labelledby",h.id);
    const close=control("Close",()=>dismiss());
    const head=row(h,close);head.classList.add("v3-library-head");
    const body=el("div","v3-library-body");
    d.append(head,el("p","v3-library-muted",description),body);
    let disposed=false;
    const active=()=>!disposed&&d.open&&d.isConnected&&identity()===owner;
    function dismiss(){
      if(disposed)return;disposed=true;
      document.removeEventListener("aira:update",onState);
      if(d.open)d.close();
      d.remove();if(current?.d===d)current=null;
    }
    const onState=()=>{if(!active())dismiss()};
    // Native close events can be deferred until the next animation frame. Remove
    // the previous dialog synchronously before opening a replacement.
    d.addEventListener("close",dismiss,{once:true});
    d.addEventListener("cancel",e=>{e.preventDefault();dismiss()});
    document.addEventListener("aira:update",onState);
    document.body.append(d);current={d,dismiss};d.showModal();
    return {d,body,active,dismiss};
  }
  function fillDraft(dialog,value){
    if(!dialog.active())return false;
    if(state().busy){K.toast("Wait for the current reply before preparing another draft.",true);return false}
    if(!value.trim()){K.toast("Enter a prompt first.",true);return false}
    const existing=document.querySelector("#input");
    if(existing?.value.trim()&&!confirm("Replace the current unsent draft?"))return false;
    dialog.dismiss();location.hash="#/chat";app().prefillInput(value);existing?.dispatchEvent(new Event("input",{bubbles:true}));return true;
  }
  async function templates(){
    const dialog=openDialog("Prompt templates","Private saved prompts. Variables are filled as plain text, and nothing is sent until you review and send a chat draft.");
    if(!dialog)return;
    const {body,active}=dialog, search=input("search",{placeholder:"Search templates", "aria-label":"Search templates",maxlength:120});
    const list=el("div","v3-library-list"), editor=el("section","v3-library-editor"), notice=status();
    let records=[];
    body.append(row(search,control("+ New template",()=>edit(),"primary")),notice,editor,list);
    async function load(){
      const r=await K.call("/api/v3/templates");if(!active())return;
      if(!r.ok){say(notice,r.data.error||"Unable to load templates.",true);return}
      records=r.data.templates||[];draw();
    }
    function draw(){
      if(!active())return;list.replaceChildren();
      const q=search.value.trim().toLowerCase();
      for(const t of records.filter(t=>(t.name+" "+t.body).toLowerCase().includes(q))){
        const card=el("article","v3-library-card");
        card.append(el("h3","",t.name),el("p","v3-library-muted",t.variables.length?t.variables.map(v=>"{{"+v+"}}").join(", "):"No variables"),
          row(control("Use",()=>preview(t),"primary"),control("Edit",()=>edit(t)),control("Delete",async()=>{
            if(!active()||!confirm("Delete this prompt template?"))return;
            const r=await K.call("/api/v3/templates/"+encodeURIComponent(t.id),"DELETE",{revision:t.revision});
            if(!active())return;
            say(notice,r.ok?"Template deleted.":r.data.error||"Could not delete template.",!r.ok);
            if(r.ok){editor.replaceChildren();await load()}
          })));
        list.append(card);
      }
      if(!list.childElementCount)list.append(el("p","v3-library-muted","No matching saved templates."));
    }
    function edit(t=null){
      if(!active())return;editor.replaceChildren();
      const name=input("text",{maxlength:100,"aria-label":"Template name",placeholder:"Name"});
      const prompt=textarea(7,{"aria-label":"Template text",placeholder:"Explain {{topic}} in {{language}}."});
      name.value=t?.name||"";prompt.value=t?.body||"";
      const msg=status();
      const save=control("Save template",()=>K.busy(save,"Saving…",async()=>{
        if(!active())return;
        const r=await K.call(t?"/api/v3/templates/"+encodeURIComponent(t.id):"/api/v3/templates",t?"PUT":"POST",
                             {name:name.value,body:prompt.value,...(t?{revision:t.revision}:{})});
        if(!active())return;
        if(!r.ok){say(msg,r.data.error||"Unable to save template.",true);return}
        editor.replaceChildren();say(notice,"Template saved.");await load();
      }),"primary");
      editor.append(el("h3","",t?"Edit template":"New prompt template"),field("Name",name),field("Prompt",prompt),
                    el("p","v3-library-muted","Variables use {{name}}. Plain text, up to 30 distinct variables."),row(save,control("Cancel",()=>editor.replaceChildren())),msg);
      name.focus();
    }
    function preview(t){
      if(!active())return;editor.replaceChildren();
      const fields={};
      editor.append(el("h3","","Fill: "+t.name));
      for(const v of t.variables){const c=textarea(2,{"aria-label":"Variable "+v});fields[v]=c;editor.append(field(v,c))}
      const draft=textarea(8,{"aria-label":"Review template draft"});draft.readOnly=true;
      const msg=status(), use=control("Open in Chat",()=>fillDraft(dialog,draft.value),"primary");use.disabled=true;
      function invalidate(){use.disabled=true;draft.readOnly=true;draft.value="";say(msg,"Generate a new preview after changing variables.")}
      Object.values(fields).forEach(c=>c.addEventListener("input",invalidate));
      let previewSequence=0;
      const render=control("Preview",()=>K.busy(render,"Preparing…",async()=>{
        if(!active())return;
        const seq=++previewSequence, values=Object.fromEntries(Object.entries(fields).map(([k,c])=>[k,c.value]));
        use.disabled=true;draft.readOnly=true;
        const r=await K.call("/api/v3/templates/"+encodeURIComponent(t.id)+"/preview","POST",{revision:t.revision,values});
        if(!active()||seq!==previewSequence||Object.entries(fields).some(([k,c])=>values[k]!==c.value))return;
        if(!r.ok){say(msg,r.data.error||"Could not render template.",true);return}
        draft.value=r.data.draft;
        if(r.data.unresolved?.length){say(msg,"Fill unresolved variables: "+r.data.unresolved.join(", "),true);return}
        draft.readOnly=false;use.disabled=false;say(msg,"Ready to review and edit before opening Chat.");
      }),"primary");
      editor.append(row(render,control("Cancel",()=>editor.replaceChildren())),draft,msg,use);
      Object.values(fields)[0]?.focus();
      if(!t.variables.length)render.click();
    }
    search.addEventListener("input",draw);await load();
  }
  async function revision(chatId,index,content){
    if(!crypto?.subtle)throw Error("Secure revision verification is unavailable in this browser.");
    const raw=JSON.stringify([chatId,index,"assistant",content]);
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
  }
  async function feedback({chatId,index,content,runId=null,temporary=false,rating=null}={}){
    if(temporary||!identity()){unavailable();return}
    const dialog=openDialog("Answer feedback","Rate this exact saved revision. Reasons and corrections are optional private feedback, not memory or training consent.");
    if(!dialog)return;
    const {body,active}=dialog, notice=status();body.append(notice);
    if(typeof chatId!=="string"||!Number.isInteger(index)||typeof content!=="string"){say(notice,"Save this answer first.",true);return}
    let key;
    try{key={chat_id:chatId,message_index:index,revision:await revision(chatId,index,content),...(runId?{run_id:runId}:{})}}
    catch(e){if(active())say(notice,e.message,true);return}
    if(!active())return;
    const r=await K.call("/api/v3/feedback/resolve","POST",key);if(!active())return;
    if(!r.ok){say(notice,r.data.error||"Verified answer provenance is unavailable.",true);return}
    key.run_id=r.data.run_id;
    const model=el("p","v3-library-badge","Verified model: "+r.data.model);
    const chosen=select([["","Choose a rating"],["1","👍 Helpful"],["-1","👎 Not helpful"]],String(r.data.feedback?.rating||rating||""));chosen.setAttribute("aria-label","Answer rating");
    const reason=textarea(3,{maxlength:500,"aria-label":"Feedback reason",placeholder:"What went well or wrong? (Optional)"});
    const correction=textarea(4,{maxlength:3000,"aria-label":"Feedback correction",placeholder:"What should have been different? (Optional)"});
    reason.value=r.data.feedback?.reason||"";correction.value=r.data.feedback?.correction||"";
    const save=control("Save feedback",()=>K.busy(save,"Saving…",async()=>{
      if(!active())return;if(!chosen.value){say(notice,"Choose a rating.",true);return}
      const response=await K.call("/api/v3/feedback","PUT",{...key,rating:Number(chosen.value),reason:reason.value,correction:correction.value});
      if(!active())return;
      say(notice,response.ok?"Feedback saved for this exact answer version. No training consent.":response.data.error||"Could not save feedback.",!response.ok);
      if(response.ok)retract.disabled=false;
    }),"primary");
    const retract=control("Retract feedback",async()=>{
      if(!active()||!confirm("Retract feedback for this answer?"))return;
      const x=await K.call("/api/v3/feedback/"+encodeURIComponent(key.run_id),"DELETE");
      if(!active())return;say(notice,x.ok?"Feedback retracted.":x.data.error||"Could not retract feedback.",!x.ok);
      if(x.ok){chosen.value="";reason.value="";correction.value="";retract.disabled=true}
    });retract.disabled=!r.data.feedback;
    body.append(model,field("Rating",chosen),field("Reason (optional)",reason),field("Correction (optional)",correction),row(save,retract));
  }
  async function quality(){
    const dialog=openDialog("Quality & feedback","Your own measured regular-chat outcomes. Feedback is subjective; benchmark results are separate from provider performance. Missing metrics remain unavailable.");
    if(!dialog)return;
    const {body,active}=dialog, days=select([[7,"Last 7 days"],[30,"Last 30 days"],[90,"Last 90 days"]],"30");
    days.setAttribute("aria-label","Quality date range");
    const filters={};
    for(const dim of ["model","mode","language"]){filters[dim]=select([["","All "+dim+"s"]],"");filters[dim].setAttribute("aria-label","Filter quality "+dim)}
    const output=el("section","v3-library-list"), msg=status(), feedbackList=el("section","v3-library-list");
    const consentBox=el("section","v3-library-card"), consentStatus=status();
    const toggle=control("Enable V3 recording",()=>setConsent(true),"primary"), stop=control("Stop future recording",()=>setConsent(false));
    const clear=control("Turn off and clear history",()=>{if(confirm("Delete your V3 quality history, benchmark observations and answer feedback? Saved chats and templates are unchanged."))setConsent(false,true)});
    toggle.disabled=stop.disabled=clear.disabled=true;
    consentBox.append(el("h3","","Optional V3 quality and feedback recording"),
      el("p","v3-library-muted","Opt in to record regular-chat model/run and chat identifiers, an answer digest (not the answer text), completion, timings and known usage. This lets feedback bind to the original answer. This is separate from AI Activity, memory and training. Turning recording off stops new records; clearing removes existing V3 quality/feedback history."),
      row(toggle,stop,clear),consentStatus);
    function showConsent(enabled){toggle.disabled=!!enabled;stop.disabled=!enabled;clear.disabled=false;say(consentStatus,enabled?"Recording enabled for future regular chats.":"Recording off. Existing records, if any, can be cleared explicitly.")}
    async function setConsent(enabled,clear=false){
      if(!active())return;
      toggle.disabled=stop.disabled=true;
      const r=await K.call("/api/v3/quality/consent","PUT",{enabled,clear});
      if(!active())return;
      if(r.ok){showConsent(r.data.enabled);await Promise.all([load(),loadFeedback()])}
      else {say(consentStatus,r.data.error||"Unable to update recording preference.",true);toggle.disabled=stop.disabled=false}
    }
    body.append(consentBox,row(days,...Object.values(filters)),msg,output,el("h3","","My answer feedback"),
                el("p","v3-library-muted","Retract an entry even after regenerating your answer. No feedback is used as training consent."),feedbackList);
    let sequence=0;
    async function load(){
      const seq=++sequence;
      const query=new URLSearchParams({days:days.value,...Object.fromEntries(Object.entries(filters).map(([k,c])=>[k,c.value]))});
      const r=await K.call("/api/v3/quality?"+query);if(!active()||seq!==sequence)return;
      if(!r.ok){say(msg,r.data.error||"Metrics unavailable.",true);return}
      const data=r.data,m=data.metrics;output.replaceChildren();showConsent(data.recording_enabled===true);
      for(const [key,c] of Object.entries(filters)){
        const old=c.value;c.replaceChildren(new Option("All "+key+"s",""),...(data.options?.[key]||[]).map(v=>new Option(v,v)));
        if(old&&[...c.options].some(o=>o.value===old))c.value=old;
      }
      const grid=el("div","v3-library-metrics");
      function metric(label,value,detail=""){const c=el("article","v3-library-card");c.append(el("h3","",label),el("strong","v3-library-number",value),el("small","v3-library-muted",detail));grid.append(c)}
      metric("Recorded attempts",text(m.attempts),"Regular chats only");
      metric("Failure rate",ratio(m.failures),"Non-cancelled attempts");
      metric("Helpful feedback",ratio(m.feedback),"Ratings, not accuracy");
      metric("Cancelled",text(m.cancelled));metric("Length-limited",text(m.length_limited));metric("Refused",text(m.refused));
      for(const [label,d] of [["Server TTFT",m.ttft_ms],["Total latency",m.duration_ms]])metric(label,d?.median==null?"Not measured":"Median "+d.median+" ms · p95 "+d.p95+" ms",String(d?.samples||0)+" measured");
      for(const [label,d] of [["Input tokens",m.input_tokens],["Output tokens",m.output_tokens],["Estimated cost (USD)",m.estimated_cost_usd]])metric(label,text(d?.total),String(d?.samples||0)+" measured");
      output.append(grid,el("h3","","Objective benchmark and rubric scores"));
      if(!m.benchmarks?.length)output.append(el("p","v3-library-muted","No scored benchmark observations. Model accuracy is not measured."));
      for(const b of m.benchmarks||[]){
        const c=el("article","v3-library-card");
        c.append(el("h3","",b.version+" · "+(b.source==="fixture"?"Fixture (not live)":"Held-out objective tasks")),
          el("p","","Criteria: "+b.criteria),el("strong","","Objective accuracy: "+ratio(b.objective)),
          el("p","v3-library-muted","Sample: "+b.sample_size+" · Rubric mean: "+text(b.rubric.mean)+" ("+b.rubric.samples+" scored)"));
        output.append(c);
      }
      const notes=el("ul","v3-library-muted");(data.notes||[]).forEach(n=>notes.append(el("li","",n)));output.append(notes);
      say(msg,data.truncated?"Showing the most recent "+data.sample_limit+" records in this filter.":"Measured date window: "+data.days+" days.");
    }
    let offset=0;
    async function loadFeedback(){
      const r=await K.call("/api/v3/feedback?offset="+offset);if(!active())return;
      if(!r.ok){feedbackList.replaceChildren(el("p","v3-library-muted",r.data.error||"Feedback unavailable."));return}
      feedbackList.replaceChildren();
      if(!r.data.feedback?.length)feedbackList.append(el("p","v3-library-muted","No answer feedback saved."));
      for(const f of r.data.feedback||[]){
        const c=el("article","v3-library-card");
        c.append(el("h3","",(f.rating===1?"Helpful":"Not helpful")+" · "+f.model),
          el("p","v3-library-muted","Revision "+f.revision.slice(0,12)+"…"));
        if(f.reason)c.append(el("p","","Reason: "+f.reason));
        if(f.correction)c.append(el("p","","Correction: "+f.correction));
        c.append(control("Retract",async()=>{
          if(!active()||!confirm("Retract this feedback?"))return;
          const x=await K.call("/api/v3/feedback/"+encodeURIComponent(f.run_id),"DELETE");
          if(!active())return;
          if(x.ok){await loadFeedback();await load()}else K.toast(x.data.error||"Could not retract.",true);
        }));feedbackList.append(c);
      }
      const prev=control("Previous",()=>{offset=Math.max(0,offset-100);loadFeedback()});prev.disabled=offset===0;
      const next=control("Next",()=>{offset+=100;loadFeedback()});next.disabled=!r.data.more;
      feedbackList.append(row(prev,next));
    }
    [days,...Object.values(filters)].forEach(c=>c.addEventListener("change",load));
    await Promise.all([load(),loadFeedback()]);
  }
  function mount(container){
    if(!container||container.querySelector(".v3-library-launch"))return;
    const wrap=row(control("Templates",templates),control("Quality",quality));wrap.classList.add("v3-library-launch");
    container.append(wrap);
  }
  window.AiraChatV3Library={mount,templates,quality,feedback};
})();
